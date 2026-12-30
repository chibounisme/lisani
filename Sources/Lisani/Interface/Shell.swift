import SwiftUI

struct Shell: View {
    @Bindable var model: Workspace
    @State private var visibility = NavigationSplitViewVisibility.all

    var body: some View {
        ZStack {
            Backdrop()
            switch model.phase {
            case .browsing:
                browser
            case .calling:
                CallView(session: model.live, title: model.title, camera: model.camera, end: model.finish)
            case .unsaved:
                VStack(spacing: 16) {
                    Text("Couldn’t save this call").font(.title2.bold())
                    Text(model.message ?? "").foregroundStyle(.secondary)
                    Button("Try saving again", action: model.retrySave).buttonStyle(.glassProminent)
                    InlineRemoval(label: "Discard recording", warning: "This recording has no saved copy.") {
                        model.pending = nil
                        model.message = nil
                        model.phase = .browsing
                    }
                }.padding(32)
            case .opening, .connecting, .saving, .reviewing:
                VStack(spacing: 20) {
                    ProgressView().controlSize(.small)
                    Text(progress).font(.title3.weight(.medium))
                    if model.phase == .connecting || model.phase == .reviewing {
                        Button("Cancel") { model.operation?.cancel() }.buttonStyle(.glass)
                    }
                }
            }
        }
        .font(.system(size: 14))
    }

    private var progress: String {
        switch model.phase {
        case .connecting: "Connecting…"
        case .opening: "Opening recording…"
        case .reviewing: "Reviewing your call…"
        default: "Saving your call…"
        }
    }

    private var browser: some View {
        NavigationSplitView(columnVisibility: $visibility) {
            List(
                selection: Binding<Page?>(
                    get: { model.record == nil ? model.page : nil },
                    set: { if let page = $0 { model.navigate(page) } }
                )
            ) {
                ForEach(Page.allCases.prefix(4)) { page in
                    Label(page.rawValue, systemImage: page.symbol).tag(page).padding(.vertical, 4)
                }
                Section {
                    ForEach(Page.allCases.suffix(2)) { page in
                        Label(page.rawValue, systemImage: page.symbol).tag(page).padding(.vertical, 4)
                    }
                }
            }
            .listStyle(.sidebar)
            .safeAreaInset(edge: .top) {
                HStack(spacing: 8) {
                    Image(nsImage: NSApplication.shared.applicationIconImage)
                        .resizable().frame(width: 32, height: 32).accessibilityHidden(true)
                    Text("Lisani").font(.title2.bold())
                    Spacer()
                }
                .padding(.horizontal, 14).padding(.vertical, 6)
            }
            .navigationSplitViewColumnWidth(min: 165, ideal: 192, max: 250)
            .disabled(model.editing)
        } detail: {
            VStack(spacing: 0) {
                if let message = model.message {
                    HStack {
                        Text(message).textSelection(.enabled)
                        Spacer()
                        Button("Dismiss", systemImage: "xmark") { model.message = nil }
                            .labelStyle(.iconOnly)
                    }
                    .padding()
                }
                if let record = model.record {
                    ReviewView(model: model, record: record).id(record.call.id)
                } else {
                    destination
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .toolbarBackgroundVisibility(.hidden, for: .windowToolbar)
        }
        .navigationSplitViewStyle(.balanced)
    }

    @ViewBuilder
    private var destination: some View {
        switch model.page {
        case .practice: PracticeView(model: model)
        case .breathing: BreathingView()
        case .history: HistoryView(model: model)
        case .usage: UsageView(model: model)
        case .settings: SettingsView(model: model)
        case .help: HelpView()
        }
    }
}
