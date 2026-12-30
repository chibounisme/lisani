import Foundation
import Testing

@testable import Lisani

struct ReviewTests {
    private func fixture() -> PracticeCall {
        PracticeCall(
            title: "Cafe", situation: "Order a drink", durationMs: 12_000,
            turns: [
                SpeechTurn(id: "last", speaker: .partner, startMs: 9500, endMs: 11000, text: "How big?"),
                SpeechTurn(id: "first", speaker: .partner, startMs: 500, endMs: 2000, text: "Hello"),
                SpeechTurn(id: "middle", speaker: .you, startMs: 4500, endMs: 9000, text: "A tea"),
            ], review: CallReview(model: "On device")
        )
    }

    @Test func timelineUsesMeasuredRowOffsetsAndOrderedTurns() {
        let timeline = Timeline(fixture())
        let rows: [String: Double] = ["first": 0, "middle": 50, "last": 250]
        #expect(timeline.index(at: 0) == nil)
        #expect(timeline.index(at: 4500) == 1)
        #expect(timeline.index(at: 12_000) == 2)
        #expect(timeline.time(at: 10, rows: [:]) == nil)
        #expect(timeline.time(at: -10, rows: rows) == 500)
        #expect(timeline.time(at: 25, rows: rows) == 2500)
        #expect(timeline.time(at: 150, rows: rows) == 7000)
        #expect(timeline.time(at: 400, rows: rows) == 9500)
    }

    @Test func captionChangeInvalidatesTheReviewAndPreservesTheOriginal() throws {
        var call = fixture()
        try call.correct(turnID: "middle", text: " A tea ")
        #expect(call.review != nil)
        try call.correct(turnID: "middle", text: "A coffee")
        #expect(call.review == nil)
        try call.correct(turnID: "middle", text: "A flat white")
        let line = try #require(call.turns.last)
        #expect(line.original == "A tea")
        #expect(line.speaker == .you && line.startMs == 4500)
        #expect(throws: InputError.credential) {
            try call.correct(turnID: "middle", text: "sk-" + String(repeating: "c", count: 20))
        }
        #expect(call.turns.last == line)
    }

    @Test func bookmarkTogglesNearThePlayhead() {
        var call = fixture()
        call.toggleBookmark(at: 7500)
        call.toggleBookmark(at: 100)
        #expect(call.bookmarks == [100, 7500])
        call.toggleBookmark(at: 7390)
        #expect(call.bookmarks == [100])
    }

    @MainActor @Test func endedCallIsSavedBeforeLocalReviewAndReopensWithMedia() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let model = Workspace(archive: fixture.archive)
        let call = self.fixture()
        let media = CallMedia(you: Data(repeating: 0, count: 12_000 * 32))
        var entry = CallRecord(call: call, media: media)
        entry.call.review = nil
        await model.saveRecording(entry)
        #expect(model.phase == .browsing)
        #expect(model.record?.call.review?.model == "On device")
        #expect(model.page == .practice)
        #expect(try await fixture.archive.media(for: call.id) == media)
        var updated = try #require(model.record?.call)
        updated.notes = "My notes"
        #expect(await model.edit(updated))
        model.navigate(.history)
        #expect(model.record == nil)
        #expect(try await fixture.archive.calls().first?.notes == "My notes")
    }

    @MainActor @Test func failedSaveRetainsTheOnlyCopyAndBlocksNavigation() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let model = Workspace(archive: fixture.archive)
        let call = self.fixture()
        let media = CallMedia(you: Data([1]))
        await model.saveRecording(CallRecord(call: call, media: media))
        #expect(model.phase == .unsaved)
        #expect(model.pending?.media == media)
        model.navigate(.history)
        #expect(model.page == .practice)
        #expect(try await fixture.archive.calls().isEmpty)
    }

    @MainActor @Test func unavailableReviewerPreservesEarlierPartialFeedback() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let model = Workspace(archive: fixture.archive)
        var call = self.fixture()
        call.review?.issue = "Incomplete"
        call.review?.metrics.words = 23
        await model.saveRecording(CallRecord(call: call, media: CallMedia()))
        #expect(model.record?.call.review == call.review)
        #expect(model.message?.contains("Kept the previous review") == true)
    }
}
