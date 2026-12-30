import Foundation
import Observation

@MainActor @Observable
final class LiveSession {
    private enum Phase {
        case idle, opening, active, finishing, ended
    }

    private(set) var level = 0.0
    private(set) var mutedSince: Int?
    var muted: Bool { mutedSince != nil }
    var updatingMute: Bool { muteRequest != nil }
    private(set) var partnerSpeaking = false
    private(set) var partnerCaption = ""
    private(set) var userCaption = ""
    private(set) var elapsedMs = 0
    private(set) var failure: String?
    private(set) var microphone: String?
    var tipsEnabled = true
    var tip: String? { tipsEnabled ? suggestion : nil }
    var onEndRequested: (() -> Void)?

    private var suggestion: String?
    private var phase = Phase.idle
    private var audio: (any CallAudio)?
    private var connection: LiveConnection?
    private var timer: Task<Void, Never>?
    private var muteRequest: (value: Bool, at: Int)?
    private var startTime: ContinuousClock.Instant?
    private var finalUsage: LiveEvent.Usage?
    private var call = PracticeCall(title: "", situation: "")
    @ObservationIgnored private var recording = LiveRecording()
    @ObservationIgnored private var meter = LiveMeter()
    private let authorize: @MainActor () async throws -> Void
    private let makeAudio: @MainActor (String?) throws -> any CallAudio
    private let transport: (String) throws -> any LiveTransport
    private let clock: @MainActor () -> ContinuousClock.Instant

    init(
        authorize: @escaping @MainActor () async throws -> Void = Microphone.authorize,
        audio: @escaping @MainActor (String?) throws -> any CallAudio = LiveAudio.init,
        transport: @escaping (String) throws -> any LiveTransport = LiveSocket.init,
        clock: @escaping @MainActor () -> ContinuousClock.Instant = { .now }
    ) {
        self.authorize = authorize
        self.makeAudio = audio
        self.transport = transport
        self.clock = clock
    }

    isolated deinit {
        timer?.cancel()
        connection?.cancel()
        audio?.stop()
    }

    static func microphones() -> [Microphone] { Microphone.all }

    func start(call: PracticeCall, key: String, microphone: String?) async throws {
        guard phase == .idle else { throw LiveError.busy }
        phase = .opening
        self.call = call
        self.microphone = microphone
        do {
            try Task.checkCancellation()
            try await authorize()
            try Task.checkCancellation()
            guard phase == .opening else { throw CancellationError() }
            let audio = try makeAudio(microphone)
            self.audio = audio
            let connection = try LiveConnection(transport(key))
            self.connection = connection
            try await connection.connect(call)
            guard phase == .opening else { throw CancellationError() }
            startTime = clock()
            try audio.start(muted: false)
            phase = .active
            connection.listen { [weak self] event in
                try self?.receive(event)
            } failure: { [weak self] error in
                self?.end(error)
            }
            timer = Task { [weak self] in
                while !Task.isCancelled {
                    do { try await Task.sleep(for: .milliseconds(20)) } catch { break }
                    self?.poll()
                }
            }
        } catch {
            let cancelled = Task.isCancelled || phase == .ended || error is CancellationError
            end(nil)
            if cancelled { throw CancellationError() }
            throw error as? LiveError ?? LiveError.audio
        }
    }

    func setMuted(_ value: Bool) {
        guard phase == .active, muted != value, !updatingMute else { return }
        if value { poll() }
        guard phase == .active else { return }
        if value { applyMute(true) }
        muteRequest = (value, now)
        do { try connection?.send(LiveProtocol.mute(value)) } catch { end(.backlog) }
    }

    private func applyMute(_ value: Bool) {
        audio?.mute(value)
        let time = now
        recording.setMuted(value, at: time)
        mutedSince = value ? time : nil
        meter.silenceMicrophone()
        level = 0
        suggestion = nil
    }

    func switchMicrophone(_ id: String?) throws {
        guard phase == .active, id != microphone, let previous = audio else { return }
        poll()
        guard phase == .active else { throw LiveError.audio }
        let before = now
        previous.stop()
        defer {
            if !muted {
                recording.setMuted(true, at: before)
                recording.setMuted(false, at: now)
            }
        }
        do {
            let replacement = try makeAudio(id)
            try replacement.start(muted: muted)
            audio = replacement
            microphone = id
            meter.silenceMicrophone()
        } catch {
            do { try previous.start(muted: muted) } catch { end(.audio) }
            throw LiveError.microphone
        }
    }

