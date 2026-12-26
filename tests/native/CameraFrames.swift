import CoreImage
import CoreMedia
import Foundation

private func check(_ condition: Bool, line: Int = #line) {
    if !condition {
        print("Camera frame check failed at line \(line).")
        exit(1)
    }
}

private struct Sample {
    var time: UInt32?
    var count = 0
}

private func read(_ frames: CameraFrames, from start: UInt64 = 1_000) -> Sample {
    var sample = Sample()
    let ok = frames.poll(start, &sample) { target, offset, bytes, size in
        let result = target.assumingMemoryBound(to: Sample.self)
        let jpeg = Data(bytes: bytes, count: size)
        check(size <= 128 * 1024 && jpeg.starts(with: [255, 216]))
        check(jpeg.suffix(2) == Data([255, 217]))
        guard let image = CIImage(data: jpeg) else { print("Undecodable camera frame"); exit(1) }
        check(image.extent.width == 640 && image.extent.height == 360)
        result.pointee.time = offset
        result.pointee.count += 1
    }
    check(ok)
    return sample
}

@main
struct CameraFrameTests {
    static func main() {
        var image: CVPixelBuffer?
        let result = CVPixelBufferCreate(nil, 1280, 720, kCVPixelFormatType_32BGRA, nil, &image)
        guard result == kCVReturnSuccess, let image else { print("Missing synthetic image"); exit(1) }
        CVPixelBufferLockBaseAddress(image, [])
        memset(CVPixelBufferGetBaseAddress(image), 192, CVPixelBufferGetDataSize(image))
        CVPixelBufferUnlockBaseAddress(image, [])

        let frames = CameraFrames(size: 128 * 1024)
        let clock = CMClockGetHostTimeClock()
        func at(_ ms: Int64) -> CMTime { CMTime(value: ms, timescale: 1_000) }
        frames.append(image, at(900), clock)
        check(read(frames).count == 0)
        frames.append(image, at(1_040), clock)
        check(read(frames).time == 40)
        check(read(frames).count == 0)
        frames.append(image, at(1_100), clock)
        check(read(frames).count == 0)
        frames.append(image, at(1_120), clock)
        frames.append(image, at(1_200), clock)
        check(read(frames).time == 200)
        frames.append(image, at(1_310), clock)
        check(read(frames, from: 1_300).time == 10)
        print("Camera timing, JPEG decoding and frame delivery passed with generated pixels.")
    }
}
