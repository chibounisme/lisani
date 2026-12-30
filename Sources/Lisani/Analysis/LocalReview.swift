import Foundation

struct LocalReview {
    let turns: [SpeechTurn]
    let complete: Bool
    private(set) var result = CallReview(model: "On device")
    private(set) var microphone: [TimeSpan] = []
    private(set) var speech: [TimeSpan] = []

    init(call: PracticeCall, media: CallMedia) {
        let sorted = call.turns.filter {
            $0.startMs >= 0 && $0.startMs < $0.endMs && $0.endMs <= call.durationMs
        }.sorted { $0.startMs < $1.startMs }
        turns = sorted.enumerated().map { index, turn in
            SpeechTurn(
                id: String(index + 1), speaker: turn.speaker, startMs: turn.startMs,
                endMs: turn.endMs, text: turn.text.trimmingCharacters(in: .whitespacesAndNewlines)
            )
        }
        complete =
            !call.partial && turns.count == call.turns.count && turns.allSatisfy { !$0.text.isEmpty }
            && turns.contains { $0.speaker == .partner }
        result.partial = !complete
        let exclusions = Self.exclusions(call: call, turns: turns, media: media)
        let available = media.you.count / 32
        var previous = 0
        var timedWords = 0
        var timedMs = 0
        var metrics = SpeechMetrics()
        for turn in turns where turn.speaker == .you {
            if Task.isCancelled { break }
            let words = turn.text.matches(of: /[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/)
            if !turn.text.isEmpty {
                metrics.replies += 1
                metrics.words += words.count
                result.findings += Self.patterns(in: turn)
            }
            let regions = Self.regions(
                start: max(turn.startMs, previous), end: min(turn.endMs, available), excluding: exclusions
            )
            previous = max(previous, turn.endMs)
            let whole =
                regions.count == 1 && regions.first?.startMs == turn.startMs
                && regions.first?.endMs == turn.endMs
            if !whole { result.partial = true }
            for range in regions {
                let signal = SpeechSignal(pcm: media.you, range: range)
                if let warning = signal.warning {
                    result.findings.append(Self.warning(warning, range: range))
                }
                guard let first = signal.spans.first, let last = signal.spans.last else {
                    result.partial = true
                    continue
                }
                microphone.append(range)
                speech += signal.spans
                metrics.speakingMs += signal.speakingMs
                metrics.pauses += signal.pauses
                if whole && !words.isEmpty
                    && turn.text.range(of: #"[^\P{L}\p{Latin}]"#, options: .regularExpression) == nil
                {
                    timedWords += words.count
                    timedMs += last.endMs - first.startMs
                }
                if range.endMs == turn.endMs {
                    if let pitch = signal.pitchChange, abs(pitch) >= abs(metrics.pitchChange ?? 0) {
                        metrics.pitchChange = pitch
                    }
                    if let change = signal.volumeChange, abs(change) >= abs(metrics.volumeChange ?? 0) {
                        metrics.volumeChange = change
                    }
                }
            }
        }
        if timedWords >= 8 && timedMs >= 5000 {
            metrics.wordsPerMinute = Int((Double(timedWords) * 60_000 / Double(timedMs)).rounded())
        }
        if let gap = metrics.pauses.max(by: { $0.length < $1.length }), gap.length >= 1000 {
            let seconds = String(format: "%.1f", Double(gap.length) / 1000)
            result.findings.append(
                ReviewFinding(
                    kind: "pause", startMs: gap.startMs, endMs: gap.endMs,
                    explanation: "There was a \(seconds)-second pause within this reply.",
                    suggestion: "Listen for whether the pause separated two ideas or interrupted a phrase."
                )
            )
        }
        result.metrics = metrics
        result.findings.sort { $0.startMs < $1.startMs }
    }

    private static func patterns(in turn: SpeechTurn) -> [ReviewFinding] {
        var findings: [ReviewFinding] = []
        let repeatPattern = #"(?i)\b(\p{L}+(?:[ ]+\p{L}+){0,4})(?:[\s,–—-]+\1)+\b"#
        if let range = turn.text.range(of: repeatPattern, options: .regularExpression) {
            findings.append(
                ReviewFinding(
                    kind: "repeat", startMs: turn.startMs, endMs: turn.endMs,
                    quote: String(turn.text[range]),
                    explanation: "This phrase appears more than once in the transcript.",
                    suggestion: "Check the recording to hear whether you repeated it for emphasis."
                )
            )
        }
        if let range = turn.text.range(of: #"(?i)\b(?:um+|uh+|erm+)\b"#, options: .regularExpression) {
            findings.append(
                ReviewFinding(
                    kind: "filler", startMs: turn.startMs, endMs: turn.endMs,
                    quote: String(turn.text[range]),
                    explanation: "The transcript includes a filler here.",
                    suggestion: "Try a brief pause before the next phrase if you want a cleaner transition."
                )
            )
        }
        return findings
    }

    private static func warning(_ kind: String, range: TimeSpan) -> ReviewFinding {
        let clipping = kind == "clipping"
        return ReviewFinding(
            kind: kind, startMs: range.startMs, endMs: range.endMs,
            explanation: clipping ? "This audio clipped." : "The recording was too quiet to measure.",
            suggestion: clipping ? "Reduce the microphone input level." : "Check your microphone distance."
        )
    }

    private static func exclusions(call: PracticeCall, turns: [SpeechTurn], media: CallMedia) -> [TimeSpan] {
        var blocked = call.muted.filter { $0.startMs < $0.endMs }
        for turn in turns where turn.speaker == .partner {
            blocked.append(TimeSpan(startMs: turn.startMs, endMs: turn.endMs))
        }
        media.partner.withUnsafeBytes { (bytes: UnsafeRawBufferPointer) in
            let limit = min(call.durationMs, bytes.count / 32)
            var onset: Int?
            for ms in stride(from: 0, to: limit, by: 20) {
                if Task.isCancelled { break }
                let active = stride(from: ms * 32, to: min(ms + 20, limit) * 32, by: 16).contains {
                    let sample = bytes.loadUnaligned(fromByteOffset: $0, as: Int16.self)
                    return sample.magnitude > 100
                }
                if active {
                    onset = onset ?? ms
                } else if let start = onset {
                    blocked.append(TimeSpan(startMs: start, endMs: ms))
                    onset = nil
                }
            }
            if let onset { blocked.append(TimeSpan(startMs: onset, endMs: limit)) }
        }
        return blocked.sorted { $0.startMs < $1.startMs }
    }

    private static func regions(start: Int, end: Int, excluding spans: [TimeSpan]) -> [TimeSpan] {
        var result: [TimeSpan] = []
        var cursor = start
        for span in spans where span.endMs > cursor {
            if cursor >= end || span.startMs >= end { break }
            if cursor < span.startMs { result.append(TimeSpan(startMs: cursor, endMs: span.startMs)) }
            cursor = span.endMs
        }
        if cursor < end { result.append(TimeSpan(startMs: cursor, endMs: end)) }
        return result
    }
}

extension TimeSpan {
    fileprivate var length: Int { endMs - startMs }
}
