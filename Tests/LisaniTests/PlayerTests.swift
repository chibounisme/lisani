import Foundation
import Testing

@testable import Lisani

struct PlayerTests {
    @Test func mixingPreservesAlignmentAndSaturatesOverlaps() throws {
        let mic = Data([0xff, 0x7f, 0, 0x80, 0x20, 0, 0, 0, 0x31, 0])
        let partner = Data([2, 0, 0xff, 0xff, 0xe0, 0xff, 0x42, 0])
        let wave = try #require(ReviewAudio.wave(you: mic, partner: partner, durationMs: 100))
        #expect(wave.count == 44 + 3200)
        #expect(wave.prefix(4) == Data("RIFF".utf8))
        #expect(wave[8..<16] == Data("WAVEfmt ".utf8))
        #expect(wave[22..<28] == Data([1, 0, 0x80, 0x3e, 0, 0]))
        #expect(wave[34..<36] == Data([16, 0]))
        #expect(wave[44..<54] == Data([0xff, 0x7f, 0, 0x80, 0, 0, 0x42, 0, 0x31, 0]))
        #expect(wave.suffix(3190) == Data(count: 3190))
    }

    @Test func singleTrackKeepsFullAmplitudeAndDuration() throws {
        let pcm = Data(repeating: 4, count: 32 * 4000)
        let partner = try #require(ReviewAudio.wave(you: Data(), partner: pcm, durationMs: 0))
        #expect(partner.dropFirst(44) == pcm)
        let both = try #require(ReviewAudio.wave(you: pcm, partner: pcm, durationMs: 4000))
        #expect(both.dropFirst(44) == Data(repeating: 8, count: pcm.count))
        #expect(ReviewAudio.wave(you: Data(), partner: Data(), durationMs: 500) == nil)
        #expect(ReviewAudio.wave(you: Data([1]), partner: pcm, durationMs: 10) == nil)
        #expect(ReviewAudio.wave(you: pcm, partner: Data(), durationMs: .max) == nil)
    }

    @MainActor
    @Test func loadingAndSeekingNeverStartPlayback() async {
        let player = ReviewPlayer()
        await player.load(media: CallMedia(you: Data(count: 32)), durationMs: 2400)
        #expect(player.available)
        #expect(!player.playing)
        #expect(player.position == 0)
        player.seek(to: 1350)
        player.pause()
        #expect(player.position == 1350)
        #expect(!player.playing)
        player.seek(to: .max)
        #expect(player.position == 2400)
        player.seek(to: -1)
        #expect(player.position == 0)
        player.seek(to: 310)
        player.stop()
        #expect(player.position == 0)
        await player.load(media: CallMedia(partner: Data([1])), durationMs: 120)
        #expect(!player.available)
        #expect(player.error != nil)
        await player.load(media: CallMedia(), durationMs: 120)
        #expect(!player.available)
        #expect(player.error == nil)
    }
}
