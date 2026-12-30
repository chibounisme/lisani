import SwiftUI

private struct LineOffsets: PreferenceKey {
    static let defaultValue: [String: Double] = [:]

    static func reduce(value: inout [String: Double], nextValue: () -> [String: Double]) {
        value.merge(nextValue()) { _, next in next }
    }
}

struct TranscriptView: View {
    let call: PracticeCall
    let model: Workspace
    let player: ReviewPlayer
    let timeline: Timeline
    @State private var offsets: [String: Double] = [:]
    @State private var scrolling = false
    @State private var editing: String?
    @State private var correction = ""
    @State private var error: String?

    init(call: PracticeCall, model: Workspace, player: ReviewPlayer) {
        self.call = call
        self.model = model
        self.player = player
        timeline = Timeline(call)
    }

    private var current: String? {
        guard let index = timeline.index(at: player.position) else { return nil }
        return timeline.turns[index].id
    }

    var body: some View {
        ScrollViewReader { scroll in
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    ForEach(timeline.turns) { turn in
                        line(turn)
                            .background {
                                GeometryReader { proxy in
                                    Color.clear.preference(
                                        key: LineOffsets.self,
                                        value: [
                                            turn.id: proxy.frame(in: .named("lines")).minY
                                        ])
                                }
                            }
                            .id(turn.id)
                    }
                    if timeline.turns.isEmpty { Text("No transcript was saved.").foregroundStyle(.secondary) }
                }
                .coordinateSpace(name: "lines")
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.bottom, 60)
            }
            .onPreferenceChange(LineOffsets.self) { offsets = $0 }
            .onScrollPhaseChange { _, phase in
                scrolling = phase == .interacting || phase == .decelerating
            }
            .onScrollGeometryChange(for: Double.self) { geometry in
                geometry.contentOffset.y + geometry.contentInsets.top
            } action: { _, y in
                if scrolling, editing == nil, let ms = timeline.time(at: max(0, y), rows: offsets) {
                    player.seek(to: ms)
                }
            }
            .onChange(of: current, initial: true) {
                guard !scrolling, editing == nil, let current else { return }
                scroll.scrollTo(current, anchor: .init(x: 0.5, y: 0.26))
            }
        }
    }

    @ViewBuilder
    private func line(_ turn: SpeechTurn) -> some View {
        let mine = turn.speaker == .you
        let selected = current == turn.id && (player.playing || player.position > 0)
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Button(turn.startMs.clockTime) { player.seek(to: turn.startMs) }
                .buttonStyle(.plain)
                .disabled(!player.available)
                .monospacedDigit()
                .foregroundStyle(selected ? Color.brand : .secondary)
                .help("Go to this time")
            if editing == turn.id {
                VStack(alignment: .leading, spacing: 8) {
                    TextField("Caption", text: $correction, axis: .vertical).lineLimit(2...6)
                    Text("Editing the transcript clears the existing review.").font(.callout)
                    if let error { Text(error).foregroundStyle(.red) }
                    HStack {
                        Button("Cancel") { editing = nil }
                        Button("Save") { save(turn) }
                            .disabled(correction.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            } else {
                let label = mine ? "You" : "Partner"
                let phrase = turn.text.isEmpty ? "No caption" : turn.text
                Text(
                    "\(Text(label).fontWeight(.semibold).foregroundStyle(mine ? Color.brand : .secondary))   \(phrase)"
                )
                .lineSpacing(4)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .contextMenu {
                    Button("Edit caption") {
                        player.pause()
                        error = nil
                        correction = turn.text
                        editing = turn.id
                    }
                }
            }
        }
        .padding(.vertical, 5)
        .background(selected ? Color.brand.opacity(0.11) : .clear, in: RoundedRectangle(cornerRadius: 8))
    }

    private func save(_ turn: SpeechTurn) {
        var updated = call
        do {
            try updated.correct(turnID: turn.id, text: correction)
            Task {
                if await model.edit(updated) { editing = nil }
            }
        } catch { self.error = error.localizedDescription }
    }
}
