import Foundation
import Testing

@testable import Lisani

func reviewTone(_ ms: Int, hz: Double = 200, level: Double = 9000) -> Data {
    let samples = (0..<(16 * ms)).map { Int16(level * sin(Double($0) * hz * 2 * .pi / 16_000)) }
    return samples.withUnsafeBytes { Data($0) }
}

func reviewCall(ms: Int = 1200, text: String = "Friday morning works for me.") -> PracticeCall {
    PracticeCall(
        title: "Coffee", situation: "Agree on a day for coffee.", durationMs: ms + 500,
        turns: [
            SpeechTurn(speaker: .you, startMs: 0, endMs: ms, text: text),
            SpeechTurn(speaker: .partner, startMs: ms, endMs: ms + 500, text: "Friday it is."),
        ]
    )
}

@Test func internalPausesStayInsideTheReply() {
    let blank = Data(count: 32 * 600)
    let signal = blank + reviewTone(2500) + blank + reviewTone(2500) + blank
    let call = reviewCall(ms: 6800, text: "Um I I can meet on Friday in the morning.")
    let result = LocalReview(call: call, media: CallMedia(you: signal)).result
    #expect(result.metrics.replies == 1)
    #expect(result.metrics.words == 10)
    #expect(result.metrics.speakingMs == 5000)
    #expect(result.metrics.pauses == [TimeSpan(startMs: 3100, endMs: 3700)])
    #expect(result.metrics.wordsPerMinute == 107)
    #expect(Set(result.findings.map(\.kind)) == ["repeat", "filler"])
}

@Test func muteAndPartnerWindowsNeverCountAsPauses() {
    var call = reviewCall(ms: 6000)
    call.muted = [TimeSpan(startMs: 1000, endMs: 3000)]
    let other = Data(count: 4000 * 32) + reviewTone(1000)
    let result = LocalReview(call: call, media: CallMedia(you: reviewTone(6000), partner: other)).result
    #expect(result.metrics.speakingMs == 3000)
    #expect(result.metrics.pauses.isEmpty)
    #expect(result.metrics.wordsPerMinute == nil)
    #expect(result.partial)
}

@Test func noSpeechOrInsufficientSamplesDoNotProduceDeliveryClaims() {
    for signal in [Data(), Data(count: 32_000), reviewTone(150), reviewTone(1200, level: 35)] {
        let result = LocalReview(call: reviewCall(), media: CallMedia(you: signal)).result
        #expect(result.metrics.speakingMs == 0)
        #expect(result.metrics.wordsPerMinute == nil)
        #expect(result.metrics.pauses.isEmpty)
        #expect(result.metrics.pitchChange == nil)
        #expect(result.metrics.volumeChange == nil)
    }
    let clipped = Data(repeating: 0, count: 20) + reviewTone(1200, level: 32_767)
    let result = LocalReview(call: reviewCall(), media: CallMedia(you: clipped)).result
    #expect(result.findings.first?.kind == "clipping")
}

@Test func measurableChangesAreExpressedInSemitonesAndDecibels() throws {
    let pcm = reviewTone(3300) + reviewTone(300, hz: 250, level: 4500)
    let result = LocalReview(call: reviewCall(ms: 3600), media: CallMedia(you: pcm)).result
    let pitch = try #require(result.metrics.pitchChange)
    let volume = try #require(result.metrics.volumeChange)
    #expect(abs(pitch - 3.86) < 0.2)
    #expect(abs(volume - 10 * log10(0.625)) < 0.1)
}
