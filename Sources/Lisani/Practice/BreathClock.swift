import Foundation

struct BreathClock {
    enum Pace: CaseIterable {
        case short, extended, even

        var inhale: Int {
            switch self {
            case .short: 3
            case .extended: 4
            case .even: 5
            }
        }

        var exhale: Int { self == .extended ? 6 : inhale }
    }

    enum Phase: String {
        case idle = "Start"
        case ready = "Get ready"
        case inhale = "Breathe in"
        case exhale = "Breathe out"
        case paused = "Paused"
        case finished = "Again"
    }

    struct Frame {
        let phase: Phase
        let seconds: Int
        let remaining: Int
        let depth: Double
    }

    var minutes = 1
    var pace = Pace.extended
    private var startTime: TimeInterval?
    private var pauseTime: TimeInterval?
    private(set) var finished = false
    var active: Bool { startTime != nil }
    var paused: Bool { pauseTime != nil }

    mutating func start(at now: TimeInterval) {
        startTime = now + 4
        pauseTime = nil
        finished = false
    }

    mutating func toggle(at now: TimeInterval) {
        guard let startTime, now >= startTime, now - startTime < Double(minutes * 60) || paused
        else { return }
        if let pauseTime {
            self.startTime = startTime + max(0, now - pauseTime)
            self.pauseTime = nil
        } else {
            pauseTime = now
        }
    }

    mutating func stop(completed: Bool = false) {
        startTime = nil
        pauseTime = nil
        finished = completed
    }

    func frame(at now: TimeInterval) -> Frame {
        let duration = minutes * 60
        guard let startTime else {
            return Frame(phase: finished ? .finished : .idle, seconds: 0, remaining: duration, depth: 0)
        }
        let elapsed = (pauseTime ?? now) - startTime
        if elapsed < 0 {
            return Frame(phase: .ready, seconds: Int(ceil(-elapsed)), remaining: duration, depth: 0)
        }
        if elapsed >= Double(duration) {
            return Frame(phase: .finished, seconds: 0, remaining: 0, depth: 0)
        }
        let cycle = Double(pace.inhale + pace.exhale)
        let position = elapsed.truncatingRemainder(dividingBy: cycle)
        let inhale = position < Double(pace.inhale)
        let left = (inhale ? Double(pace.inhale) : cycle) - position
        let progress = inhale ? position / Double(pace.inhale) : left / Double(pace.exhale)
        return Frame(
            phase: paused ? .paused : inhale ? .inhale : .exhale,
            seconds: Int(ceil(left)), remaining: duration - Int(elapsed),
            depth: 0.5 - 0.5 * cos(.pi * progress)
        )
    }
}
