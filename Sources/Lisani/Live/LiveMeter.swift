import Foundation

struct VoiceReading {
    let rms: Double
    let clipped: Bool
    let voiced: Bool

    init(_ input: [Float]) {
        guard input.count >= 80, input.allSatisfy(\.isFinite) else {
            rms = 0
            clipped = false
            voiced = false
            return
        }
        let mean = input.reduce(0, +) / Float(input.count)
        var energy: Float = 0
        var peaks = 0
        var crossings = 0
        var previous = input[0]
        for value in input {
            energy += (value - mean) * (value - mean)
            if abs(value) > 0.985 { peaks += 1 }
            if (value < mean) != (previous < mean) { crossings += 1 }
            previous = value
        }
        rms = sqrt(Double(energy) / Double(input.count))
        clipped = peaks * 100 > input.count
        let frequency = Double(crossings) * Double(LiveProtocol.rate) / (2 * Double(input.count))
        voiced =
            rms > 0.004 && frequency > 65 && frequency < 2_900
            && Self.hasPitch(input, mean: mean)
    }

    private static func hasPitch(_ input: [Float], mean: Float) -> Bool {
        let tail = min(input.count, 480)
        let start = input.count - tail
        let maximum = min(tail * 2 / 3, 212)
        for lag in stride(from: 38, through: maximum, by: 3) {
            var product: Float = 0
            var power: Float = 0
            for i in stride(from: start + lag, to: input.count, by: 3) {
                let a = input[i] - mean
                let b = input[i - lag] - mean
                product += a * b
                power += a * a + b * b
            }
            if product > power * 0.24 { return true }
        }
        return false
    }
}

struct LiveMeter {
    private var activity = 0
    private var silence = 0
    private var lastPartner = -1_000
    private var clipping = 0
    private var wordsChecked = 0
    private var nextTip = 0
    private var expires = 0
    private(set) var level = 0.0
    private(set) var speaking = false
    private(set) var tip: String?

    mutating func observe(you: [Float], partner: [Float], at time: Int, line: SpeechTurn?) {
        if VoiceReading(partner).rms > 0.003 { lastPartner = time }
        speaking = time - lastPartner < 150
        if speaking || time >= expires { tip = nil }
        guard !you.isEmpty else { return }
        let voice = VoiceReading(you)
        let ms = you.count / 16
        if voice.voiced {
            silence = 0
            activity += ms
        } else {
            silence += ms
            if silence > 130 { activity = 0 }
        }
        let target = voice.voiced && activity >= 28 ? min(1, sqrt(voice.rms * 5.5)) : 0
        let smoothing = 1 - exp(-Double(ms) / (target > level ? 24 : 84))
        level += smoothing * (target - level)
        if level < 0.005 { level = 0 }
        clipping = voice.clipped && voice.voiced ? clipping + ms : 0
        guard !speaking, time >= nextTip else { return }
        if clipping >= 260 {
            tip = "The mic is clipping. Move it a little farther away."
        } else if let line, time - line.endMs <= 1_500, line.endMs > wordsChecked {
            wordsChecked = line.endMs
            let duration = line.endMs - line.startMs
            let words = line.text.split(whereSeparator: \.isWhitespace)
            if duration >= 6_000 && words.count * 60_000 > duration * 195 {
                tip = "Your pace has picked up. Leave a beat between ideas."
            } else if words.suffix(24).filter({
                ["um", "uh", "erm"].contains(
                    $0.lowercased().trimmingCharacters(in: .punctuationCharacters))
            }).count >= 3 {
                tip = "Several fillers in this reply. A quiet pause works too."
            } else if duration >= 22_000 {
                tip = "You’ve held the floor for a while. Leave room for a reply."
            } else if duration >= 8_000 && words.count >= 12 {
                tip = "About \(words.count * 60_000 / duration) words per minute in this reply."
            }
        }
        if tip != nil {
            expires = time + 5_000
            nextTip = time + 25_000
        }
    }

    mutating func silenceMicrophone() {
        activity = 0
        clipping = 0
        level = 0
        tip = nil
    }
}