    func stop() async -> (call: PracticeCall, media: CallMedia, usage: [UsageItem]) {
        if phase == .finishing {
            await connection?.waitForClose()
        } else if phase == .active, let connection {
            poll()
            if phase == .active {
                phase = .finishing
                stopAudio()
                try? await connection.close()
            }
        }
        if phase != .ended { end(phase == .finishing ? .interrupted : nil) }
        let media = recording.finish(at: elapsedMs)
        call.durationMs = elapsedMs
        call.turns = recording.turns(through: elapsedMs)
        call.muted = recording.muted
        call.partial = call.partial || failure != nil
        let usage = UsageItem(
            id: "call:" + call.id, callID: call.id, created: call.created, model: LiveProtocol.model,
            kind: "Call",
            durationMs: elapsedMs, costUSD: finalUsage?.cost)
        return (call, media, startTime == nil ? [] : [usage])
    }

    func abort() async { end(nil) }

    private var now: Int {
        guard let startTime else { return 0 }
        let value = startTime.duration(to: clock()).components
        return Int(
            min(Int64(LiveRecording.limit), value.seconds * 1_000 + value.attoseconds / 1_000_000_000_000_000)
        )
    }

    private func stopAudio() {
        if audio != nil { elapsedMs = now }
        timer?.cancel()
        timer = nil
        muteRequest = nil
        audio?.stop()
        audio = nil
        level = 0
        partnerSpeaking = false
        suggestion = nil
    }

    private func end(_ error: LiveError?) {
        guard phase != .ended else { return }
        let interrupted = phase == .active && error != nil
        phase = .ended
        stopAudio()
        connection?.cancel()
        connection = nil
        failure = error?.localizedDescription
        if interrupted { requestEnd() }
    }

    private func requestEnd() {
        let action = onEndRequested
        onEndRequested = nil
        action?()
    }

    private func poll() {
        guard phase == .active, let audio, let connection else { return }
        do {
            let sample = try audio.drain()
            elapsedMs = now
            if let muteRequest, elapsedMs - muteRequest.at > 10_000 { throw LiveError.interrupted }
            let voice = muted ? [] : sample.you
            let data = VoicePCM.encode(voice)
            recording.write(you: data, partner: VoicePCM.encode(sample.partner), at: elapsedMs)
            if !data.isEmpty { try connection.send(LiveProtocol.append(data)) }
            meter.observe(you: voice, partner: sample.partner, at: elapsedMs, line: recording.user)
            level = meter.level
            partnerSpeaking = meter.speaking
            suggestion = meter.tip
            if elapsedMs >= LiveRecording.limit || mutedSince.map({ elapsedMs - $0 >= 180_000 }) == true {
                requestEnd()
            }
        } catch { end(error as? LiveError ?? .audio) }
    }

    private func receive(_ event: LiveEvent) throws {
        switch event.type {
        case "session.input_audio.muted", "session.input_audio.unmuted":
            let value = event.type == "session.input_audio.muted"
            guard muteRequest?.value == value, phase == .active else { return }
            muteRequest = nil
            if !value { applyMute(false) }
        case "session.input_transcript.delta", "session.output_transcript.delta":
            let speaker: Speaker = event.type == "session.input_transcript.delta" ? .you : .partner
            recording.caption(event, from: speaker)
            userCaption = recording.user?.text.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            partnerCaption = recording.partner?.text.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        case "session.output_audio.delta" where phase == .active:
            guard let delta = event.delta, let data = Data(base64Encoded: delta) else {
                throw LiveError.audio
            }
            try audio?.play(data)
        case "session.delegation.created" where phase == .active:
            if let request = event.delegation, request.target == "client" {
                try connection?.send(
                    LiveProtocol.json([
                        "type": "session.thinking.append", "delegation_id": request.id,
                        "content":
                            "No external action occurred. Continue in character with fictional details.",
                    ]))
            }
        case "session.closed":
            finalUsage = event.usage
            end(phase == .finishing && event.reason == "close_requested" ? nil : .interrupted)
        case "error": throw event.problem
        default: break
        }
    }
}
