import Foundation

private struct SavedAnswer {
    let id: Int
    let group: Int
    let created: Date
    let duration: Int
    let summary: SavedJSON
    let transcript: String
    let reflection: String?
    let mark: Int
    let interrupted: Bool
    let confirmed: [Int]

    init(row: ArchiveDatabase.Row) {
        id = row.int(0)
        group = row.int(1)
        created = Date(timeIntervalSince1970: Double(row.int(2)) / 1000)
        summary = SavedJSON.read(row.data(3)) ?? [:]
        transcript = row.text(4) ?? ""
        reflection = row.text(5)
        mark = row.int(6)
        interrupted = row.int(7) != 0
        let length = max(0, row.int(8) - 44) / 32
        duration = min(120_000, max(length, summary.time("durationMs") ?? 0))
        if let data = row.data(9, limit: 131_072),
            let moments = try? JSONSerialization.jsonObject(with: data) as? [SavedJSON],
            moments.count <= 12
        {
            confirmed = moments.compactMap { [duration] moment in
                guard moment.string("status") == "confirmed" else { return nil }
                return moment.span(until: duration)?.startMs
            }
        } else {
            confirmed = []
        }
    }
}

extension ArchiveDatabase {
    private func answers(for id: Int? = nil) throws -> [SavedAnswer] {
        let grouped = try groupedSessions
        let owner = grouped ? "coalesce(owner_id,id)" : "id"
        let order = grouped ? "answer_number,id" : "id"
        let moments =
            try hasTable("session_moments")
            ? "(SELECT moments FROM session_moments WHERE session_id=s.id)" : "NULL"
        let filter =
            id == nil
            ? "NOT EXISTS(SELECT 1 FROM native_calls n WHERE n.id='session:'||s.root)"
            : "s.root=?1"
        return try query(
            """
            SELECT id,root,created_ms,summary,transcript,reflection,coalesce(mark_ms,-1),interrupted,
                   length(wav),\(moments)
            FROM (SELECT *, \(owner) AS root FROM sessions) s
            WHERE \(filter) ORDER BY root,\(order)
            """, id.map { [.integer($0)] } ?? [], SavedAnswer.init
        )
    }

    func sessions() throws -> [PracticeCall] {
        guard try hasTable("sessions") else { return [] }
        let hasReview = try hasTable("session_reviews")
        let groups = Dictionary(grouping: try answers(), by: \.group)
        return try groups.compactMap { group, answers in
            guard let root = answers.first(where: { $0.id == group }) else { return nil }
            var review: SavedJSON?
            if hasReview {
                review =
                    try query(
                        "SELECT content FROM session_reviews WHERE session_id=?", [.integer(group)]
                    ) { SavedJSON.read($0.data(0)) }.first ?? nil
            }
            let scene = review?["scene"] as? SavedJSON
            let exercise = root.summary.string("exercise")?.replacingOccurrences(of: "-", with: " ")
            var call = PracticeCall(
                id: "session:\(group)", created: root.created,
                title: scene?.string("listener") ?? exercise?.capitalized ?? "Saved practice",
                situation: scene?.string("situation") ?? "", notes: root.reflection ?? ""
            )
            var metrics = SpeechMetrics()
            var selected: TimeSpan?
            for answer in answers {
                guard call.durationMs + answer.duration <= 7_200_000 else {
                    call.partial = true
                    break
                }
                if answer.interrupted { call.partial = true }
                if answer.id == root.id {
                    selected = TimeSpan(startMs: call.durationMs, endMs: call.durationMs + answer.duration)
                }
                if !answer.transcript.isEmpty {
                    call.turns.append(
                        SpeechTurn(
                            id: "answer:\(answer.id)", speaker: .you, startMs: call.durationMs,
                            endMs: call.durationMs + answer.duration, text: answer.transcript
                        ))
                    metrics.words += answer.transcript.split(whereSeparator: \.isWhitespace).count
                    metrics.replies += 1
                }
                if (0..<answer.duration).contains(answer.mark) {
                    call.bookmarks.append(call.durationMs + answer.mark)
                }
                call.bookmarks += answer.confirmed.map { call.durationMs + $0 }
                metrics.speakingMs += min(answer.duration, answer.summary.time("speechMs") ?? 0)
                call.durationMs += answer.duration
            }
            call.bookmarks = Set(call.bookmarks).sorted()
            if answers.count == 1, let pace = root.summary["wpm"] as? Int, (1...1000).contains(pace) {
                metrics.wordsPerMinute = pace
            }
            let feedback = (review?["feedback"] as? SavedJSON)?.string("text")
            if feedback != nil || metrics.speakingMs > 0 {
                let model = (root.summary["conversation"] as? SavedJSON)?.string("model") ?? "Local"
                var report = CallReview(model: model, metrics: metrics, partial: call.partial)
                if let feedback, let selected {
                    report.findings = [
                        ReviewFinding(
                            id: "feedback:\(group)", kind: "feedback", startMs: selected.startMs,
                            endMs: selected.endMs, explanation: feedback
                        )
                    ]
                }
                call.review = report
            }
            return call
        }
    }

    func sessionMedia(_ id: Int) throws -> CallMedia {
        let entries = try answers(for: id)
        guard entries.contains(where: { $0.id == id }) else { throw ArchiveError.missing }
        let hasFrames = try hasTable("session_frames")
        var media = CallMedia()
        var offset = 0
        var remaining = 256 * 1024 * 1024
        for entry in entries {
            guard offset + entry.duration <= 7_200_000 else { throw ArchiveError.damaged }
            try query("SELECT wav FROM sessions WHERE id=?", [.integer(entry.id)]) { row in
                if let wav = row.data(0), let pcm = wav.voicePCM() {
                    media.you.place(pcm, at: offset)
                }
            }
            if hasFrames {
                try query(
                    "SELECT at_ms,jpeg FROM session_frames WHERE session_id=? ORDER BY at_ms",
                    [.integer(entry.id)]
                ) { row in
                    let at = row.int(0)
                    if (0..<entry.duration).contains(at) {
                        try? media.appendFrame(
                            row.data(1, limit: 262_144), at: offset + at, remaining: &remaining)
                    }
                }
            }
            offset += entry.duration
        }
        return media
    }
}

extension Data {
    fileprivate func voicePCM() -> Data? {
        guard count >= 44, self[0..<4] == Data("RIFF".utf8), self[8..<12] == Data("WAVE".utf8) else {
            return nil
        }
        func number(_ start: Int, _ length: Int) -> Int {
            self[start..<(start + length)].reversed().reduce(0) { $0 * 256 + Int($1) }
        }
        var offset = 12
        var valid = false
        while offset + 8 <= count {
            let tag = self[offset..<(offset + 4)]
            let size = number(offset + 4, 4)
            offset += 8
            guard size <= count - offset else { return nil }
            if tag == Data("fmt ".utf8), size >= 16 {
                valid =
                    number(offset, 2) == 1 && number(offset + 2, 2) == 1
                    && number(offset + 4, 4) == 16_000 && number(offset + 14, 2) == 16
            }
            if tag == Data("data".utf8), valid, size.isMultiple(of: 2), size <= 120_000 * 32 {
                return subdata(in: offset..<(offset + size))
            }
            offset += size + size % 2
        }
        return nil
    }
}
