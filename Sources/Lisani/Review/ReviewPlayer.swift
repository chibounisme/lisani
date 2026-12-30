import AVFoundation
import Accelerate
import Foundation
import Observation

@MainActor
@Observable
final class ReviewPlayer {
    private(set) var position = 0
    private(set) var playing = false
    private(set) var available = false
    private(set) var error: String?
    @ObservationIgnored private var wav: Data?
    @ObservationIgnored private var player: AVAudioPlayer?
    @ObservationIgnored private var clock: Task<Void, Never>?
    @ObservationIgnored private var mix: Task<Data?, Never>?
    @ObservationIgnored private var revision = 0
    @ObservationIgnored private var duration = 0

    func load(media: CallMedia, durationMs: Int) async {
        stop()
        duration = (0...7_200_000).contains(durationMs) ? durationMs : 0
        available = false
        error = nil
        wav = nil
        guard !media.you.isEmpty || !media.partner.isEmpty else { return }
        let token = revision
        let task = Task.detached(priority: .userInitiated) { [you = media.you, partner = media.partner] in
            ReviewAudio.wave(you: you, partner: partner, durationMs: durationMs)
        }
        mix = task
        let result = await withTaskCancellationHandler {
            await task.value
        } onCancel: {
            task.cancel()
        }
        guard revision == token else { return }
        mix = nil
        guard !Task.isCancelled else { return }
        guard let result else {
            error = "The saved audio couldn’t be read."
            return
        }
        wav = result
        duration = (result.count - 44) / 32
        available = true
    }

    func toggle() {
        if playing {
            pause()
        } else {
            play(from: position == duration ? 0 : position)
        }
    }

    func play(from ms: Int) {
        guard let wav else { return }
        seek(to: ms)
        guard position < duration else { return }
        if player == nil { player = try? AVAudioPlayer(data: wav, fileTypeHint: AVFileType.wav.rawValue) }
        player?.currentTime = Double(position) / 1000
        guard player?.play() == true else {
            pause()
            player = nil
            error = "Playback couldn’t start. Check your audio output."
            return
        }
        error = nil
        playing = true
        followPlayback()
    }

    func seek(to ms: Int) {
        let target = min(duration, max(0, ms))
        if target == duration { pause() }
        position = target
        player?.currentTime = Double(target) / 1000
    }

    func pause() {
        clock?.cancel()
        clock = nil
        if playing, let player {
            player.pause()
            position = min(duration, Int(player.currentTime * 1000))
        }
        playing = false
    }

    func stop() {
        revision &+= 1
        mix?.cancel()
        mix = nil
        pause()
        player?.stop()
        player = nil
        position = 0
    }

    private func followPlayback() {
        clock?.cancel()
        clock = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(33))
                guard !Task.isCancelled, let self, let player, playing else { return }
                guard player.isPlaying else {
                    position = duration
                    playing = false
                    return
                }
                position = min(duration, Int(player.currentTime * 1000))
            }
        }
    }
}

enum ReviewAudio {
    static func wave(you: Data, partner: Data, durationMs: Int) -> Data? {
        let longest = max(you.count, partner.count)
        guard (0...7_200_000).contains(durationMs), (1...230_400_000).contains(longest),
            you.count.isMultiple(of: 2), partner.count.isMultiple(of: 2)
        else { return nil }
        let bytes = max(durationMs, (longest + 31) / 32) * 32
        var result = Data(capacity: 44 + bytes)
        func append<T: FixedWidthInteger>(_ value: T) {
            withUnsafeBytes(of: value.littleEndian) { result.append(contentsOf: $0) }
        }
        result.append(contentsOf: "RIFF".utf8)
        append(UInt32(bytes + 36))
        result.append(contentsOf: "WAVEfmt ".utf8)
        append(UInt32(16))
        append(UInt16(1))
        append(UInt16(1))
        append(UInt32(16_000))
        append(UInt32(32_000))
        append(UInt16(2))
        append(UInt16(16))
        result.append(contentsOf: "data".utf8)
        append(UInt32(bytes))
        let shorter = you.count < partner.count ? you : partner
        result.append(you.count < partner.count ? partner : you)
        result.count = 44 + bytes
        if !shorter.isEmpty {
            result.withUnsafeMutableBytes { output in
                shorter.withUnsafeBytes { source in
                    let destination = output.bindMemory(to: Int16.self).baseAddress
                    let input = source.bindMemory(to: Int16.self).baseAddress
                    if let input, let destination {
                        mix(input, into: destination + 22, count: shorter.count / 2)
                    }
                }
            }
        }
        return Task.isCancelled ? nil : result
    }

    private static func mix(
        _ input: UnsafePointer<Int16>, into output: UnsafeMutablePointer<Int16>, count: Int
    ) {
        let batch = min(16_384, count)
        var a = [Float](repeating: 0, count: batch)
        var b = [Float](repeating: 0, count: batch)
        var sum = [Float](repeating: 0, count: batch)
        var lower = Float(Int16.min)
        var upper = Float(Int16.max)
        for offset in stride(from: 0, to: count, by: batch) {
            if Task.isCancelled { return }
            let size = vDSP_Length(min(batch, count - offset))
            vDSP_vflt16(input + offset, 1, &a, 1, size)
            vDSP_vflt16(output + offset, 1, &b, 1, size)
            vDSP_vadd(a, 1, b, 1, &sum, 1, size)
            vDSP_vclip(sum, 1, &lower, &upper, &b, 1, size)
            vDSP_vfix16(b, 1, output + offset, 1, size)
        }
    }
}
