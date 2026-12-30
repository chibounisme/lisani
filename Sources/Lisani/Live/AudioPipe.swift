import AVFAudio
import Synchronization
import os

final class AudioPipe: @unchecked Sendable {
    private let samples: UnsafeMutablePointer<Float>
    private let capacity: Int
    private let written = Atomic(0)
    private let read = Atomic(0)
    private let overflow = Atomic(false)

    init(capacity: Int) {
        self.capacity = capacity
        samples = .allocate(capacity: capacity)
        samples.initialize(repeating: 0, count: capacity)
    }

    deinit {
        samples.deinitialize(count: capacity)
        samples.deallocate()
    }

    var available: Int {
        written.load(ordering: .acquiring) - read.load(ordering: .acquiring)
    }

    var dropped: Bool { overflow.load(ordering: .acquiring) }

    func put(_ source: UnsafePointer<Float>, count: Int) {
        let start = written.load(ordering: .relaxed)
        guard count <= capacity - (start - read.load(ordering: .acquiring)) else {
            overflow.store(true, ordering: .releasing)
            return
        }
        let offset = start % capacity
        let first = min(count, capacity - offset)
        (samples + offset).update(from: source, count: first)
        if count > first {
            samples.update(from: source + first, count: count - first)
        }
        written.store(start + count, ordering: .releasing)
    }

    @discardableResult
    func take(_ destination: UnsafeMutablePointer<Float>, count: Int) -> Int {
        let start = read.load(ordering: .relaxed)
        let amount = min(count, written.load(ordering: .acquiring) - start)
        let offset = start % capacity
        let first = min(amount, capacity - offset)
        destination.update(from: samples + offset, count: first)
        if amount > first {
            (destination + first).update(from: samples, count: amount - first)
        }
        read.store(start + amount, ordering: .releasing)
        return amount
    }

    func drain() -> [Float] {
        let count = available
        guard count > 0 else { return [] }
        return [Float](unsafeUninitializedCapacity: count) { buffer, length in
            length = take(buffer.baseAddress!, count: count)
        }
    }
}

final class VoiceIO: Sendable {
    let input: AudioPipe
    let output = AudioPipe(capacity: LiveProtocol.rate * 2)
    let played = AudioPipe(capacity: LiveProtocol.rate)
    let muted = Atomic(true)

    init(rate: Double) {
        input = AudioPipe(capacity: Int(rate))
    }

    func sink() -> AVAudioSinkNode {
        AVAudioSinkNode { [self] _, frames, buffers in
            guard !muted.load(ordering: .acquiring),
                let samples = buffers.pointee.mBuffers.mData
            else { return noErr }
            input.put(samples.assumingMemoryBound(to: Float.self), count: Int(frames))
            return noErr
        }
    }

    func source(format: AVAudioFormat) -> AVAudioSourceNode {
        AVAudioSourceNode(format: format) { [self] silent, _, frames, buffers in
            guard let samples = buffers.pointee.mBuffers.mData?.assumingMemoryBound(to: Float.self)
            else { return noErr }
            let count = output.take(samples, count: Int(frames))
            (samples + count).update(repeating: 0, count: Int(frames) - count)
            silent.pointee = ObjCBool(count == 0)
            played.put(samples, count: Int(frames))
            return noErr
        }
    }
}

final class InputResampler {
    private let converter: AVAudioConverter
    private let input: AVAudioPCMBuffer
    private let output: AVAudioPCMBuffer

    init(rate: Double, target: AVAudioFormat) throws {
        guard let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1),
            let converter = AVAudioConverter(from: format, to: target),
            let input = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(rate)),
            let output = AVAudioPCMBuffer(
                pcmFormat: target, frameCapacity: AVAudioFrameCount(target.sampleRate) + 256)
        else { throw LiveError.audio }
        self.converter = converter
        self.input = input
        self.output = output
    }

    func reset() { converter.reset() }

    func samples(from source: AudioPipe) throws -> [Float] {
        let count = source.take(input.floatChannelData![0], count: Int(input.frameCapacity))
        guard count > 0 else { return [] }
        input.frameLength = AVAudioFrameCount(count)
        let pending = OSAllocatedUnfairLock<AVAudioPCMBuffer?>(uncheckedState: input)
        var error: NSError?
        let result = converter.convert(to: output, error: &error) { _, status in
            pending.withLockUnchecked { buffer in
                defer { buffer = nil }
                status.pointee = buffer == nil ? .noDataNow : .haveData
                return buffer
            }
        }
        guard error == nil, result != .error else { throw LiveError.audio }
        return Array(UnsafeBufferPointer(start: output.floatChannelData![0], count: Int(output.frameLength)))
    }
}
