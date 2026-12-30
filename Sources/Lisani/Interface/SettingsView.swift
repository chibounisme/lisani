import SwiftUI

struct SettingsView: View {
    let model: Workspace
    @State private var devices: [Microphone] = []

    var body: some View {
        @Bindable var preferences = model.preferences
        Form {
            Section {
                Picker("Appearance", selection: $preferences.appearance) {
                    ForEach(Appearance.allCases, id: \.self) { style in Text(style.rawValue) }
                }.pickerStyle(.segmented)
                Picker("Microphone", selection: $preferences.microphone) {
                    Text("System default").tag(String?.none)
                    ForEach(devices) { device in Text(device.name).tag(Optional(device.id)) }
                    if let id = preferences.microphone, !devices.contains(where: { $0.id == id }) {
                        Text("Unavailable").tag(Optional(id))
                    }
                }
            }
            Section("OpenAI") {
                KeyEditor(model: model)
                VoicePicker(title: "Voice", voice: $preferences.voice)
                Picker("Review model", selection: $preferences.reviewer) {
                    ForEach(Reviewer.allCases, id: \.self) { model in Text(model.label) }
                }
                Toggle("Show live tips", isOn: $preferences.liveTips)
                if preferences.reviewer == .astra {
                    Toggle("Include camera frames in reviews", isOn: $preferences.includeVideo)
                }
            }
            Text(sharing).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            Link("Manage API keys", destination: URL(string: "https://platform.openai.com/api-keys")!)
        }
        .formStyle(.grouped).scrollContentBackground(.hidden)
        .navigationTitle("Settings")
        .task { devices = LiveSession.microphones() }
    }

    private var sharing: String {
        let review =
            model.preferences.reviewer == .luna
            ? "Luna reviews the transcript and timing."
            : model.preferences.includeVideo
                ? "Astra also receives your microphone audio and selected images if you turn on the camera."
                : "Astra also receives your microphone audio."
        return
            "Calls send your voice and scenario to OpenAI. Reviews include both transcripts. \(review) Recordings stay on this Mac until you delete them. OpenAI usage is billed to your account."
    }
}

private struct KeyEditor: View {
    let model: Workspace
    @State private var input = ""
    @State private var replacing = false
    @State private var waiting = false
    @State private var error: String?

    var body: some View {
        if !model.connected || replacing {
            SecureField("OpenAI API key", text: $input)
                .textContentType(.password)
                .disabled(waiting)
                .onSubmit(save)
            HStack {
                if let error { Text(error).foregroundStyle(.red) }
                Spacer()
                if replacing { Button("Cancel", action: cancel).disabled(waiting) }
                Button("Save key", action: save)
                    .buttonStyle(.glassProminent)
                    .disabled(waiting || input.isEmpty)
            }
        } else {
            HStack {
                Label("Key saved", systemImage: "checkmark")
                Spacer()
                Button("Replace key") { replacing = true }.buttonStyle(.link)
            }
            InlineRemoval(label: "Disconnect", warning: "Remove Lisani’s saved key from Keychain?") {
                do {
                    try await model.credentials.remove()
                    model.connected = false
                } catch { model.message = error.localizedDescription }
            }
        }
    }

    private func cancel() {
        input = ""
        error = nil
        replacing = false
    }

    private func save() {
        guard !waiting, !input.isEmpty else { return }
        waiting = true
        model.editing = true
        Task {
            defer {
                waiting = false
                model.editing = false
            }
            do {
                try await model.credentials.set(input)
                model.connected = true
                cancel()
            } catch { self.error = error.localizedDescription }
        }
    }
}

struct HelpView: View {
    var body: some View {
        ScrollPage(title: "Help") {
            Text(
                "Choose a situation, then press Start. The call uses GPT-Live 1.2. You can interrupt, take a pause or mute your microphone. Calls end after 30 minutes or 3 minutes on mute."
            )
            Text(
                "Turn on the camera only if you want a local preview and saved images. Your conversation partner can’t see the video. You can exclude images from reviews in Settings."
            )
            Text(
                "Use the playback bar to hear both sides. Choose a time on the left to hear an example. Open History to find your recordings and notes."
            )
            Text(
                "Measurements depend on your recording. A pause or repetition can be intentional. Review feedback is for practice and can be wrong."
            )
            Divider()
            Text("⌘1   Practice     ⌘2   Breathing     ⌘3   History     ⌘4   Usage     ⌘,   Settings")
            Link("Releases", destination: URL(string: "https://github.com/chibounisme/lisani/releases")!)
        }
    }
}
