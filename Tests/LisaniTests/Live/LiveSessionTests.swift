import Foundation
import Synchronization
import Testing

@testable import Lisani

private final class ScriptedTransport: LiveTransport, Sendable {
    let events = AsyncStream<LiveEvent>.makeStream()
    let messages = Mutex<[String]>([])
    let released = Atomic(false)
    var didRelease: Bool { released.load(ordering: .acquiring) }
    let failStartup: Bool

    init(failStartup: Bool = false) {
        self.failStartup = failStartup
    }

    func open(_ call: PracticeCall) async throws {
        if failStartup { throw LiveError.access }
    }

    func send(_ string: String) async throws {
        messages.withLock { $0.append(string) }
        if string == LiveProtocol.mute(true) {
            try emit(#"{"type":"session.input_audio.muted"}"#)
        } else if string == LiveProtocol.mute(false) {
            try emit(#"{"type":"session.input_audio.unmuted"}"#)
        } else if string == LiveProtocol.close {
            try emit(#"{"type":"session.input_transcript.delta","start_ms":0,"end_ms":24,"delta":"Hello"}"#)
            try emit(
                #"{"type":"session.closed","reason":"close_requested","usage":{"seconds":60,"active_seconds":40,"paused_seconds":20}}"#
            )
        }
    }

    func emit(_ json: String) throws {
        events.continuation.yield(try LiveEvent.read(Data(json.utf8)))
    }

    func next() async throws -> LiveEvent {
        var iterator = events.stream.makeAsyncIterator()
        guard let event = await iterator.next() else { throw LiveError.interrupted }
        return event
    }

    func cancel() {
        released.store(true, ordering: .releasing)
        events.continuation.finish()
    }
}

@MainActor
private final class AudioFixture: CallAudio {
    var active = false
    var muted = false
    var pending: [Float] = []
    func start(muted: Bool) throws {
        active = true
        self.muted = muted
    }
    func stop() { active = false }
    func mute(_ muted: Bool) { self.muted = muted }
    func play(_ data: Data) throws { pending += try VoicePCM.decode(data) }
    func drain() throws -> (you: [Float], partner: [Float]) {
        defer { pending.removeAll() }
        return ([Float](repeating: 0.1, count: 160), pending)
    }
}

@MainActor
struct LiveSessionTests {
    private final class Clock { var time = ContinuousClock.now }
    private let call = PracticeCall(title: "Talk", situation: "Ask for the time")

    private func wait(until ready: () -> Bool) async throws {
        let deadline = ContinuousClock.now + .seconds(3)
        while !ready() && ContinuousClock.now < deadline { await Task.yield() }
        try #require(ready())
    }

    @Test func endsCaptureBeforeAwaitingFinalUsageAndKeepsLateCaptions() async throws {
        let transport = ScriptedTransport()
        let audio = AudioFixture()
        let clock = Clock()
        let session = LiveSession(
            authorize: {}, audio: { _ in audio }, transport: { _ in transport }, clock: { clock.time })
        try await session.start(call: call, key: "", microphone: nil)
        clock.time += .milliseconds(50)
        session.setMuted(true)
        #expect(audio.muted)
        try await wait { !session.updatingMute }
        clock.time += .milliseconds(50)
        session.setMuted(false)
        #expect(audio.muted)
        try await wait { !session.updatingMute }
        #expect(!audio.muted)
        let result = await session.stop()
        #expect(result.call.turns.first?.text == "Hello")
        #expect(!result.call.partial)
        #expect(result.call.muted == [TimeSpan(startMs: 50, endMs: 100)])
        #expect(result.media.you.count == result.call.durationMs * 32)
        #expect(result.usage.count == 1)
        #expect(abs((result.usage.first?.costUSD ?? 0) - 0.04) < 0.000001)
        #expect(!audio.active)
        #expect(transport.didRelease)
        _ = await session.stop()
        let messages = transport.messages.withLock { $0 }
        #expect(messages.filter { $0 == LiveProtocol.close }.count == 1)
        let start = try #require(messages.firstIndex(of: LiveProtocol.mute(true)))
        let end = try #require(messages.firstIndex(of: LiveProtocol.mute(false)))
        #expect(start + 1 == end)
    }

    @Test func deviceReplacementPreservesThePriorMutedSourceOnFailure() async throws {
        let first = AudioFixture()
        let second = AudioFixture()
        let transport = ScriptedTransport()
        let session = LiveSession(
            authorize: {},
            audio: { id in
                if id == "missing" { throw LiveError.microphone }
                return id == nil ? first : second
            },
            transport: { _ in transport })
        try await session.start(call: call, key: "", microphone: nil)
        session.setMuted(true)
        #expect(throws: LiveError.self) { try session.switchMicrophone("missing") }
        #expect(first.active && first.muted)
        try session.switchMicrophone("second")
        #expect(!first.active && second.active)
        #expect(second.muted)
        #expect(session.microphone == "second")
        await session.abort()
        #expect(!second.active)
        #expect(transport.didRelease)
    }

    @Test func twoEndRequestsShareTheFinalCloseAndUsage() async throws {
        let transport = ScriptedTransport()
        let audio = AudioFixture()
        let session = LiveSession(authorize: {}, audio: { _ in audio }, transport: { _ in transport })
        try await session.start(call: call, key: "", microphone: nil)
        async let first = session.stop()
        async let second = session.stop()
        let (a, b) = await (first, second)
        #expect(a.usage == b.usage)
        #expect(a.media == b.media)
        #expect(a.call == b.call)
        #expect(!a.call.partial)
        #expect(transport.messages.withLock { $0.filter { $0 == LiveProtocol.close }.count } == 1)
    }

    @Test func abortDuringPermissionCheckCannotStartAudioLater() async throws {
        let transport = ScriptedTransport()
        let audio = AudioFixture()
        let permission = AsyncStream<Void>.makeStream()
        let opened = AsyncStream<Void>.makeStream()
        let session = LiveSession(
            authorize: {
                opened.continuation.finish()
                var iterator = permission.stream.makeAsyncIterator()
                _ = await iterator.next()
            }, audio: { _ in audio }, transport: { _ in transport })
        let start = Task { try await session.start(call: call, key: "", microphone: nil) }
        var openedIterator = opened.stream.makeAsyncIterator()
        _ = await openedIterator.next()
        await session.abort()
        permission.continuation.finish()
        await #expect(throws: CancellationError.self) { try await start.value }
        #expect(!audio.active)
        #expect(await session.stop().usage.isEmpty)
    }

    @Test func aStartupFailureReleasesTheTransportAndNeverStartsTheMic() async throws {
        let audio = AudioFixture()
        let transport = ScriptedTransport(failStartup: true)
        let session = LiveSession(authorize: {}, audio: { _ in audio }, transport: { _ in transport })
        await #expect(throws: LiveError.self) {
            try await session.start(call: call, key: "", microphone: nil)
        }
        #expect(!audio.active)
        #expect(transport.didRelease)
        #expect(await session.stop().usage.isEmpty)
    }

    @Test func lostConnectionKeepsPartialMediaWithoutInventingUsage() async throws {
        let transport = ScriptedTransport()
        let audio = AudioFixture()
        let session = LiveSession(authorize: {}, audio: { _ in audio }, transport: { _ in transport })
        var endRequests = 0
        session.onEndRequested = { endRequests += 1 }
        try await session.start(call: call, key: "", microphone: nil)
        transport.events.continuation.finish()
        try await wait { session.failure != nil }
        #expect(!audio.active)
        let result = await session.stop()
        #expect(result.call.partial)
        #expect(endRequests == 1)
        #expect(result.usage.first?.costUSD == nil)
    }

    @Test(arguments: [false, true])
    func timeLimitsApplyWithoutAVisibleView(mute: Bool) async throws {
        let clock = Clock()
        let transport = ScriptedTransport()
        let audio = AudioFixture()
        let session = LiveSession(
            authorize: {}, audio: { _ in audio }, transport: { _ in transport }, clock: { clock.time })
        var endRequests = 0
        session.onEndRequested = { endRequests += 1 }
        try await session.start(call: call, key: "", microphone: nil)
        if mute {
            session.setMuted(true)
            try await wait { !session.updatingMute }
        }
        clock.time += .seconds(mute ? 181 : 1_801)
        try await wait { endRequests > 0 }
        #expect(endRequests == 1)
        #expect(session.failure == nil)
        let result = await session.stop()
        #expect(endRequests == 1)
        #expect(result.media.you.count == (mute ? 181_000 : 1_800_000) * 32)
        #expect(result.media.partner.count == result.media.you.count)
    }
}
