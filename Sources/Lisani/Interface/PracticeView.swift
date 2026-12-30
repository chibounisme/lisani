import SwiftUI

struct PracticeView: View {
    let model: Workspace
    @State private var selected = Scenario.choices[0]
    @State private var custom = false
    @State private var listener = ""
    @State private var goal = ""
    @State private var voice: String?
    @State private var error: String?

    var body: some View {
        GeometryReader { proxy in
            ScrollView {
                VStack(spacing: 20) {
                    Text(custom ? "Your situation" : "What would you like to practise?")
                        .font(.title.bold()).accessibilityAddTraits(.isHeader)
                    if custom {
                        VStack(alignment: .leading, spacing: 10) {
                            Text("Who are you talking to?")
                            TextField("My landlord", text: $listener)
                            Text("What do you want to say?").padding(.top, 4)
                            TextField(
                                "I reported a leak and want to agree on a time for the repair.",
                                text: $goal, axis: .vertical
                            )
                            .lineLimit(3...6)
                        }
                        .textFieldStyle(.roundedBorder).controlSize(.large)
                    } else {
                        VStack(spacing: 1) {
                            ForEach(Scenario.choices) { choice in
                                scenario(choice)
                            }
                        }
                        .padding(6)
                        .background(.thinMaterial, in: RoundedRectangle(cornerRadius: 20))
                    }
                    VoicePicker(
                        title: "Voice for this call",
                        voice: Binding(
                            get: { voice ?? model.preferences.voice }, set: { voice = $0 }
                        ))
                    if let error { Text(error).foregroundStyle(.red) }
                    HStack(spacing: 14) {
                        Button(
                            custom ? "Choose from the list" : "Use my own situation",
                            systemImage: custom ? "list.bullet" : "square.and.pencil"
                        ) {
                            custom.toggle()
                            error = nil
                        }.buttonStyle(.glass)
                        Spacer()
                        if model.connected {
                            Button("Start", systemImage: "phone.fill", action: start)
                                .buttonStyle(.glassProminent)
                                .keyboardShortcut(.defaultAction)
                        } else {
                            Button("Connect OpenAI") { model.navigate(.settings) }
                                .buttonStyle(.glassProminent)
                        }
                    }.controlSize(.large)
                }
                .frame(maxWidth: 462)
                .padding(24)
                .frame(maxWidth: .infinity, minHeight: proxy.size.height)
            }
        }
    }

    private func scenario(_ choice: Scenario) -> some View {
        let active = choice == selected
        return Button {
            selected = choice
        } label: {
            HStack(spacing: 14) {
                Image(systemName: choice.icon).frame(width: 20)
                Text(choice.title)
                Spacer()
                if active { Image(systemName: "checkmark.circle.fill") }
            }
            .padding(.horizontal, 14)
            .frame(minHeight: 42)
            .fontWeight(active ? .semibold : .regular)
            .foregroundStyle(active ? Color.brand : Color.primary)
            .background(active ? Color.brand.opacity(0.12) : .clear, in: RoundedRectangle(cornerRadius: 14))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(active ? .isSelected : [])
    }

    private func start() {
        do {
            let choice = try custom ? Scenario.custom(listener: listener, goal: goal) : selected
            model.begin(
                PracticeCall(
                    title: choice.title, situation: choice.situation,
                    voice: voice ?? model.preferences.voice))
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct VoicePicker: View {
    let title: String
    @Binding var voice: String

    var body: some View {
        Picker(title, selection: $voice) {
            ForEach(Voice.english) { option in
                Text(option.label).tag(option.id)
            }
        }.controlSize(.large)
    }
}
