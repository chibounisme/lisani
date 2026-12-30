import Foundation
import Testing

@testable import Lisani

struct PracticeTests {
    @Test func customSituationTrimsOnlyOuterWhitespace() throws {
        let scene = try Scenario.custom(listener: "  Neighbour\n", goal: "  Suggest a time to meet. ")
        #expect(scene.title == "Neighbour")
        #expect(scene.situation.contains("Suggest a time to meet."))
        #expect(throws: InputError.listener) { try Scenario.custom(listener: "   ", goal: "Say hello") }
        #expect(throws: InputError.topic) {
            try Scenario.custom(listener: "Neighbour", goal: String(repeating: "a", count: 601))
        }
    }

    @Test func credentialsAreRejectedOutsideTheKeyField() throws {
        let example = "sk-" + String(repeating: "b", count: 24)
        #expect(try Credentials.validated(" \(example) \n") == example)
        #expect(throws: InputError.credential) { try Scenario.custom(listener: "Barista", goal: example) }
        #expect(throws: InputError.credential) {
            try Scenario.custom(listener: "My friend \(example)", goal: "Say hello")
        }
        for invalid in ["", "sk-short", "sk-admin-" + example, "sk-or-" + example, example + " punctuation"] {
            #expect(throws: InputError.key) { try Credentials.validated(invalid) }
        }
    }

    @Test @MainActor func preferencesPersistAndUnknownVoicesFallBackToEnglish() throws {
        let suite = UUID().uuidString
        let defaults = try #require(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set("retired-voice", forKey: "voice")
        let value = Preferences(defaults: defaults)
        #expect(value.voice == "marin")
        #expect(value.liveTips)
        value.liveTips = false
        value.includeVideo = false
        value.voice = "cedar"
        value.reviewer = .luna
        value.microphone = "external"
        let loaded = Preferences(defaults: defaults)
        #expect(!loaded.liveTips && !loaded.includeVideo)
        #expect(loaded.voice == "cedar")
        #expect(loaded.microphone == "external")
        #expect(loaded.reviewer == .luna)
        #expect(Set(Voice.english.map(\.id)).count == Voice.english.count)
    }
}
