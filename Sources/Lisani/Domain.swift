import Foundation

enum Speaker: String, Codable, Sendable {
    case you, partner
}

struct SpeechTurn: Codable, Sendable, Equatable, Identifiable {
    var id = UUID().uuidString
    var speaker: Speaker
    var startMs: Int
    var endMs: Int
    var text: String
    var original: String?
}

struct TimeSpan: Codable, Sendable, Equatable {
    var startMs: Int
    var endMs: Int
}

struct TimedFrame: Codable, Sendable, Equatable {
    var atMs: Int
    var jpeg: Data
}

struct CallMedia: Codable, Sendable, Equatable {
    var you = Data()
    var partner = Data()
    var frames: [TimedFrame] = []
}

struct PracticeCall: Codable, Sendable, Equatable, Identifiable {
    var id = UUID().uuidString
    var created = Date()
    var title: String
    var situation: String
    var voice = "marin"
    var durationMs = 0
    var turns: [SpeechTurn] = []
    var muted: [TimeSpan] = []
    var review: CallReview?
    var bookmarks: [Int] = []
    var notes = ""
    var partial = false
}

struct UsageItem: Codable, Sendable, Equatable, Identifiable {
    var id = UUID().uuidString
    var callID: String
    var created = Date()
    var model: String
    var kind: String
    var durationMs = 0
    var inputTokens: Int?
    var outputTokens: Int?
    var costUSD: Double?
}

struct CallReview: Codable, Sendable, Equatable {
    var model: String
    var metrics = SpeechMetrics()
    var findings: [ReviewFinding] = []
    var outcomes: [Outcome] = []
    var frames: [Int] = []
    var partial = false
    var issue: String?
}

struct SpeechMetrics: Codable, Sendable, Equatable {
    var replies = 0
    var words = 0
    var speakingMs = 0
    var wordsPerMinute: Int?
    var pauses: [TimeSpan] = []
    var pitchChange: Double?
    var volumeChange: Double?
}

struct ReviewFinding: Codable, Sendable, Equatable, Identifiable {
    var id = UUID().uuidString
    var kind: String
    var startMs: Int
    var endMs: Int
    var quote = ""
    var explanation: String
    var suggestion = ""
    var dismissed = false
}

struct Outcome: Codable, Sendable, Equatable {
    var name: String
    var rating: String
    var reason: String
    var atMs: Int
}
