import Foundation
import Observation

enum Appearance: String, CaseIterable {
    case system = "System"
    case light = "Light"
    case dark = "Dark"
}

enum Reviewer: String, CaseIterable {
    case astra = "gpt-6.3-astra"
    case luna = "gpt-6-luna"

    var label: String {
        switch self {
        case .astra: "GPT-6.3 Astra"
        case .luna: "GPT-6 Luna"
        }
    }
}

struct Voice: Identifiable {
    let id: String
    let label: String

    static let english = [
        Voice(id: "marin", label: "Marin · Female"),
        Voice(id: "cedar", label: "Cedar · Male"),
        Voice(id: "gleam", label: "Gleam · Female · North American"),
        Voice(id: "meridian", label: "Meridian · Male · North American"),
        Voice(id: "halo", label: "Halo · Female · British"),
        Voice(id: "vesper", label: "Vesper · Male · British"),
        Voice(id: "pearl", label: "Pearl · Female · Australian"),
        Voice(id: "quartz", label: "Quartz · Female · Australian"),
        Voice(id: "ripple", label: "Ripple · Male · Australian"),
        Voice(id: "willow", label: "Willow · Female · Irish"),
        Voice(id: "stone", label: "Stone · Male · Irish"),
        Voice(id: "delta", label: "Delta · Female · Southern US"),
        Voice(id: "cinder", label: "Cinder · Male · Southern US"),
        Voice(id: "aabha", label: "Aabha · Female · Indian"),
        Voice(id: "beacon", label: "Beacon · Male · Filipino"),
    ]
}

@MainActor
@Observable
final class Preferences {
    private let defaults: UserDefaults
    var voice: String { didSet { defaults.set(voice, forKey: "voice") } }
    var reviewer: Reviewer { didSet { defaults.set(reviewer.rawValue, forKey: "reviewer") } }
    var appearance: Appearance { didSet { defaults.set(appearance.rawValue, forKey: "appearance") } }
    var microphone: String? { didSet { defaults.set(microphone, forKey: "microphone") } }
    var includeVideo: Bool { didSet { defaults.set(includeVideo, forKey: "includeVideo") } }
    var liveTips: Bool { didSet { defaults.set(liveTips, forKey: "liveTips") } }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        let selected = defaults.string(forKey: "voice")
        voice = Voice.english.first(where: { $0.id == selected })?.id ?? "marin"
        reviewer = Reviewer(rawValue: defaults.string(forKey: "reviewer") ?? "") ?? .astra
        appearance = Appearance(rawValue: defaults.string(forKey: "appearance") ?? "") ?? .system
        microphone = defaults.string(forKey: "microphone")
        includeVideo = defaults.object(forKey: "includeVideo") as? Bool ?? true
        liveTips = defaults.object(forKey: "liveTips") as? Bool ?? true
    }
}
