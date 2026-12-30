import SwiftUI

@MainActor
final class ApplicationDelegate: NSObject, NSApplicationDelegate {
    weak var workspace: Workspace?

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let workspace, workspace.locked else { return .terminateNow }
        workspace.message = "Finish the current activity before quitting."
        sender.activate()
        return .terminateCancel
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

public struct LisaniApp: App {
    @NSApplicationDelegateAdaptor(ApplicationDelegate.self) private var delegate
    @State private var workspace = Workspace()

    public init() {}

    public var body: some Scene {
        Window("Lisani", id: "lisani") {
            Shell(model: workspace)
                .frame(minWidth: 760, minHeight: 580)
                .windowDismissBehavior(workspace.locked ? .disabled : .automatic)
                .preferredColorScheme(colorScheme)
                .tint(Color.brand)
                .task {
                    delegate.workspace = workspace
                    await workspace.load()
                }
        }
        .defaultSize(width: 1136, height: 782)
        .windowResizability(.contentMinSize)
        .windowStyle(.hiddenTitleBar)
        .commands {
            CommandGroup(replacing: .newItem) {}
            CommandGroup(replacing: .appSettings) {
                Button("Settings…") { workspace.navigate(.settings) }
                    .keyboardShortcut(",")
                    .disabled(workspace.locked)
            }
            CommandGroup(replacing: .help) {
                Button("Lisani Help") { workspace.navigate(.help) }
                    .keyboardShortcut("?", modifiers: .command)
                    .disabled(workspace.locked)
            }
            CommandMenu("Practice") {
                ForEach(Array(Page.allCases.prefix(4).enumerated()), id: \.element) { index, page in
                    Button(page.rawValue) { workspace.navigate(page) }
                        .keyboardShortcut(KeyEquivalent(Character(String(index + 1))))
                        .disabled(workspace.locked)
                }
            }
        }
    }

    private var colorScheme: ColorScheme? {
        switch workspace.preferences.appearance {
        case .dark: .dark
        case .light: .light
        case .system: nil
        }
    }
}
