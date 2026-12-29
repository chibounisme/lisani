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
    var jpeg: Data?
    var count = 0
}

private func read(_ frames: CameraFrames, from start: UInt64 = 1_000) -> Sample {
    var sample = Sample()
    let ok = withUnsafeMutablePointer(to: &sample) { pointer in
        frames.poll(start, pointer) { target, offset, bytes, size in
            let result = target.assumingMemoryBound(to: Sample.self)
            let jpeg = Data(bytes: bytes, count: size)
            check(size <= 128 * 1024 && jpeg.starts(with: [255, 216]))
            check(jpeg.suffix(2) == Data([255, 217]))
            guard let image = CIImage(data: jpeg) else {
                print("Undecodable camera frame")
                exit(1)
            }
            check(image.extent.width == 640 && image.extent.height == 360)
            result.pointee.time = offset
            result.pointee.jpeg = jpeg
            result.pointee.count += 1
        }
    }
    check(ok)
    return sample
}

private func pixels(_ format: OSType) -> CVPixelBuffer {
    var image: CVPixelBuffer?
    let result = CVPixelBufferCreate(nil, 1280, 720, format, nil, &image)
    guard result == kCVReturnSuccess, let image else {
        print("Missing synthetic image")
        exit(1)
    }
    return image
}

private func fill(_ image: CVPixelBuffer, _ brightness: Int32) {
    check(CVPixelBufferLockBaseAddress(image, []) == kCVReturnSuccess)
    if CVPixelBufferIsPlanar(image) {
        for plane in 0..<CVPixelBufferGetPlaneCount(image) {
            let bytes =
                CVPixelBufferGetBytesPerRowOfPlane(image, plane) * CVPixelBufferGetHeightOfPlane(image, plane)
            memset(CVPixelBufferGetBaseAddressOfPlane(image, plane), plane == 0 ? brightness : 128, bytes)
        }
    } else {
        memset(CVPixelBufferGetBaseAddress(image), brightness, CVPixelBufferGetDataSize(image))
    }
    check(CVPixelBufferUnlockBaseAddress(image, []) == kCVReturnSuccess)
}

private func modes() {
    let small = CMVideoDimensions(width: 640, height: 480)
    let hd = CMVideoDimensions(width: 1280, height: 720)
    let thirty = CMTime(value: 1, timescale: 30)
    let sixty = CMTime(value: 1, timescale: 60)
    let ntsc = CMTime(value: 1_001, timescale: 60_000)
    let fast = CMTime(value: 1, timescale: 120)
    let fixed = CameraMode(small, minimum: thirty, maximum: thirty)
    let fractional = CameraMode(hd, minimum: ntsc, maximum: thirty)
    let flexible = CameraMode(small, minimum: fast, maximum: thirty)
    check(fixed?.duration == thirty)
    check(fractional?.duration == ntsc)
    check(flexible?.duration == sixty)
    check(fractional?.preferred(over: fixed) == true)
    check(flexible?.preferred(over: fractional) == true)
    check(CameraMode(hd, minimum: fast, maximum: fast) == nil)
    check(CameraMode(hd, minimum: .invalid, maximum: thirty) == nil)
    check(CameraMode(hd, minimum: thirty, maximum: sixty) == nil)
    let low = CMVideoDimensions(width: 320, height: 240)
    check(CameraMode(low, minimum: sixty, maximum: thirty) == nil)
}

private func cadence(_ rate: Int, _ format: OSType) {
    let frames = CameraFrames(size: 128 * 1024)
    let input = pixels(format)
    var previous: Data?
    for i in 0..<rate {
        fill(input, Int32(32 + i * 3))
        let time = CMTime(value: Int64(rate + i), timescale: Int32(rate))
        frames.append(input, time, CMClockGetHostTimeClock())
        let sample = read(frames)
        check(sample.time == UInt32(i * 1_000 / rate))
        check(sample.jpeg != previous)
        previous = sample.jpeg
    }
}

@main
struct CameraFrameTests {
    static func main() {
        modes()
        cadence(30, kCVPixelFormatType_420YpCbCr8BiPlanarFullRange)
        cadence(60, kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)
        let image = pixels(kCVPixelFormatType_32BGRA)
        fill(image, 192)
        let frames = CameraFrames(size: 128 * 1024)
        let clock = CMClockGetHostTimeClock()
        func at(_ ms: Int64) -> CMTime { CMTime(value: ms, timescale: 1_000) }
        frames.append(image, at(900), clock)
        check(read(frames).count == 0)
        frames.append(image, at(1_040), clock)
        check(read(frames).time == 40)
        check(read(frames).count == 0)
        frames.append(image, at(1_040), clock)
        frames.append(image, at(1_039), clock)
        check(read(frames).count == 0)
        frames.append(image, at(1_120), clock)
        frames.append(image, at(1_200), clock)
        check(read(frames).time == 200)
        frames.append(image, at(1_310), clock)
        check(read(frames, from: 1_300).time == 10)
        print("Camera timing, JPEG decoding and 30/60 fps delivery passed with generated pixels.")
    }
}
