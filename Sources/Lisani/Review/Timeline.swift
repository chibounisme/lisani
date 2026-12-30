import Foundation

struct Timeline {
    let turns: [SpeechTurn]

    init(_ call: PracticeCall) {
        turns = call.turns.sorted { $0.startMs < $1.startMs }
    }

    func index(at position: Int) -> Int? {
        var low = 0
        var high = turns.count
        while low < high {
            let middle = (low + high) / 2
            if turns[middle].startMs <= position {
                low = middle + 1
            } else {
                high = middle
            }
        }
        return low > 0 ? low - 1 : nil
    }

    func time(at offset: Double, rows: [String: Double]) -> Int? {
        let anchors = turns.compactMap { turn in rows[turn.id].map { ($0, turn.startMs) } }
        guard let first = anchors.first else { return nil }
        if offset <= first.0 { return first.1 }
        var previous = first
        for (top, ms) in anchors.dropFirst() {
            if top > offset {
                let fraction = (offset - previous.0) / (top - previous.0)
                return previous.1 + Int(fraction * Double(ms - previous.1))
            }
            previous = (top, ms)
        }
        return previous.1
    }
}

extension PracticeCall {
    mutating func correct(turnID: String, text: String) throws {
        guard let index = turns.firstIndex(where: { $0.id == turnID }) else { return }
        let replacement = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !replacement.isEmpty, replacement != turns[index].text else { return }
        guard !replacement.containsSecret else { throw InputError.credential }
        if turns[index].original == nil { turns[index].original = turns[index].text }
        turns[index].text = replacement
        review = nil
    }

    mutating func toggleBookmark(at position: Int) {
        if let index = bookmarks.firstIndex(where: { abs($0 - position) < 500 }) {
            bookmarks.remove(at: index)
        } else {
            bookmarks.append(position)
            bookmarks.sort()
        }
    }
}
