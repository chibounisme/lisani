import SwiftUI

struct ReviewOptions: View {
    let model: Workspace
    let record: CallRecord
    let player: ReviewPlayer
    @State private var reviewer: Reviewer
    @State private var includeVideo: Bool
    @State private var notes: String

    init(model: Workspace, record: CallRecord, player: ReviewPlayer) {
        self.model = model
        self.record = record
        self.player = player
        _reviewer = State(initialValue: model.preferences.reviewer)
        _includeVideo = State(initialValue: model.preferences.includeVideo)
        _notes = State(initialValue: record.call.notes)
    }

    var body: some View {
        DisclosureGroup("Private notes") {
            TextField("Notes stay on this Mac", text: $notes, axis: .vertical)
                .lineLimit(3...8).textFieldStyle(.roundedBorder)
            if notes != record.call.notes {
                Button("Save notes") {
                    guard !notes.containsSecret else {
                        model.message = InputError.credential.localizedDescription
                        return
                    }
                    var call = record.call
                    call.notes = notes
                    Task { _ = await model.edit(call) }
                }
            }
        }
        DisclosureGroup("Review options") {
            VStack(alignment: .leading, spacing: 12) {
                Picker("Model", selection: $reviewer) {
                    ForEach(Reviewer.allCases, id: \.self) { choice in Text(choice.label) }
                }
                if reviewer == .astra, !record.media.frames.isEmpty {
                    Toggle("Include camera frames", isOn: $includeVideo)
                }
                Text(sharing).font(.callout).foregroundStyle(.secondary)
                if model.connected {
                    Button("Review again") {
                        player.pause()
                        model.reviewAgain(model: reviewer, includeVideo: includeVideo)
                    }.buttonStyle(.glass)
                } else {
                    Button("Connect OpenAI") { model.navigate(.settings) }.buttonStyle(.glass)
                }
            }.padding(.top, 10)
        }
        if !record.media.frames.isEmpty {
            DisclosureGroup("Camera recording") {
                FramePreview(frames: record.media.frames, player: player)
            }
        }
    }

    private var sharing: String {
        if reviewer == .luna { return "Sends the scenario, transcript and timing to OpenAI." }
        if includeVideo && !record.media.frames.isEmpty {
            return "Sends the scenario, transcript, timing, microphone audio and selected images to OpenAI."
        }
        return "Sends the scenario, transcript, timing and microphone audio to OpenAI."
    }
}

private struct FramePreview: View {
    let frames: [TimedFrame]
    let player: ReviewPlayer

    private var current: TimedFrame? {
        if let frame = frames.last(where: { $0.atMs <= player.position }), player.position - frame.atMs < 600
        {
            return frame
        }
        return nil
    }

    var body: some View {
        VStack {
            if let current, let frame = NSImage(data: current.jpeg) {
                Image(nsImage: frame).resizable().scaledToFit()
                    .accessibilityLabel("Camera at \(current.atMs.clockTime)")
            } else if let first = frames.first {
                Button("Go to camera at \(first.atMs.clockTime)") { player.seek(to: first.atMs) }
            }
        }
        .frame(height: 180)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }
}
