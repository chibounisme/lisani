import CoreGraphics
import Foundation
import ImageIO
import Testing

@testable import Lisani

struct ArchiveFixture {
    let directory = URL.temporaryDirectory.appending(path: UUID().uuidString, directoryHint: .isDirectory)
    var file: URL { directory.appending(path: "history.sqlite3") }
    var archive: CallArchive { CallArchive(url: directory) }

    func remove() {
        try? FileManager.default.removeItem(at: directory)
    }

    func jpeg() throws -> Data {
        let buffer = NSMutableData()
        let context = try #require(
            CGContext(
                data: nil, width: 2, height: 2, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
            ))
        let output = try #require(CGImageDestinationCreateWithData(buffer, "public.jpeg" as CFString, 1, nil))
        let image = try #require(context.makeImage())
        CGImageDestinationAddImage(output, image, nil)
        try #require(CGImageDestinationFinalize(output))
        return buffer as Data
    }
}

struct CallArchiveTests {
    @Test func savedCallsAreEditableWithoutResubmittingMediaOrRebilling() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let archive = fixture.archive
        var call = PracticeCall(
            title: "Café", situation: "One coffee", durationMs: 500,
            turns: [SpeechTurn(speaker: .you, startMs: 5, endMs: 488, text: "Hello")],
            review: CallReview(model: "Local"), bookmarks: [25]
        )
        let media = CallMedia(
            you: Data(repeating: 1, count: 16000), partner: Data(repeating: 2, count: 16000),
            frames: [TimedFrame(atMs: 250, jpeg: try fixture.jpeg())]
        )
        let charge = UsageItem(callID: call.id, model: "Voice", kind: "Call", costUSD: 0.013)
        try await archive.save(call, media: media, usage: [charge])
        call.notes = "Can I try that again?"
        try await archive.save(call, usage: [charge])
        let reopened = CallArchive(url: fixture.file)
        #expect(try await reopened.calls() == [call])
        #expect(try await reopened.media(for: call.id) == media)
        #expect(try await reopened.usage() == [charge])
        let files = FileManager.default
        #expect(
            try files.attributesOfItem(atPath: fixture.directory.path)[.posixPermissions] as? Int == 0o700)
        #expect(try files.attributesOfItem(atPath: fixture.file.path)[.posixPermissions] as? Int == 0o600)
        try await reopened.delete(call.id)
        #expect(try await archive.calls().isEmpty)
        await #expect(throws: ArchiveError.missing) { try await archive.save(call) }
        await #expect(throws: ArchiveError.missing) { try await archive.media(for: call.id) }
        #expect(try await archive.usage() == [charge])
        try await archive.clearUsage()
        #expect(try await reopened.usage().isEmpty)
    }

    @Test func failedUpdatesRollBackMetadataAudioAndCharges() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let archive = fixture.archive
        let initial = PracticeCall(title: "Test", situation: "")
        let media = CallMedia(you: Data([1, 2]))
        try await archive.save(initial, media: media)
        var edit = initial
        edit.title = "Revised"
        let charge = UsageItem(callID: edit.id, model: "Voice", kind: "Call")
        let invalid = UsageItem(callID: "another-call", model: "Voice", kind: "Review")
        await #expect(throws: ArchiveError.invalidRecord) {
            try await archive.save(edit, media: CallMedia(), usage: [charge, invalid])
        }
        await #expect(throws: ArchiveError.invalidRecord) {
            try await archive.save(edit, media: CallMedia(you: Data([1])))
        }
        await #expect(throws: ArchiveError.invalidRecord) {
            try await archive.save(edit, media: CallMedia(frames: [TimedFrame(atMs: 0, jpeg: Data([1, 2]))]))
        }
        #expect(try await archive.calls() == [initial])
        #expect(try await archive.media(for: initial.id) == media)
        #expect(try await archive.usage().isEmpty)
    }

    @Test func clearingHistoryKeepsUsageAndRejectsDelayedSaves() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let archive = fixture.archive
        let earlier = PracticeCall(created: Date(timeIntervalSince1970: 2), title: "Yesterday", situation: "")
        let latest = PracticeCall(title: "Today", situation: "")
        let charge = UsageItem(callID: earlier.id, model: "Voice", kind: "Call")
        try await archive.save(latest, media: CallMedia(partner: Data([1, 2])))
        try await archive.save(earlier, usage: [charge])
        #expect(try await archive.calls() == [latest, earlier])
        try await archive.clearCalls()
        #expect(try await archive.calls().isEmpty)
        #expect(try await archive.usage() == [charge])
        await #expect(throws: ArchiveError.missing) { try await archive.save(earlier) }
        let db = try ArchiveDatabase(url: fixture.file)
        #expect(try db.query("SELECT count(*) FROM native_media") { $0.int(0) } == [0])
    }

    @Test func unknownHistoryVersionStaysUntouched() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let db = try ArchiveDatabase(url: fixture.file)
        try db.execute("PRAGMA user_version=99")
        await #expect(throws: ArchiveError.newerVersion) { try await fixture.archive.calls() }
        #expect(try !db.hasTable("native_calls"))
    }

    @Test func placeholderEditsCannotReplaceUnreadableRecordings() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let archive = fixture.archive
        let call = PracticeCall(title: "Saved call", situation: "", durationMs: 1)
        let media = CallMedia(you: Data(repeating: 3, count: 32))
        try await archive.save(call, media: media)
        let db = try ArchiveDatabase(url: fixture.file)
        let original = Data(#"{"notes":"Still here","format":99}"#.utf8)
        try db.write("UPDATE native_calls SET record=?", [.bytes(original)])
        var placeholder = try #require(try await archive.calls().first)
        #expect(placeholder.partial)
        placeholder.notes = "New note"
        await #expect(throws: ArchiveError.damaged) { try await archive.save(placeholder) }
        #expect(try db.query("SELECT record FROM native_calls") { $0.data(0) } == [original])
        #expect(try await archive.media(for: call.id) == media)
    }

    @Test func openingHistoryNeverGrantsWritePermission() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let files = FileManager.default
        let db = try ArchiveDatabase(url: fixture.file)
        try db.execute("PRAGMA user_version=4")
        try files.setAttributes([.posixPermissions: 0o400], ofItemAtPath: fixture.file.path)
        await #expect(throws: ArchiveError.unavailable) { try await fixture.archive.calls() }
        #expect(try files.attributesOfItem(atPath: fixture.file.path)[.posixPermissions] as? Int == 0o400)
        #expect(try !db.hasTable("native_calls"))
    }

    @Test func linkedHistoryFolderCannotRedirectDatabaseCreation() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let files = FileManager.default
        let target = fixture.directory.appending(path: "other", directoryHint: .isDirectory)
        let link = fixture.directory.appending(path: "Practice", directoryHint: .isDirectory)
        try files.createDirectory(at: target, withIntermediateDirectories: true)
        try files.createSymbolicLink(at: link, withDestinationURL: target)
        await #expect(throws: ArchiveError.unavailable) { try await CallArchive(url: link).calls() }
        let explicit = link.appending(path: "history.sqlite3")
        await #expect(throws: ArchiveError.unavailable) { try await CallArchive(url: explicit).calls() }
        let app = fixture.directory.appending(path: "app.lisani.desktop", directoryHint: .isDirectory)
        try files.createSymbolicLink(at: app, withDestinationURL: target)
        let practice = app.appending(path: "Practice", directoryHint: .isDirectory)
        await #expect(throws: ArchiveError.unavailable) { try await CallArchive(url: practice).calls() }
        #expect(try files.contentsOfDirectory(atPath: target.path).isEmpty)
    }

    @Test func explicitFilesLeaveExistingParentPermissionsAlone() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let files = FileManager.default
        try files.createDirectory(at: fixture.directory, withIntermediateDirectories: true)
        try files.setAttributes([.posixPermissions: 0o755], ofItemAtPath: fixture.directory.path)
        #expect(try await CallArchive(url: fixture.file).calls().isEmpty)
        #expect(
            try files.attributesOfItem(atPath: fixture.directory.path)[.posixPermissions] as? Int == 0o755)
        #expect(try files.attributesOfItem(atPath: fixture.file.path)[.posixPermissions] as? Int == 0o600)
        #expect(try await fixture.archive.calls().isEmpty)
        #expect(
            try files.attributesOfItem(atPath: fixture.directory.path)[.posixPermissions] as? Int == 0o700)
    }

    @MainActor
    @Test func recoveredCameraFramesRemainReachableWithoutAudio() async throws {
        let player = ReviewPlayer()
        let frame = TimedFrame(atMs: 1500, jpeg: try ArchiveFixture().jpeg())
        await player.load(media: CallMedia(frames: [frame]), durationMs: 2200)
        player.seek(to: frame.atMs)
        #expect(player.position == frame.atMs)
        #expect(!player.available)
        #expect(!player.playing)
        #expect(player.error == nil)
    }

    @Test func symlinksAreRejected() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let files = FileManager.default
        try files.createDirectory(at: fixture.directory, withIntermediateDirectories: true)
        let target = fixture.directory.appending(path: "other")
        let data = Data("untouched".utf8)
        try data.write(to: target)
        try files.createSymbolicLink(at: fixture.file, withDestinationURL: target)
        await #expect(throws: ArchiveError.unavailable) { try await fixture.archive.calls() }
        #expect(try Data(contentsOf: target) == data)
    }
}
