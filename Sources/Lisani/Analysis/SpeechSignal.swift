import Accelerate
import Foundation

struct SpeechSignal {
    private struct Frame {
        let time: Int
        let power: Float
        var pitch: Double?
        var voiced = false
    }

    let spans: [TimeSpan]
    let pauses: [TimeSpan]
    let pitchChange: Double?
    let volumeChange: Double?
    let warning: String?

    var speakingMs: Int {
        spans.reduce(0) { $0 + $1.endMs - $1.startMs }
    }

    init(pcm: Data, range: TimeSpan) {
        let start = range.startMs
        let end = range.endMs
        guard start >= 0, end <= pcm.count / 32, end - start >= 240 else {
            self.init(warning: nil)
            return
        }
        var levels: [Frame] = []
        var peaks = 0
        var window = [Float](repeating: 0, count: 320)
        pcm.withUnsafeBytes { (bytes: UnsafeRawBufferPointer) in
            for ms in stride(from: start, through: end - 20, by: 20) {
                if Task.isCancelled { return }
                var power: Float = 0
                let offset = ms * 32
                for i in 0..<160 {
                    let first = Float(bytes.loadUnaligned(fromByteOffset: offset + 4 * i, as: Int16.self))
                    let next = Float(bytes.loadUnaligned(fromByteOffset: offset + 4 * i + 2, as: Int16.self))
                    if abs(first) >= 32_735 { peaks += 1 }
                    if abs(next) >= 32_735 { peaks += 1 }
                    power += first * first + next * next
                    window[i] = window[160 + i]
                    window[160 + i] = (first + next) / 65_536
                }
                power /= 320 * 32_768 * 32_768
                var frame = Frame(time: ms, power: power)
                if let previous = levels.last, min(previous.power, power) >= 0.000009 {
                    let tone = Self.periodicity(window)
                    if let tone {
                        frame.voiced = true
                        levels[levels.count - 1].voiced = true
                        if tone.confidence >= 0.85 { frame.pitch = tone.hz }
                    }
                }
                levels.append(frame)
            }
        }
        guard !Task.isCancelled else {
            self.init(warning: nil)
            return
        }
        if peaks > levels.count * 320 / 100 {
            self.init(warning: "clipping")
            return
        }
        let peak = levels.map(\.power).max() ?? 0
        if peak > 0 && peak < 0.000009 {
            self.init(warning: "quiet")
            return
        }
        let voiced = levels.indices.compactMap { i -> Frame? in
            let frame = levels[i]
            let neighbors = levels[max(0, i - 3)...min(i + 3, levels.count - 1)]
            guard neighbors.lazy.filter(\.voiced).count >= 3,
                frame.voiced || (frame.power > 0.000016 && frame.power > peak * 0.002)
            else { return nil }
            return frame
        }
        guard voiced.count >= 12 else {
            self.init(warning: nil)
            return
        }
        var spans: [TimeSpan] = []
        var pauses: [TimeSpan] = []
        for frame in voiced {
            if let last = spans.last {
                if frame.time == last.endMs {
                    spans[spans.count - 1].endMs += 20
                    continue
                }
                if frame.time - last.endMs >= 400 {
                    pauses.append(TimeSpan(startMs: last.endMs, endMs: frame.time))
                }
            }
            spans.append(TimeSpan(startMs: frame.time, endMs: frame.time + 20))
        }
        self.init(
            spans: spans, pauses: pauses, pitch: Self.pitchEnding(voiced),
            volume: Self.volumeEnding(voiced), warning: nil
        )
    }

    private init(
        spans: [TimeSpan] = [], pauses: [TimeSpan] = [], pitch: Double? = nil,
        volume: Double? = nil, warning: String?
    ) {
        self.spans = spans
        self.pauses = pauses
        pitchChange = pitch
        volumeChange = volume
        self.warning = warning
    }

    private static func periodicity(_ window: [Float]) -> (hz: Double, confidence: Float)? {
        let centered = vDSP.add(-vDSP.mean(window), window)
        return centered.withUnsafeBufferPointer { samples in
            guard let base = samples.baseAddress else { return nil }
            var left = vDSP.sumOfSquares(centered)
            guard left > 0.001 else { return nil }
            var right = left
            var previous: Float = 1
            var rising = false
            var best: Float = 0
            var period = 0
            for lag in 1...124 {
                let length = samples.count - lag
                var product: Float = 0
                vDSP_dotpr(base, 1, base + lag, 1, &product, vDSP_Length(length))
                left -= samples[length] * samples[length]
                right -= samples[lag - 1] * samples[lag - 1]
                guard left + right > 0.0001 else { break }
                let correlation = 2 * product / (left + right)
                if rising && correlation < previous && previous > max(0.5, best + 0.06) {
                    if lag < 19 && previous >= 0.85 { return nil }
                    if lag >= 19 {
                        best = previous
                        period = lag - 1
                        if best >= 0.90 { break }
                    }
                }
                rising = correlation > previous
                previous = correlation
            }
            return period == 0 ? nil : (8000 / Double(period), best)
        }
    }

    private static func volumeEnding(_ voiced: [Frame]) -> Double? {
        guard voiced.count >= 150 else { return nil }
        let end = voiced.suffix(30)
        guard let first = end.first, let last = end.last, last.time - first.time <= 1380 else { return nil }
        func mean(_ frames: ArraySlice<Frame>) -> Double {
            frames.reduce(0) { $0 + Double($1.power) } / Double(frames.count)
        }
        return (100 * log10(mean(end) / mean(voiced.dropLast(30)))).rounded() / 10
    }

    private static func pitchEnding(_ voiced: [Frame]) -> Double? {
        guard let last = voiced.last, let first = voiced.first else { return nil }
        let start = last.time + 20 - 600
        guard start >= first.time else { return nil }
        let samples = voiced.suffix(30).filter { $0.time >= start && $0.pitch != nil }
        guard let head = samples.first, let tail = samples.last, head.time - start <= 120,
            last.time - tail.time <= 120
        else { return nil }
        for (a, b) in zip(samples, samples.dropFirst()) {
            guard b.time - a.time <= 160, let p = a.pitch, let q = b.pitch,
                abs(12 * log2(q / p)) <= 6
            else { return nil }
        }
        func median(_ frames: [Frame]) -> Double? {
            let hz = frames.compactMap(\.pitch).sorted()
            guard hz.count >= 6 else { return nil }
            return (hz[(hz.count - 1) / 2] + hz[hz.count / 2]) / 2
        }
        guard let from = median(samples.filter { $0.time < start + 300 }),
            let to = median(samples.filter { $0.time >= start + 300 })
        else { return nil }
        let change = 12 * log2(to / from)
        return abs(change) <= 8 ? (change * 10).rounded() / 10 : nil
    }
}
