import Foundation

struct FeedbackReport: Decodable {
    struct Verdict: Decodable {
        let rating: String
        let turnId: String
        let quote: String
        let evidenceId: String
        let evidenceQuote: String
        let reason: String
    }

    struct Finding: Decodable {
        let kind: String
        let turnId: String
        let quote: String
        let evidenceId: String
        let evidenceQuote: String
        let startMs: Int
        let endMs: Int
        let explanation: String
        let suggestion: String
        let movement: String
    }

    let goal: Verdict
    let clarity: Verdict
    let relevance: Verdict
    let findings: [Finding]

    func apply(to review: inout CallReview, request: ReviewRequest, local: LocalReview) throws {
        let evidence = Evidence(request: request, local: local)
        let outcomes = [("Goal", goal), ("Clarity", clarity), ("Relevance", relevance)].compactMap {
            evidence.outcome(name: $0, verdict: $1)
        }
        let notes = findings.compactMap(evidence.finding)
        guard !notes.isEmpty || !outcomes.isEmpty else { throw ReviewError.unusable }
        for outcome in outcomes where !review.outcomes.contains(where: { $0.name == outcome.name }) {
            review.outcomes.append(outcome)
        }
        for note in notes {
            review.findings.removeAll {
                $0.kind == note.kind && $0.startMs < note.endMs && $0.endMs > note.startMs
            }
            review.findings.append(note)
        }
    }
}

private struct Evidence {
    let request: ReviewRequest
    let local: LocalReview

    private func anchored(_ quote: String, in text: String) -> Bool {
        guard !quote.isEmpty, quote.count <= 240,
            quote == quote.trimmingCharacters(in: .whitespacesAndNewlines),
            let range = text.range(of: quote), text[range.upperBound...].range(of: quote) == nil
        else { return false }
        let word: (Character) -> Bool = { $0.isLetter || $0.isNumber || "'’".contains($0) }
        if let before = text[..<range.lowerBound].last, word(before) { return false }
        if let after = text[range.upperBound...].first, word(after) { return false }
        let negation = #"(?i)\b(?:not|no|never|nothing|cannot|\w+n['’]t)\b"#
        guard text.range(of: negation, options: .regularExpression) != nil else { return true }
        let all = text.startIndex..<text.endIndex
        var context = all
        text.enumerateSubstrings(in: all, options: [.bySentences, .substringNotRequired]) {
            _, sentence, _, stop in
            if sentence.contains(range.lowerBound) { context = sentence.lowerBound..<context.upperBound }
            if sentence.upperBound >= range.upperBound {
                context = context.lowerBound..<sentence.upperBound
                stop = true
            }
        }
        let before = context.lowerBound..<range.lowerBound
        let after = range.upperBound..<context.upperBound
        return text.range(of: negation, options: .regularExpression, range: before) == nil
            && text.range(of: negation, options: .regularExpression, range: after) == nil
    }

    private func safe(_ text: String) -> Bool {
        let unsafe =
            #"(?i)\b(?:diagnos\w*|anxi\w*|stutter\w*|stammer\w*|disorder\w*|tic[s]?|abnormal\w*|patholog\w*|nervous\w*|confidence|confident|insecure|accent|autis\w*|dysflu\w*|syndrome|disab\w*|symptom\w*|stress\w*|afraid|depress\w*|fear\w*|emotion\w*|disflu\w*|ashamed|embarrass\w*|cure|ugly|appearance|medic\w*|therapy)\b"#
        return text.count <= 320
            && !text.unicodeScalars.contains(where: CharacterSet.controlCharacters.contains)
            && !ReviewRequest.sensitive(text) && text.range(of: unsafe, options: .regularExpression) == nil
    }

    private func user(_ id: String, quote: String) -> SpeechTurn? {
        guard let turn = local.turns.first(where: { $0.id == id && $0.speaker == .you }),
            anchored(quote, in: turn.text)
        else { return nil }
        return turn
    }

    private func reply(to turn: SpeechTurn, id: String, quote: String) -> SpeechTurn? {
        guard let index = local.turns.firstIndex(where: { $0.id == turn.id }),
            index + 1 < local.turns.count
        else { return nil }
        let reply = local.turns[index + 1]
        guard reply.speaker == .partner, reply.id == id, reply.startMs >= turn.endMs,
            anchored(quote, in: reply.text),
            reply.text.range(
                of: #"(?i)\b(?:audio|microphone|connection|noise|cut out|signal|hear you)\b"#,
                options: .regularExpression
            ) == nil
        else { return nil }
        return reply
    }

