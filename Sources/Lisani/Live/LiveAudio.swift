import AVFoundation
import AudioToolbox
import CoreAudio
import Synchronization

struct Microphone: Identifiable, Sendable, Equatable {
    let id: String
    let name: String

    private static var inputs: [(Microphone, AudioDeviceID)] {
        let devices = (try? AudioHardwareSystem.shared.devices) ?? []
        return devices.compactMap { device in
            guard (try? device.isAlive) == true,
                (try? device.streams.contains { try $0.direction == .input }) == true,
                let name = try? device.name, let id = try? device.uid,
                !name.isEmpty, !id.isEmpty
            else { return nil }
            return (Microphone(id: id, name: name), device.id)
        }
    }

    static var all: [Microphone] {
        inputs.map(\.0).sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    static func authorize() async throws {
        switch AVCaptureDevice.authorizationStatus(for: .audio) {
        case .authorized: return
        case .notDetermined:
            if await AVCaptureDevice.requestAccess(for: .audio) { return }
        default: break
        }
        throw LiveError.permission
    }

    static func resolve(_ id: String?, in inputs: [(Microphone, AudioDeviceID)]) throws -> AudioDeviceID? {
        guard let id else { return nil }
        guard let device = inputs.first(where: { $0.0.id == id }) else { throw LiveError.microphone }
        return device.1
    }

    static func select(_ id: String?, on input: AVAudioInputNode) throws {
        guard var device = try resolve(id, in: inputs) else { return }
        guard let unit = input.audioUnit else { throw LiveError.microphone }
        var size = UInt32(MemoryLayout<AudioDeviceID>.size)
        let key = kAudioOutputUnitProperty_CurrentDevice
        var selected = AudioDeviceID()
        guard AudioUnitSetProperty(unit, key, kAudioUnitScope_Global, 1, &device, size) == noErr,
            AudioUnitGetProperty(unit, key, kAudioUnitScope_Global, 1, &selected, &size) == noErr,
            selected == device
        else { throw LiveError.microphone }
    }
}

@MainActor
protocol CallAudio: AnyObject {
    func start(muted: Bool) throws
    func stop()
    func mute(_ muted: Bool)
    func play(_ data: Data) throws
    func drain() throws -> (you: [Float], partner: [Float])
}

@MainActor
final class LiveAudio: CallAudio {
    private let engine = AVAudioEngine()
    private let io: VoiceIO
    private let converter: InputResampler
    private var lastInput = ContinuousClock.now
    private var lastOutput = ContinuousClock.now
    private var preroll = true

    init(microphone: String?) throws {
        let input = engine.inputNode
        try input.setVoiceProcessingEnabled(true)
        try Microphone.select(microphone, on: input)
        input.isVoiceProcessingBypassed = false
        input.isVoiceProcessingAGCEnabled = true
        input.voiceProcessingOtherAudioDuckingConfiguration = .init(
            enableAdvancedDucking: false, duckingLevel: .min)
        let format = input.outputFormat(forBus: 0)
        guard format.channelCount > 0, format.sampleRate > 0, format.sampleRate <= 384_000,
            format.commonFormat == .pcmFormatFloat32, !format.isInterleaved || format.channelCount == 1,
            engine.outputNode.outputFormat(forBus: 0).channelCount > 0,
            let wire = AVAudioFormat(standardFormatWithSampleRate: Double(LiveProtocol.rate), channels: 1)
        else { throw LiveError.audio }
        converter = try InputResampler(rate: format.sampleRate, target: wire)
        io = VoiceIO(rate: format.sampleRate)
        let sink = io.sink()
        let source = io.source(format: wire)
        engine.attach(sink)
        engine.attach(source)
        engine.connect(input, to: sink, format: format)
        engine.connect(source, to: engine.mainMixerNode, format: wire)
        engine.prepare()
    }

    func start(muted: Bool) throws {
        mute(muted)
        try engine.start()
        lastOutput = .now
        lastInput = .now
    }

    func stop() {
        io.muted.store(true, ordering: .releasing)
        engine.stop()
    }

    func mute(_ muted: Bool) {
        io.muted.store(true, ordering: .releasing)
        engine.inputNode.isVoiceProcessingInputMuted = muted
        _ = io.input.drain()
        converter.reset()
        lastInput = .now
        if !muted { io.muted.store(false, ordering: .releasing) }
    }

    func play(_ data: Data) throws {
        let samples = try VoicePCM.decode(data)
        if preroll && io.output.available == 0 {
            let silence = [Float](repeating: 0, count: LiveProtocol.rate / 25)
            io.output.put(silence, count: silence.count)
        }
        preroll = false
        io.output.put(samples, count: samples.count)
        guard !io.output.dropped else { throw LiveError.backlog }
    }

    func drain() throws -> (you: [Float], partner: [Float]) {
        guard engine.isRunning, !io.input.dropped, !io.played.dropped else { throw LiveError.audio }
        let partner = io.played.drain()
        let you = try converter.samples(from: io.input)
        let now = ContinuousClock.now
        if !you.isEmpty || io.muted.load(ordering: .acquiring) { lastInput = now }
        if !partner.isEmpty { lastOutput = now }
        if now - lastInput > .seconds(2) || now - lastOutput > .seconds(2) { throw LiveError.audio }
        return (you, partner)
    }
}

enum VoicePCM {
    static func encode(_ samples: [Float]) -> Data {
        let values = samples.map { sample -> Int16 in
            guard sample.isFinite else { return 0 }
            return Int16(clamping: Int((min(1, max(-1, sample)) * 32768).rounded())).littleEndian
        }
        return values.withUnsafeBytes { Data($0) }
    }

    static func decode(_ data: Data) throws -> [Float] {
        guard !data.isEmpty, data.count.isMultiple(of: 2) else { throw LiveError.audio }
        return data.withUnsafeBytes { bytes in
            stride(from: 0, to: bytes.count, by: 2).map {
                Float(Int16(littleEndian: bytes.loadUnaligned(fromByteOffset: $0, as: Int16.self))) / 32768
            }
        }
    }
}
