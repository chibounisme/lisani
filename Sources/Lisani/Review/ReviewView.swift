import SwiftUI

struct ReviewView: View {
    let model: Workspace
    let record: CallRecord
    @State private var player = ReviewPlayer()
    @State private var transcript = false

    private var call: PracticeCall { record.call }

    var body: some View {
        VStack(spacing: 18) {
            HStack(spacing: 12) {
                if model.page != .practice {
                    Button("Back to \(model.page.rawValue)", systemImage: "chevron.left") {
                        model.navigate(model.page)
                    }.buttonStyle(.glass)
                }
                Text(call.title).font(.title2.bold()).lineLimit(2)
                Text(call.durationMs.clockTime).monospacedDigit().foregroundStyle(.secondary)
                Spacer()
                if model.page == .practice {
                    Button("Done") { model.navigate(.practice) }.buttonStyle(.glass)
                }
            }
            GeometryReader { proxy in
                if proxy.size.width >= 790 {
                    HStack(alignment: .top, spacing: 22) {
                        feedback.frame(width: proxy.size.width * 0.54)
                        Divider()
                        VStack(alignment: .leading, spacing: 16) {
                            Text("Transcript").font(.headline)
                            lines
                        }
                    }
                } else {
                    VStack(spacing: 18) {
                        Picker("Section", selection: $transcript) {
                            Text("Review").tag(false)
                            Text("Transcript").tag(true)
                        }.pickerStyle(.segmented).labelsHidden().frame(maxWidth: 320)
                        if transcript { lines } else { feedback }
                    }
                }
            }
            if let error = player.error { Text(error).foregroundStyle(.secondary) }
            if player.available { playback }
        }
        .padding(.horizontal, 26).padding(.vertical, 18)
        .task(id: call.id) { await player.load(media: record.media, durationMs: call.durationMs) }
        .onDisappear { player.stop() }
    }

    private var lines: some View {
        TranscriptView(call: call, model: model, player: player)
    }

    private var feedback: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                if let review = call.review {
                    FeedbackView(call: call, review: review, model: model, player: player)
                } else {
                    Text("No review yet. You can still listen and read the transcript.")
                        .foregroundStyle(.secondary)
                }
                if !call.bookmarks.isEmpty {
                    Text("Bookmarks").font(.headline)
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 88))], alignment: .leading) {
                        ForEach(call.bookmarks, id: \.self) { ms in
                            Button(ms.clockTime, systemImage: "bookmark") { player.seek(to: ms) }
                                .buttonStyle(.link)
                        }
                    }
                }
                ReviewOptions(model: model, record: record, player: player)
            }
            .padding(.trailing, 10).padding(.bottom, 20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var playback: some View {
        HStack(spacing: 14) {
            Button(
                player.playing ? "Pause" : "Play", systemImage: player.playing ? "pause.fill" : "play.fill"
            ) {
                player.toggle()
            }
            .buttonStyle(.glassProminent).buttonBorderShape(.circle).labelStyle(.iconOnly)
            .keyboardShortcut(.space, modifiers: [])
            Text(player.position.clockTime)
            Slider(
                value: Binding(
                    get: { Double(player.position) },
                    set: { player.seek(to: Int($0)) }
                ), in: 0...Double(max(1, call.durationMs))
            )
            .accessibilityLabel("Playback position").accessibilityValue(player.position.clockTime)
            Text(call.durationMs.clockTime)
            let saved = call.bookmarks.contains { abs($0 - player.position) < 500 }
            Button(
                saved ? "Remove bookmark" : "Add bookmark", systemImage: saved ? "bookmark.fill" : "bookmark"
            ) {
                var updated = call
                updated.toggleBookmark(at: player.position)
                Task { _ = await model.edit(updated) }
            }
            .buttonStyle(.plain).labelStyle(.iconOnly)
        }
        .monospacedDigit().padding(.leading, 6).padding(.trailing, 18).padding(.vertical, 6)
        .glassEffect()
    }
}
