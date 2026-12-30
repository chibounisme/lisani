import Foundation

struct LiveRecording {
    static let limit = 1_800_000
    private var media = CallMedia()
    private var muteStart: Int?
    private var fragments: [SpeechTurn] = []
    private var seen: Set<String> = []
    private(set) var muted: [TimeSpan] = []
    private(set) var user: SpeechTurn?
    private(set) var partner: SpeechTurn?

    mutating func setMuted(_ value: Bool, at time: Int) {
        if value {
            muteStart = muteStart ?? time
        } else if let start = muteStart {
            if time > start { muted.append(TimeSpan(startMs: start, endMs: time)) }
            muteStart = nil
        }
    }

    mutating func write(you: Data, partner: Data, at time: Int) {
        if muteStart == nil {
            Self.append(you, to: &media.you, at: time, after: muted.last?.endMs ?? 0)
        }
        Self.append(partner, to: &media.partner, at: time, after: 0)
    }

    private static func append(_ data: Data, to track: inout Data, at time: Int, after: Int) {
        guard !data.isEmpty else { return }
        let desired = min(limit * 32, max(after * 32, time * 32 - data.count))
        if track.count < after * 32 || desired > track.count + 32 * 60 {
            track.count = desired
        }
        track.append(data.prefix(limit * 32 - track.count))
    }

    mutating func caption(_ event: LiveEvent, from speaker: Speaker) {
        guard let start = event.startMs, let end = event.endMs,
            start >= 0, end > start, end <= 86_400_000,
            let text = event.delta, !text.isEmpty
        else { return }
        if let id = event.eventId, !id.isEmpty, !seen.insert(speaker.rawValue + id).inserted { return }
        let fragment = SpeechTurn(speaker: speaker, startMs: start, endMs: end, text: text)
        fragments.append(fragment)
        let own = speaker == .you ? user : partner
        let other = speaker == .you ? partner : user
        let line: SpeechTurn
        if var previous = own, Self.continues(previous, across: other, with: fragment) {
            previous.text += text
            previous.startMs = min(previous.startMs, start)
            previous.endMs = max(previous.endMs, end)
            line = previous
        } else {
            line = fragment
        }
        if speaker == .you { user = line } else { partner = line }
    }

    private static func continues(_ previous: SpeechTurn, across other: SpeechTurn?, with part: SpeechTurn)
        -> Bool
    {
        let gap = part.startMs - previous.endMs
        if gap < 1_000 && part.text.allSatisfy({ $0.isPunctuation || $0.isWhitespace }) { return true }
        if let other {
            if other.startMs >= previous.endMs, part.startMs >= other.startMs { return false }
            if other.endMs > previous.endMs, part.startMs >= other.endMs { return false }
        }
        return gap < 4_000
    }

    func turns(through duration: Int) -> [SpeechTurn] {
        var result: [SpeechTurn] = []
        var pieces: [[Int]] = []
        var last: [Speaker: Int] = [:]
        for id in fragments.indices.sorted(by: { fragments[$0].startMs < fragments[$1].startMs }) {
            var fragment = fragments[id]
            guard fragment.startMs < duration else { continue }
            fragment.endMs = min(duration, fragment.endMs)
            let speaker = fragment.speaker
            let other = last[speaker == .you ? .partner : .you].map { result[$0] }
            if let index = last[speaker], Self.continues(result[index], across: other, with: fragment) {
                pieces[index].append(id)
                result[index].endMs = max(result[index].endMs, fragment.endMs)
            } else {
                last[speaker] = result.count
                pieces.append([id])
                result.append(fragment)
            }
        }
        return zip(result, pieces).compactMap { turn, ids in
            var line = turn
            line.text = ids.sorted().map { fragments[$0].text }.joined().trimmingCharacters(
                in: .whitespacesAndNewlines)
            guard !line.text.allSatisfy(\.isPunctuation) else { return nil }
            return line
        }
    }

    mutating func finish(at time: Int) -> CallMedia {
        let time = min(time, Self.limit)
        setMuted(false, at: time)
        media.you.count = time * 32
        media.partner.count = time * 32
        for span in muted {
            media.you.resetBytes(in: (span.startMs * 32)..<(span.endMs * 32))
        }
        return media
    }
}
