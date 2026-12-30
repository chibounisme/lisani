import Foundation
import Observation

enum Page: String, CaseIterable, Identifiable {
    case practice = "Practice"
    case breathing = "Breathing"
    case history = "History"
    case usage = "Usage"
    case settings = "Settings"
    case help = "Help"

    var id: Self { self }
    var symbol: String {
        switch self {
        case .practice: "waveform"
        case .breathing: "wind"
        case .history: "clock.arrow.circlepath"
        case .usage: "chart.pie"
        case .settings: "gearshape"
        case .help: "questionmark.circle"
        }
    }
}

enum Phase: Equatable {
    case browsing, opening, connecting, calling, saving, reviewing, unsaved
}

struct CallRecord: Sendable {
    var call: PracticeCall
    var media: CallMedia
    var usage: [UsageItem] = []
}

@MainActor
@Observable
final class Workspace {
    let preferences: Preferences
    let credentials = Credentials()
    let archive: CallArchive
    var page = Page.practice
    var message: String?
    var connected = false
    var calls: [PracticeCall] = []
    var usage: [UsageItem] = []
    var phase = Phase.browsing
    var record: CallRecord?
    var live = LiveSession()
    var camera = CallCamera()
    var title = ""
    var busy: Bool { phase != .browsing }
    var locked: Bool { busy || editing }
    var editing = false
    var pending: CallRecord?
    var operation: Task<Void, Never>?

    init(archive: CallArchive = CallArchive(), preferences: Preferences = Preferences()) {
        self.archive = archive
        self.preferences = preferences
    }

    func load() async {
        do {
            connected = try await credentials.exists()
        } catch {
            message = error.localizedDescription
        }
        await refresh()
    }

    func refresh() async {
        do {
            calls = try await archive.calls()
            usage = try await archive.usage()
        } catch {
            message = "Couldn’t load the saved data. \(error.localizedDescription)"
        }
    }

    func navigate(_ destination: Page) {
        guard !locked else { return }
        record = nil
        page = destination
        message = nil
    }

    func open(_ call: PracticeCall) {
        guard !locked else { return }
        phase = .opening
        message = nil
        Task {
            defer { phase = .browsing }
            do {
                record = CallRecord(call: call, media: try await archive.media(for: call.id))
            } catch {
                message = "The recording is unavailable. \(error.localizedDescription)"
                record = CallRecord(call: call, media: CallMedia())
            }
        }
    }

    func edit(_ call: PracticeCall) async -> Bool {
        guard record?.call.id == call.id, !locked else { return false }
        editing = true
        defer { editing = false }
        do {
            try await archive.save(call)
            record?.call = call
            if let index = calls.firstIndex(where: { $0.id == call.id }) { calls[index] = call }
            return true
        } catch {
            message = "Couldn’t save these changes. \(error.localizedDescription)"
            return false
        }
    }

    enum Removal {
        case call(String)
        case history, usage
    }

    func remove(_ target: Removal) async {
        guard !locked else { return }
        editing = true
        defer { editing = false }
        do {
            switch target {
            case .usage:
                try await archive.clearUsage()
            case .call(let id):
                try await archive.delete(id)
            case .history:
                try await archive.clearCalls()
            }
            await refresh()
        } catch {
            message = error.localizedDescription
        }
    }
}

extension Int {
    var clockTime: String {
        let seconds = Swift.max(0, self) / 1000
        return String(format: "%d:%02d", seconds / 60, seconds % 60)
    }
}
