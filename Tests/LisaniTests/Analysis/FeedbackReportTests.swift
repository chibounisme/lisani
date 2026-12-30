import Testing

@testable import Lisani

struct FeedbackReportTests {
    private let insufficient = FeedbackReport.Verdict(
        rating: "insufficient", turnId: "", quote: "", evidenceId: "", evidenceQuote: "", reason: "")

    private func verdict(_ quote: String, reason: String = "You proposed Friday.") -> FeedbackReport.Verdict {
        FeedbackReport.Verdict(
            rating: "yes", turnId: "1", quote: quote, evidenceId: "2", evidenceQuote: "Friday it is.",
            reason: reason)
    }

    private func evaluate(_ text: String, quote: String) throws -> [Outcome] {
        let call = reviewCall(text: text)
        let local = LocalReview(call: call, media: CallMedia())
        let request = ReviewRequest(
            model: .luna, window: TimeSpan(startMs: 0, endMs: call.durationMs), audio: [], frames: [])
        let result = FeedbackReport(
            goal: verdict(quote), clarity: insufficient, relevance: insufficient, findings: [])
        var review = local.result
        try result.apply(to: &review, request: request, local: local)
        return review.outcomes
    }

    @Test func unrelatedNegationDoesNotDiscardAnAccurateQuote() throws {
        let before = try evaluate("No thanks. Friday works.", quote: "Friday works.")
        let after = try evaluate("Friday works. I can’t do Saturday.", quote: "Friday works")
        #expect(before.count == 1)
        #expect(after.count == 1)
    }

    @Test func aQuoteCannotReverseTheMeaningOfItsSentence() throws {
        for text in [
            "I don’t think Friday works.",
            "Friday works for you, not me.",
            "No, I never said Friday works.",
        ] {
            #expect(throws: ReviewError.self) { try evaluate(text, quote: "Friday works") }
        }
        let full = try evaluate(
            "I can’t do Tuesday, but Friday works.", quote: "I can’t do Tuesday, but Friday works.")
        #expect(full.count == 1)
    }

    @Test func laterWindowsFillOnlyTheMissingOutcomes() throws {
        let local = LocalReview(call: reviewCall(), media: CallMedia())
        var review = local.result
        let first = FeedbackReport(
            goal: verdict("Friday morning"), clarity: insufficient, relevance: insufficient, findings: [])
        let later = verdict("Friday morning", reason: "You named a time.")
        let second = FeedbackReport(goal: later, clarity: later, relevance: later, findings: [])
        for (index, report) in [first, second].enumerated() {
            let window = TimeSpan(startMs: index * 600_000, endMs: (index + 1) * 600_000)
            let request = ReviewRequest(model: .astra, window: window, audio: [], frames: [])
            try report.apply(to: &review, request: request, local: local)
        }
        #expect(review.outcomes.map(\.name) == ["Goal", "Clarity", "Relevance"])
        #expect(review.outcomes.first?.reason.hasPrefix("You proposed Friday.") == true)
    }
}
