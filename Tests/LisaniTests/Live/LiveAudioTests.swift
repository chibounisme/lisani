import AVFAudio
import Foundation
import Testing

@testable import Lisani

struct LiveAudioTests {
    @Test func wireFormatAndStartupValidation() throws {
        let call = PracticeCall(title: "Talk", situation: "Order a coffee", voice: "cedar")
        let data = Data(try LiveProtocol.start(call).utf8)
        let body = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        #expect(body["type"] as? String == "session.start")
        let session = try #require(body["session"] as? [String: Any])
        #expect(session["store"] as? Bool == false)
        #expect(session["model"] as? String == "gpt-live-1.2")
        #expect(session["speech_eagerness"] as? String == "low")
        let audio = try #require(session["audio"] as? [String: [String: Any]])
        #expect(audio["format"]?["rate"] as? Int == 16_000)
        #expect(audio["output"]?["voice"] as? String == "cedar")
        func started(_ config: [String: Any]) throws -> LiveEvent {
            try LiveEvent.read(
                JSONSerialization.data(withJSONObject: [
                    "type": "session.started", "session": config,
                ]))
        }
        let ready = try started(session)
        try ready.validateStart(voice: "cedar")
        #expect(throws: LiveError.self) { try ready.validateStart(voice: "marin") }
        var invalid = session
        invalid["store"] = true
        #expect(throws: LiveError.self) { try started(invalid).validateStart(voice: "cedar") }
        invalid = session
        var other = audio
        other["format"]?["rate"] = 24_000
        invalid["audio"] = other
        #expect(throws: LiveError.self) { try started(invalid).validateStart(voice: "cedar") }
        #expect(throws: LiveError.self) { try started([:]).validateStart(voice: "cedar") }
    }

    @Test func resamplesTheInputWithoutDuplicatingPackets() throws {
        let format = try #require(AVAudioFormat(standardFormatWithSampleRate: 16_000, channels: 1))
        let converter = try InputResampler(rate: 48_000, target: format)
        let input = AudioPipe(capacity: 1024)
        let frame = (0..<960).map { Float(sin(Double($0) * .pi / 120)) * 0.2 }
        var converted: [Float] = []
        for _ in 0..<50 {
            input.put(frame, count: frame.count)
            converted += try converter.samples(from: input)
        }
        #expect((15_900...16_000).contains(converted.count))
        #expect(VoiceReading(converted).voiced)
        #expect(try converter.samples(from: input).isEmpty)
        #expect(!input.dropped)
        input.put(frame, count: frame.count)
        input.put(frame, count: frame.count)
        #expect(input.dropped)
        #expect(input.drain() == frame)
    }

    @Test func nativeSampleRateKeepsEveryFrameAndClearsAfterMute() throws {
        let format = try #require(AVAudioFormat(standardFormatWithSampleRate: 16_000, channels: 1))
        let converter = try InputResampler(rate: 16_000, target: format)
        let input = AudioPipe(capacity: 448)
        let frame = (0..<320).map { Float($0) / 320 }
        input.put(frame, count: frame.count)
        #expect(try converter.samples(from: input) == frame)
        converter.reset()
        let silence = [Float](repeating: 0, count: 320)
        input.put(silence, count: silence.count)
        #expect(try converter.samples(from: input) == silence)
        #expect(!input.dropped)
    }

    @Test func invalidProviderTimesHaveNoCostEstimate() {
        #expect(LiveEvent.Usage(seconds: -5, activeSeconds: nil, pausedSeconds: nil).cost == nil)
        #expect(LiveEvent.Usage(seconds: 5, activeSeconds: nil, pausedSeconds: .min).cost == nil)
        #expect(LiveEvent.Usage(seconds: 5, activeSeconds: 5, pausedSeconds: 1).cost == nil)
    }

