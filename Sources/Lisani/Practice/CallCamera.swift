import AVFoundation
import AppKit
import CoreImage
import Observation

@MainActor
@Observable
final class CallCamera {
    private(set) var isOn = false
    private(set) var preparing = false
    private(set) var error: String?
    private(set) var preview: NSImage?

    @ObservationIgnored private var frames: [TimedFrame] = []
    @ObservationIgnored private var generation = 0
    @ObservationIgnored private var finished = false
    private let capture = CameraCapture()

    deinit {
        capture.stop()
    }

    func toggle(elapsedMs: Int) async {
        if isOn || preparing {
            stop()
            return
        }
        guard !finished, !Task.isCancelled else { return }
        guard frames.count < 7200 else {
            error = "The camera recording limit has been reached."
            return
        }
        let started = DispatchTime.now().uptimeNanoseconds
        generation += 1
        let token = generation
        preparing = true
        error = nil
        let authorized = await AVCaptureDevice.requestAccess(for: .video)
        guard token == generation else { return }
        guard authorized, !Task.isCancelled else {
            preparing = false
            if !authorized {
                error = "Allow Lisani in System Settings → Privacy & Security → Camera."
            }
            return
        }
        let running = await capture.start(elapsedMs: elapsedMs, started: started) { [weak self] frame in
            guard let self, token == generation else { return }
            guard let frame else {
                stop()
                error = "Camera disconnected. You can continue by voice."
                return
            }
            if let last = frames.last, last.atMs >= frame.atMs { return }
            frames.append(frame)
            preview = NSImage(data: frame.jpeg)
            if frames.count >= 7200 {
                stop()
                error = "The camera recording limit has been reached."
            }
        }
        guard token == generation else { return }
        if Task.isCancelled {
            stop()
            return
        }
        preparing = false
        isOn = running
        if !running { error = "Camera unavailable. You can continue by voice." }
    }

    func stop() {
        generation += 1
        preparing = false
        isOn = false
        preview = nil
        capture.stop()
    }

    func finish() async -> [TimedFrame] {
        finished = true
        stop()
        await capture.drain()
        return frames
    }
}

private final class CameraCapture: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate, @unchecked Sendable
{
    typealias Receiver = @MainActor @Sendable (TimedFrame?) -> Void
    private let queue = DispatchQueue(label: "app.lisani.camera", qos: .userInitiated)
    private var session: AVCaptureSession?
    private var output: AVCaptureVideoDataOutput?
    private var observers: [NSObjectProtocol] = []
    private lazy var context = CIContext(options: [.cacheIntermediates: false])
    private var receiver: Receiver?
    private var origin: UInt64 = 0
    private var offset = 0
    private var lastFrame = -250

    @MainActor
    func start(elapsedMs: Int, started: UInt64, receive: @escaping Receiver) async -> Bool {
        await withCheckedContinuation { continuation in
            queue.async {
                self.shutdown()
                self.origin = started
                self.offset = max(0, elapsedMs)
                self.lastFrame = -250
                self.receiver = receive
                let running = self.configure()
                if !running { self.shutdown() }
                continuation.resume(returning: running)
            }
        }
    }

    func stop() {
        queue.async { self.shutdown() }
    }

    func drain() async {
        await withCheckedContinuation { continuation in
            queue.async { continuation.resume() }
        }
    }

    private func shutdown() {
        observers.forEach(NotificationCenter.default.removeObserver)
        observers.removeAll()
        receiver = nil
        output?.setSampleBufferDelegate(nil, queue: nil)
        output = nil
        session?.stopRunning()
        session = nil
    }

    private func configure() -> Bool {
        guard let camera = AVCaptureDevice.default(for: .video),
            let input = try? AVCaptureDeviceInput(device: camera)
        else { return false }
        let session = AVCaptureSession()
        let output = AVCaptureVideoDataOutput()
        guard session.canAddInput(input) else { return false }
        session.addInput(input)
        if session.canSetSessionPreset(.vga640x480) { session.sessionPreset = .vga640x480 }
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
        ]
        guard session.canAddOutput(output) else { return false }
        session.addOutput(output)
        self.session = session
        self.output = output
        output.setSampleBufferDelegate(self, queue: queue)
        for name in [
            AVCaptureSession.runtimeErrorNotification, AVCaptureSession.wasInterruptedNotification,
            AVCaptureSession.didStopRunningNotification,
        ] {
            let id = ObjectIdentifier(session)
            let observer = NotificationCenter.default.addObserver(forName: name, object: session, queue: nil)
            {
                [weak self] _ in
                self?.queue.async { [weak self] in
                    guard let self, let active = self.session, ObjectIdentifier(active) == id else { return }
                    let callback = self.receiver
                    self.shutdown()
                    Task { @MainActor in callback?(nil) }
                }
            }
            observers.append(observer)
        }
        session.startRunning()
        return session.isRunning
    }

    func captureOutput(
        _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
        from connection: AVCaptureConnection
    ) {
        let now = DispatchTime.now().uptimeNanoseconds
        guard output === self.output, now >= origin, let receiver,
            let pixelBuffer = CMSampleBufferGetImageBuffer(sampleBuffer)
        else { return }
        let elapsed = Int((now - origin) / 1_000_000)
        guard elapsed - lastFrame >= 250, offset <= Int.max - elapsed else { return }
        lastFrame = elapsed
        let image = CIImage(cvPixelBuffer: pixelBuffer)
        let scale = min(1, 320 / max(image.extent.width, image.extent.height))
        let thumbnail = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        let quality = CIImageRepresentationOption(
            rawValue: kCGImageDestinationLossyCompressionQuality as String)
        for compression in [0.78, 0.55, 0.35] {
            guard
                let jpeg = context.jpegRepresentation(
                    of: thumbnail, colorSpace: CGColorSpaceCreateDeviceRGB(), options: [quality: compression]
                ), jpeg.count <= 32 * 1024
            else { continue }
            let frame = TimedFrame(atMs: offset + elapsed, jpeg: jpeg)
            Task { @MainActor in receiver(frame) }
            return
        }
    }
}
