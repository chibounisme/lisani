import SwiftUI

struct HistoryView: View {
    let model: Workspace
    @State private var search = ""
    @State private var pending: String?

    var body: some View {
        ScrollPage(title: "History") {
            if model.calls.isEmpty {
                Text("No saved calls yet.").foregroundStyle(.secondary)
                Button("Start a practice") { model.navigate(.practice) }
                    .buttonStyle(.glassProminent)
            } else {
                let matches = model.calls.filter { $0.matches(search) }
                if matches.isEmpty {
                    Text("No calls match your search.").foregroundStyle(.secondary)
                } else {
                    LazyVStack(spacing: 0) {
                        ForEach(matches) { call in
                            row(call)
                            Divider()
                        }
                    }
                }
                if search.isEmpty && pending == nil {
                    InlineRemoval(
                        label: "Clear history",
                        warning:
                            "Delete every saved call, recording, note and review on this Mac? Usage stays saved."
                    ) {
                        await model.remove(.history)
                    }
                }
            }
        }
        .searchable(text: $search, placement: .toolbar, prompt: "Search calls, transcripts and notes")
        .onChange(of: search) { pending = nil }
        .disabled(model.editing)
    }

    private func row(_ call: PracticeCall) -> some View {
        HStack(spacing: 16) {
            if pending == call.id {
                Text("Delete “\(call.title)” and its recordings, reviews and any linked calls?")
                    .fixedSize(horizontal: false, vertical: true)
                Spacer()
                Button("Cancel") { pending = nil }
                Button("Delete", role: .destructive) {
                    Task {
                        await model.remove(.call(call.id))
                        pending = nil
                    }
                }
            } else {
                Button {
                    model.open(call)
                } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(call.title).font(.headline).lineLimit(2)
                            HStack {
                                Text(call.created, format: .dateTime.month().day().year().hour().minute())
                                if call.partial { Text("Interrupted") }
                            }
                            .font(.subheadline).foregroundStyle(.secondary)
                        }
                        Spacer()
                        if call.durationMs > 0 {
                            Text(call.durationMs.clockTime).monospacedDigit().foregroundStyle(.secondary)
                        }
                        Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                            .accessibilityHidden(true)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                Button("Delete \(call.title)", systemImage: "trash", role: .destructive) {
                    pending = call.id
                }
                .labelStyle(.iconOnly)
                .buttonStyle(.borderless)
                .foregroundStyle(.secondary)
                .help("Delete call")
            }
        }
        .padding(.vertical, 14)
        .frame(minHeight: 68)
    }
}
