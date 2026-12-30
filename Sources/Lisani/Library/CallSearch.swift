import Foundation

extension PracticeCall {
    func matches(_ query: String) -> Bool {
        let words = query.split(whereSeparator: \.isWhitespace)
        return words.allSatisfy { word in
            let term = String(word)
            return title.localizedStandardContains(term) || situation.localizedStandardContains(term)
                || notes.localizedStandardContains(term)
                || turns.contains { $0.text.localizedStandardContains(term) }
        }
    }
}
