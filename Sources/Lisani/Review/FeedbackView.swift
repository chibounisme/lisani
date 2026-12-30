import SwiftUI

struct FeedbackView: View {
    let call: PracticeCall
    let review: CallReview
    let model: Workspace
    let player: ReviewPlayer
    @State private var expanded = false
    @State private var showDismissed = false

    private var visible: [ReviewFinding] {
        review.findings.filter { !$0.dismissed || showDismissed }
    }

    var body: some View {
        if let issue = review.issue {
            Text(issue).foregroundStyle(.secondary)
        } else if review.partial {
            Text("Only the available parts of the call could be assessed.").foregroundStyle(.secondary)
        }
        measurements
        if !review.outcomes.isEmpty {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("Conversation").font(.headline)
                    Spacer()
                    let scored = review.outcomes.filter { $0.rating != "insufficient" }
                    if !review.partial, scored.count > 1 {
                        let met = scored.filter { $0.rating == "yes" }.count
                        Text("\(met) of \(scored.count) goals met").foregroundStyle(.secondary)
                    }
                }
                ForEach(review.outcomes.indices, id: \.self) { index in
                    let outcome = review.outcomes[index]
                    HStack(alignment: .firstTextBaseline) {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(outcome.name).fontWeight(.medium)
                            Text(outcome.verdict).font(.callout)
                                .foregroundStyle(outcome.rating == "yes" ? Color.success : Color.secondary)
                        }.frame(width: 80, alignment: .leading)
                        Text(outcome.reason).foregroundStyle(.secondary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        playback(outcome.atMs, positive: outcome.rating == "yes")
                    }
                }
            }
        }
        if !review.findings.isEmpty {
            VStack(alignment: .leading, spacing: 16) {
                HStack {
                    Text("Feedback").font(.headline)
                    Spacer()
                    if review.findings.contains(where: \.dismissed) {
                        Button(showDismissed ? "Hide dismissed" : "Show dismissed") {
                            showDismissed.toggle()
                        }.buttonStyle(.link)
                    }
                }
                ForEach(visible.prefix(expanded ? visible.count : 5)) { finding in
                    HStack(alignment: .firstTextBaseline, spacing: 12) {
                        playback(finding.startMs, positive: finding.kind == "success")
                        VStack(alignment: .leading, spacing: 5) {
                            if !finding.quote.isEmpty {
                                Text("“\(finding.quote)”").fontWeight(.medium)
                            }
                            Text(finding.explanation)
                            if !finding.suggestion.isEmpty {
                                Text(finding.suggestion).foregroundStyle(.secondary)
                            }
                        }.textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading)
                        Button(
                            finding.dismissed ? "Restore feedback" : "Dismiss feedback",
                            systemImage: finding.dismissed ? "arrow.uturn.backward" : "xmark"
                        ) {
                            toggle(finding)
                        }.buttonStyle(.borderless).labelStyle(.iconOnly).foregroundStyle(.secondary)
                    }
                    .fixedSize(horizontal: false, vertical: true)
                }
                if visible.count > 5 {
                    Button(expanded ? "Show less" : "Show all \(visible.count) observations") {
                        expanded.toggle()
                    }.buttonStyle(.link)
                }
            }
        }
    }

    private var measurements: some View {
        let stats = review.metrics
        return LazyVGrid(columns: [GridItem(.adaptive(minimum: 183), spacing: 28)], spacing: 12) {
            metric("Replies", String(stats.replies))
            metric("Words", String(stats.words))
            if stats.speakingMs > 0 {
                metric("Speaking time", String(format: "%.1f s", Double(stats.speakingMs) / 1000))
                metric("Pauses", String(stats.pauses.count))
            }
            if let pace = stats.wordsPerMinute { metric("Words per minute", String(pace)) }
            if let pitch = stats.pitchChange {
                metric("Pitch change", String(format: "%+.1f st", pitch))
                    .help("Largest measured pitch change near the end of a reply, in semitones.")
            }
            if let volume = stats.volumeChange {
                metric("Volume change", String(format: "%+.1f dB", volume))
                    .help("Largest measured change in volume near the end of a reply.")
            }
        }
    }

    private func metric(_ name: String, _ value: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Text(name).foregroundStyle(.secondary)
            Spacer(minLength: 0)
            Text(value).monospacedDigit().fontWeight(.semibold)
        }
        .accessibilityElement(children: .combine)
    }

    private func playback(_ ms: Int, positive: Bool) -> some View {
        Button(ms.clockTime, systemImage: "play.fill") { player.play(from: ms) }
            .buttonStyle(.plain).monospacedDigit().font(.callout)
            .foregroundStyle(positive ? Color.success : Color.brand)
            .disabled(!player.available).fixedSize()
    }

    private func toggle(_ finding: ReviewFinding) {
        guard let index = review.findings.firstIndex(where: { $0.id == finding.id }) else { return }
        var updated = call
        updated.review?.findings[index].dismissed.toggle()
        Task { _ = await model.edit(updated) }
    }
}

extension Outcome {
    fileprivate var verdict: String {
        switch rating {
        case "yes": "Met"
        case "partly": "Partly met"
        case "no": "Not met"
        default: "Unrated"
        }
    }
}
