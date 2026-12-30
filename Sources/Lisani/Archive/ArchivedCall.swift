import Foundation

typealias SavedJSON = [String: Any]

extension Dictionary where Key == String, Value == Any {
    static func read(_ data: Data?) -> Self? {
        guard let data else { return nil }
        return (try? JSONSerialization.jsonObject(with: data)) as? Self
    }

    func string(_ key: String) -> String? {
        guard let value = self[key] as? String, !value.isEmpty else { return nil }
        return value
    }

    func objects(_ key: String) -> [SavedJSON] {
        (self[key] as? [Any])?.compactMap { $0 as? SavedJSON } ?? []
    }

    func time(_ key: String) -> Int? {
        guard let value = self[key] as? Int, (0...7_200_000).contains(value) else { return nil }
        return value
    }

    func span(until limit: Int) -> TimeSpan? {
        guard let start = time("startMs"), let end = time("endMs"), end > start, end <= limit else {
            return nil
        }
        return TimeSpan(startMs: start, endMs: end)
    }
}

extension ArchiveDatabase {
    func legacyCalls() throws -> [PracticeCall] {
        guard try hasTable("archive_calls") else { return [] }
        let end =
            try hasTable("archive_chunks")
            ? """
            (SELECT max(at_ms + max(duration_ms,1)) FROM archive_chunks
             WHERE call_id=c.id AND track IN ('you','partner','camera')
               AND at_ms BETWEEN 0 AND 7199999 AND duration_ms BETWEEN 0 AND 120000
               AND at_ms + duration_ms <= 7200000)
            """ : "0"
        return try query(
            """
            SELECT id,created_ms,meta,\(end) FROM archive_calls c
            WHERE NOT EXISTS(SELECT 1 FROM native_calls n WHERE n.id=c.id)
            """
        ) { row in
            guard let id = row.text(0) else { throw ArchiveError.damaged }
            let created = Date(timeIntervalSince1970: Double(row.int(1)) / 1000)
            let recovered = row.int(3)
            guard let meta = SavedJSON.read(row.data(2)), meta["version"] as? Int == 1,
                meta["id"] as? String == id, meta["createdMs"] as? Int == row.int(1)
            else {
                var call = PracticeCall.unreadable(id: id, created: created)
                call.durationMs = recovered
                return call
            }
            let scene = meta["scene"] as? SavedJSON
            let duration = meta.time("durationMs") ?? 0
            var call = PracticeCall(
                id: id, created: created,
                title: meta.string("title") ?? scene?.string("listener") ?? "Saved conversation",
                situation: scene?.string("situation") ?? "",
                voice: meta.string("voice") ?? "marin",
                durationMs: max(duration, recovered),
                notes: meta.string("reflection") ?? "",
                partial: meta["status"] as? String != "complete" || recovered > duration
            )
            call.restoreTranscript(meta)
            call.restoreReview(meta)
            return call
        }
    }
}

extension PracticeCall {
    fileprivate mutating func restoreTranscript(_ meta: SavedJSON) {
        var seen: Set<String> = []
        for turn in meta.objects("turns") {
            guard let id = turn.string("id"), let time = turn.span(until: durationMs),
                let speaker = Speaker(rawValue: turn.string("speaker") ?? ""),
                let text = turn["text"] as? String, seen.insert(id).inserted
            else {
                partial = true
                continue
            }
            turns.append(
                SpeechTurn(
                    id: id, speaker: speaker, startMs: time.startMs, endMs: time.endMs,
                    text: text, original: turn.string("original")
                )
            )
        }
        turns.sort { $0.startMs < $1.startMs }
        muted = meta.objects("measures").compactMap {
            $0.string("kind") == "mute" ? $0.span(until: durationMs) : nil
        }
    }