    @Test func separatesMicrophoneAndPlaybackAndPadsMutedAudio() throws {
        var tape = LiveRecording()
        let audio = VoicePCM.encode([Float](repeating: 0.125, count: 320))
        let reply = VoicePCM.encode([Float](repeating: -0.5, count: 320))
        tape.write(you: audio, partner: reply, at: 20)
        tape.setMuted(true, at: 20)
        tape.write(you: audio, partner: reply, at: 40)
        tape.setMuted(false, at: 40)
        tape.write(you: audio, partner: reply, at: 60)
        let result = tape.finish(at: 80)
        #expect(result.you.count == 80 * 32)
        #expect(result.partner.count == result.you.count)
        #expect(result.you == audio + Data(count: 640) + audio + Data(count: 640))
        #expect(result.partner == reply + reply + reply + Data(count: 640))
        #expect(tape.muted == [TimeSpan(startMs: 20, endMs: 40)])
        #expect(try VoicePCM.decode(reply).first == -0.5)
        #expect(throws: LiveError.self) { try VoicePCM.decode(Data([1])) }
    }

    @Test func voicesUseTheStableDeviceUID() throws {
        let mic = Microphone(id: "usb-mic", name: "Headset")
        #expect(try Microphone.resolve(mic.id, in: [(mic, 7)]) == 7)
        #expect(try Microphone.resolve(mic.id, in: [(mic, 91)]) == 91)
        #expect(try Microphone.resolve(nil, in: [(mic, 7)]) == nil)
        #expect(throws: LiveError.self) { try Microphone.resolve(mic.id, in: []) }
    }

    @Test func notificationUsesVoiceAndRenderedAudio() {
        var meter = LiveMeter()
        let quiet = [Float](repeating: 0.01, count: 320)
        let noise = (0..<320).map { $0.isMultiple(of: 2) ? Float(0.1) : -0.1 }
        let voice = (0..<320).map { Float(sin(Double($0) * .pi / 40)) * 0.2 }
        let line = SpeechTurn(speaker: .you, startMs: 0, endMs: 800, text: "um well um we uh")
        for at in stride(from: 0, to: 800, by: 20) {
            meter.observe(you: at < 500 ? quiet : noise, partner: [], at: at, line: nil)
        }
        #expect(meter.level == 0)
        meter.observe(you: voice, partner: [], at: 800, line: line)
        meter.observe(you: voice, partner: [], at: 820, line: line)
        #expect(meter.level > 0.25)
        #expect(meter.tip?.contains("fillers") == true)
        meter.observe(you: [], partner: voice, at: 840, line: nil)
        #expect(meter.speaking)
        #expect(meter.tip == nil)
        meter.observe(you: quiet, partner: [], at: 1_000, line: nil)
        #expect(!meter.speaking)
        meter.silenceMicrophone()
        #expect(meter.level == 0)
    }

    @Test func lateTranscriptDeltasKeepBothSpeakersAndIgnoreDuplicates() throws {
        var tape = LiveRecording()
        func add(_ text: String, _ start: Int, _ speaker: Speaker) throws {
            let value = try LiveProtocol.json([
                "type": "session.input_transcript.delta", "event_id": "\(start)",
                "delta": text, "start_ms": start, "end_ms": start + 300,
            ])
            tape.caption(try LiveEvent.read(Data(value.utf8)), from: speaker)
        }
        try add("I", 100, .you)
        try add("Hey", 100, .partner)
        try add("Hey", 100, .partner)
        try add(" would", 320, .you)
        try add(" like coffee.", 580, .you)
        try add("!", 320, .partner)
        try add("Of course.", 960, .partner)
        try add("Thank you.", 1_400, .you)
        try add(" Thank you so much.", 1_395, .you)
        let turns = tape.turns(through: 1_500)
        #expect(
            turns.map(\.text) == [
                "I would like coffee.", "Hey!", "Of course.", "Thank you. Thank you so much.",
            ])
        #expect(turns.map(\.speaker) == [.you, .partner, .partner, .you])
        #expect(turns.last?.endMs == 1_500)
    }
}
