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
    let count: Int
    let size: Int
    var remaining: Int
    var images = [(UInt64, Data)]()
    var clock: CMClock?
    var failed = false

    init(count: Int, size: Int, total: Int) {
        self.count = count
        self.size = min(size, total / count)
        self.remaining = total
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
        guard !failed, let clock, images.count < count else { return }
        // Convert presentation time before JPEG compression to Core Audio's host timebase.
        let host = CMSyncConvertTime(timestamp, from: clock, to: CMClockGetHostTimeClock())
        let millis = CMTimeConvertScale(host, timescale: 1000, method: .roundTowardZero)
        guard millis.isNumeric, let at = UInt64(exactly: millis.value),
              images.last.map({ at >= $0.0 + 200 }) ?? true else { return }
        let source = CIImage(cvPixelBuffer: buffer)
        let quality = CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String)
        // Lower detail on noisy frames so they cannot exhaust the rest of the take's budget.
        for edge: CGFloat in [320, 240, 160] {
            let scale = min(1, edge / max(source.extent.width, source.extent.height))
            let image = source.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
            if let jpeg = context.jpegRepresentation(of: image, colorSpace: space, options: [quality: 0.55]),
               jpeg.count <= size, jpeg.count <= remaining {
                remaining -= jpeg.count
                images.append((at, jpeg))
                return
            }
        }
        failed = true
    }

    func close() {
        output.setSampleBufferDelegate(nil, queue: nil)
        session.stopRunning()
        queue.sync { clock = nil }
    }
}

@_cdecl("lisani_camera_open")
public func openCamera(_ count: Int, _ size: Int, _ total: Int) -> UnsafeMutableRawPointer? {
    autoreleasepool {
        let camera = Camera(count: count, size: size, total: total)
        guard camera.open() else { return nil }
        return Unmanaged.passRetained(camera).toOpaque()
    }
}

public typealias Append = @convention(c) (UnsafeMutableRawPointer, UInt32, UnsafePointer<UInt8>, Int) -> Void

@_cdecl("lisani_camera_close")
public func closeCamera(_ raw: UnsafeMutableRawPointer, _ start: UInt64,
                        _ context: UnsafeMutableRawPointer?, _ append: Append?) {
    autoreleasepool {
        let camera = Unmanaged<Camera>.fromOpaque(raw).takeRetainedValue()
        camera.close()
        guard let context, let append, !camera.failed, start > 0 else { return }
        for (at, jpeg) in camera.images where at >= start {
            guard let offset = UInt32(exactly: at - start) else { continue }
            jpeg.withUnsafeBytes { bytes in
                if let ptr = bytes.bindMemory(to: UInt8.self).baseAddress {
                    append(context, offset, ptr, jpeg.count)
                }
            }
        }
    }
}
