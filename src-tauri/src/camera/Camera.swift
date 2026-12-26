import AVFoundation
import CoreImage
import Foundation

@_cdecl("lisani_camera_request")
public func requestCamera() -> Bool {
    if AVCaptureDevice.authorizationStatus(for: .video) == .notDetermined {
        let answer = DispatchSemaphore(value: 0)
        AVCaptureDevice.requestAccess(for: .video) { _ in answer.signal() }
        guard answer.wait(timeout: .now() + 120) == .success else { return false }
    }
    return AVCaptureDevice.authorizationStatus(for: .video) == .authorized
        && AVCaptureDevice.default(for: .video) != nil
}

private final class Camera: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let session = AVCaptureSession()
    let output = AVCaptureVideoDataOutput()
    let queue = DispatchQueue(label: "app.lisani.camera", autoreleaseFrequency: .workItem)
    let context = CIContext(options: [.cacheIntermediates: false])
    let space = CGColorSpace(name: CGColorSpace.sRGB)!
    let size: Int
    var previous: UInt64?
    private let latestLock = NSLock()
    private var latest: (UInt64, Data)?
    var clock: CMClock?
    var failed = false

    init(size: Int) {
        self.size = size
    }

    func open() -> Bool {
        // Only the explicit permission command can open the system prompt.
        guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized,
              let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else { return false }
        session.addInput(input)
        if session.canSetSessionPreset(.vga640x480) { session.sessionPreset = .vga640x480 }
        output.videoSettings = [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
        ]
        output.alwaysDiscardsLateVideoFrames = true
        guard session.canAddOutput(output) else { return false }
        session.addOutput(output)
        output.setSampleBufferDelegate(self, queue: queue)
        session.startRunning()
        guard session.isRunning, let sync = session.synchronizationClock else {
            close()
            return false
        }
        queue.sync { clock = sync }
        return true
    }

    func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer,
                       from connection: AVCaptureConnection) {
        guard let buffer = sample.imageBuffer else { return }
        append(buffer, sample.presentationTimeStamp)
    }

    func append(_ buffer: CVPixelBuffer, _ timestamp: CMTime) {
        guard !failed, let clock else { return }
        // Convert presentation time before JPEG compression to Core Audio's host timebase.
        let host = CMSyncConvertTime(timestamp, from: clock, to: CMClockGetHostTimeClock())
        let millis = CMTimeConvertScale(host, timescale: 1000, method: .roundTowardZero)
        guard millis.isNumeric, let at = UInt64(exactly: millis.value),
              previous.map({ at >= $0 + 80 }) ?? true else { return }
        let source = CIImage(cvPixelBuffer: buffer)
        let quality = CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String)
        let sizes: [CGFloat] = [640, 480, 320]
        for edge in sizes {
            let scale = min(1, edge / max(source.extent.width, source.extent.height))
            let image = source.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            if let jpeg = context.jpegRepresentation(of: image, colorSpace: space, options: [quality: 0.76]),
               jpeg.count <= size {
                previous = at
                latestLock.lock()
                latest = (at, jpeg)
                latestLock.unlock()
                return
            }
        }
        latestLock.lock()
        failed = true
        latestLock.unlock()
    }

    func poll(_ start: UInt64, _ context: UnsafeMutableRawPointer, _ append: Append) -> Bool {
        // Never block the audio poll on a frame awaiting JPEG compression.
        latestLock.lock()
        let image = latest
        let valid = !failed
        latest = nil
        latestLock.unlock()
        guard valid else { return false }
        if let image, start > 0 {
            export(image, start, context, append)
        }
        return true
    }

    func close() {
        output.setSampleBufferDelegate(nil, queue: nil)
        session.stopRunning()
        queue.sync { clock = nil }
    }
}

@_cdecl("lisani_camera_open")
public func openCamera(_ size: Int) -> UnsafeMutableRawPointer? {
    autoreleasepool {
        let camera = Camera(size: size)
        guard camera.open() else { return nil }
        return Unmanaged.passRetained(camera).toOpaque()
    }
}

public typealias Append = @convention(c) (UnsafeMutableRawPointer, UInt32, UnsafePointer<UInt8>, Int) -> Void

private func export(_ image: (UInt64, Data), _ start: UInt64,
                    _ context: UnsafeMutableRawPointer, _ append: Append) {
    let (at, jpeg) = image
    guard at >= start, let offset = UInt32(exactly: at - start) else { return }
    jpeg.withUnsafeBytes { bytes in
        if let ptr = bytes.bindMemory(to: UInt8.self).baseAddress {
            append(context, offset, ptr, jpeg.count)
        }
    }
}

@_cdecl("lisani_camera_latest")
public func latestCamera(_ raw: UnsafeMutableRawPointer, _ start: UInt64,
                         _ context: UnsafeMutableRawPointer, _ append: Append) -> Bool {
    let camera = Unmanaged<Camera>.fromOpaque(raw).takeUnretainedValue()
    return camera.poll(start, context, append)
}

@_cdecl("lisani_camera_close")
public func closeCamera(_ raw: UnsafeMutableRawPointer) {
    autoreleasepool {
        Unmanaged<Camera>.fromOpaque(raw).takeRetainedValue().close()
    }
}