    fileprivate mutating func restoreReview(_ meta: SavedJSON) {
        let decisions = meta["decisions"] as? [String: SavedJSON] ?? [:]
        let assessment = meta["previousReview"] as? SavedJSON ?? meta["review"] as? SavedJSON
        var saved = Set<Int>()
        for moment in meta.objects("moments") {
            let decision = decisions[moment.string("id") ?? ""]?.string("state")
            if let start = moment.time("startMs"), start < durationMs,
                decision == "keep" || (moment.string("kind") == "manual" && decision != "dismiss")
            {
                saved.insert(start)
            }
        }
        defer { bookmarks = saved.sorted() }
        let metrics = archivedMetrics(meta)
        guard assessment != nil || metrics.speakingMs > 0 || !metrics.pauses.isEmpty else { return }
        let result = assessment ?? [:]
        var report = CallReview(
            model: result.string("model") ?? "Local",
            metrics: metrics,
            frames: (result["videoFrames"] as? [Int] ?? []).filter { (0...durationMs).contains($0) },
            partial: partial || result.string("state") != "complete"
        )
        let replies = Dictionary(
            uniqueKeysWithValues: turns.filter { $0.speaker == .you }.map { ($0.id, $0) })
        for key in ["goal", "clarity", "relevance"] {
            guard decisions["verdict-\(key)"]?.string("state") != "dismiss",
                let outcome = result[key] as? SavedJSON, let turn = replies[outcome.string("turnId") ?? ""],
                let rating = outcome.string("rating"),
                ["yes", "partly", "no", "insufficient"].contains(rating),
                let reason = outcome.string("reason")
            else { continue }
            report.outcomes.append(
                Outcome(name: key.capitalized, rating: rating, reason: reason, atMs: turn.startMs)
            )
        }
        var ids = Set<String>()
        for finding in result.objects("findings") {
            guard let turnID = finding.string("turnId"), let turn = replies[turnID],
                let kind = finding.string("kind"), let span = finding.span(until: turn.endMs),
                span.startMs >= turn.startMs
            else { continue }
            let id = "\(turnID)-\(kind)-\(span.startMs)-\(span.endMs)"
            guard ids.insert(id).inserted else { continue }
            let decision = decisions[id]?.string("state")
            if decision == "keep" { saved.insert(span.startMs) }
            report.findings.append(
                ReviewFinding(
                    id: id, kind: kind, startMs: span.startMs, endMs: span.endMs,
                    quote: finding.string("quote") ?? "", explanation: finding.string("explanation") ?? "",
                    suggestion: finding.string("suggestion") ?? "", dismissed: decision == "dismiss"
                )
            )
        }
        review = report
    }

    private func archivedMetrics(_ meta: SavedJSON) -> SpeechMetrics {
        let replies = turns.filter { $0.speaker == .you && !$0.text.isEmpty }
        let words = replies.reduce(0) { $0 + $1.text.split(whereSeparator: \.isWhitespace).count }
        var values = SpeechMetrics(
            replies: replies.count, words: words,
            speakingMs: min(durationMs, meta.time("speechMs") ?? 0)
        )
        let speech = Dictionary(uniqueKeysWithValues: replies.map { ($0.id, $0) })
        var counted = 0
        var through = 0
        for sample in meta.objects("measured") {
            guard let turn = speech[sample.string("turnId") ?? ""],
                let span = sample.span(until: turn.endMs), span.startMs >= max(turn.startMs, through),
                let delivery = sample["delivery"] as? SavedJSON, delivery.string("signal") == "usable",
                let length = delivery.time("spanMs"), length <= span.endMs - span.startMs,
                let spoken = delivery.time("speechMs"), spoken <= length
            else { continue }
            through = span.endMs
            counted += spoken
            for gap in delivery.objects("gaps") {
                guard let pause = gap.span(until: length), pause.endMs - pause.startMs >= 400 else {
                    continue
                }
                values.pauses.append(
                    TimeSpan(startMs: span.startMs + pause.startMs, endMs: span.startMs + pause.endMs)
                )
            }
        }
        if counted > 0 { values.speakingMs = counted }
        if values.pauses.isEmpty {
            values.pauses = meta.objects("measures").compactMap {
                guard $0.string("kind") == "pause", let span = $0.span(until: durationMs),
                    replies.contains(where: { $0.startMs <= span.startMs && $0.endMs >= span.endMs })
                else { return nil }
                return span
            }
        }
        let length = replies.reduce(0) { $0 + $1.endMs - $1.startMs }
        if words >= 8 && length >= 5000 {
            values.wordsPerMinute = Int((Double(words) * 60_000 / Double(length)).rounded())
        }
        return values
    }
}