    private func unclear(_ text: String) -> Bool {
        text.range(
            of:
                #"(?i)\b(?:clarify|unclear|confused|don['’]t understand|didn['’]t understand|not sure|what do you mean|which one|what exactly|could you explain|still need|didn['’]t answer|missing)\b"#,
            options: .regularExpression
        ) != nil
    }

    func outcome(name: String, verdict: FeedbackReport.Verdict) -> Outcome? {
        guard local.complete, ["yes", "partly", "no"].contains(verdict.rating),
            !verdict.reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, safe(verdict.reason),
            let turn = user(verdict.turnId, quote: verdict.quote)
        else { return nil }
        let partner = reply(to: turn, id: verdict.evidenceId, quote: verdict.evidenceQuote)
        if !verdict.evidenceId.isEmpty || !verdict.evidenceQuote.isEmpty {
            guard partner != nil else { return nil }
        }
        if verdict.rating != "yes" {
            guard let partner, partner.id == local.turns.last?.id, unclear(verdict.evidenceQuote)
            else { return nil }
        } else if name == "Clarity" {
            guard let partner, !unclear(partner.text) else { return nil }
        }
        let proof = partner == nil ? "" : " Partner: “\(verdict.evidenceQuote)”"
        return Outcome(
            name: name, rating: verdict.rating,
            reason: "\(verdict.reason) “\(verdict.quote)”\(proof)", atMs: turn.startMs
        )
    }

    func finding(_ item: FeedbackReport.Finding) -> ReviewFinding? {
        guard let turn = user(item.turnId, quote: item.quote),
            item.startMs >= max(turn.startMs, request.window.startMs),
            item.endMs <= min(turn.endMs, request.window.endMs), item.endMs > item.startMs
        else { return nil }
        var explanation = item.explanation
        var suggestion = item.suggestion
        if ["success", "clarity", "wording"].contains(item.kind) {
            guard !explanation.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
                safe(explanation), safe(suggestion), item.movement == "none"
            else { return nil }
            if item.kind == "clarity" || !item.evidenceId.isEmpty || !item.evidenceQuote.isEmpty {
                guard item.kind != "wording",
                    reply(to: turn, id: item.evidenceId, quote: item.evidenceQuote) != nil,
                    item.kind != "clarity" || unclear(item.evidenceQuote)
                else { return nil }
                explanation += " Partner: “\(item.evidenceQuote)”"
            }
        } else {
            guard request.model == .astra,
                request.audio.contains(where: { $0.startMs <= item.startMs && item.endMs <= $0.endMs }),
                local.speech.contains(where: { $0.startMs < item.endMs && item.startMs < $0.endMs }),
                item.endMs - item.startMs <= 6000,
                let description = observation(item)
            else { return nil }
            explanation = description
            suggestion = ""
        }
        return ReviewFinding(
            kind: item.kind, startMs: item.startMs, endMs: item.endMs, quote: item.quote,
            explanation: explanation, suggestion: suggestion
        )
    }

    private func observation(_ item: FeedbackReport.Finding) -> String? {
        switch item.kind {
        case "repeat": return "A sound or word seems to repeat here."
        case "restart": return "You appear to start a phrase again here."
        case "stretch": return "One sound seems to last longer here."
        case "start": return "The first sound appears to stop and start again."
        case "movement":
            let times = request.frames.map(\.atMs).filter { $0 >= item.startMs && $0 < item.endMs }
            guard times.count >= 3,
                (2..<times.count).contains(where: {
                    times[$0] - times[$0 - 2] <= 1000
                })
            else { return nil }
            switch item.movement {
            case "lip_contact": return "Your lips appear to meet here."
            case "lip_opening": return "Your lips appear to part here."
            case "jaw": return "Your jaw appears to move here."
            case "brow_raise": return "Your eyebrows appear to rise here."
            case "eye_closure": return "Your eyes appear to close briefly here."
            default: return nil
            }
        default: return nil
        }
    }
}
