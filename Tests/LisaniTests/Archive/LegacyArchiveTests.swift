import Foundation
import Testing

@testable import Lisani

struct LegacyArchiveTests {
    private func priorArchive(_ fixture: ArchiveFixture) throws -> ArchiveDatabase {
        let db = try ArchiveDatabase(url: fixture.file)
        try db.execute(
            """
            PRAGMA user_version=4;
            CREATE TABLE archive_calls(id TEXT PRIMARY KEY, created_ms INTEGER, parent_id TEXT
                REFERENCES archive_calls(id) ON DELETE CASCADE, meta TEXT, summary TEXT);
            CREATE TABLE archive_deleted(id TEXT PRIMARY KEY);
            CREATE TRIGGER archive_forget AFTER DELETE ON archive_calls
                BEGIN INSERT INTO archive_deleted(id) VALUES(old.id); END;
            CREATE TABLE archive_chunks(call_id TEXT REFERENCES archive_calls(id) ON DELETE CASCADE,
                track TEXT, at_ms INTEGER, duration_ms INTEGER, data BLOB);
            CREATE TABLE usage(id INTEGER PRIMARY KEY,session_id INTEGER,created_ms INTEGER,metrics TEXT);
            INSERT INTO usage VALUES(1,NULL,5000,
                '{"kind":"live","model":"Voice","durationMs":750,"activeMs":5250,"costUsd":0.1}');
            INSERT INTO usage VALUES(2,1,5400,
                '{"kind":"review","model":"Review","durationMs":0,"tokens":{"input":32,"output":5}}');
            INSERT INTO archive_calls VALUES ('old',5000,NULL,'{
                "version":1,"id":"old","status":"complete","createdMs":5000,"durationMs":5250,"usageId":1,
                "title":"An order","scene":{"listener":"Server","situation":"Place an order."},
                "turns":[{"id":"a","speaker":"partner","startMs":0,"endMs":150,"text":"Welcome"},
                {"id":"b","speaker":"you","startMs":200,"endMs":5000,"text":"Coffee please"}],
                "measured":[{"turnId":"b","startMs":200,"endMs":5000,
                    "delivery":{"signal":"usable","spanMs":4800,"speechMs":4200,
                    "gaps":[{"startMs":600,"endMs":1200}]}}],
                "measures":[{"kind":"mute","startMs":5100,"endMs":5200}],
                "review":{"model":"Review","state":"complete",
                    "goal":{"rating":"yes","reason":"Order placed","turnId":"b"},
                    "findings":[{"turnId":"b","kind":"success","startMs":210,"endMs":1500,
                    "quote":"Coffee","explanation":"Direct request"}]},
                "decisions":{"b-success-210-1500":{"state":"keep"}},
                "moments":[{"id":"m","kind":"manual","startMs":2200,"endMs":2300}],
                "reflection":"Private note"
            }','{}');
            INSERT INTO archive_chunks VALUES('old','you',2,1,zeroblob(32));
            INSERT INTO archive_chunks VALUES('old','you',5,1,x'00');
            INSERT INTO archive_chunks VALUES('old','retry-x',6,1,zeroblob(32));
            """)
        return db
    }

    @Test func migrationPreservesSpeakersFeedbackAndOldRecordingBytes() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let db = try priorArchive(fixture)
        let archive = fixture.archive
        let jpeg = try fixture.jpeg()
        let pcm = Data(repeating: 1, count: 32)
        try db.write("INSERT INTO archive_chunks VALUES ('old','partner',1,1,?)", [.bytes(pcm)])
        try db.write("INSERT INTO archive_chunks VALUES ('old','camera',5,0,?)", [.bytes(jpeg)])
        let original = try db.query("SELECT meta FROM archive_calls") { $0.text(0) }
        let saved = try await archive.calls()
        var call = try #require(saved.first)
        #expect(call.title == "An order")
        #expect(call.notes == "Private note")
        #expect(call.turns.map(\.speaker) == [.partner, .you])
        #expect(call.bookmarks == [210, 2200])
        #expect(call.muted == [TimeSpan(startMs: 5100, endMs: 5200)])
        #expect(call.review?.metrics.speakingMs == 4200)
        #expect(call.review?.metrics.pauses == [TimeSpan(startMs: 800, endMs: 1400)])
        #expect(call.review?.findings.first?.explanation == "Direct request")
        #expect(call.review?.outcomes.first?.reason == "Order placed")
        let media = try await archive.media(for: call.id)
        #expect(media.you == Data(count: 96))
        #expect(media.partner == Data(count: 32) + pcm)
        #expect(media.frames == [TimedFrame(atMs: 5, jpeg: jpeg)])
        let usage = try await archive.usage()
        #expect(usage.map(\.callID) == ["old", "old"])
        #expect(usage.first?.inputTokens == 32)
        #expect(usage.first?.costUSD == nil)
        #expect(usage.last?.costUSD == 0.1)
        #expect(usage.last?.durationMs == 5250)
        call.notes = "A new note"
        try await archive.save(call)
        #expect(try await fixture.archive.calls() == [call])
        #expect(try await fixture.archive.media(for: call.id) == media)
        #expect(try db.query("SELECT meta FROM archive_calls") { $0.text(0) } == original)
        try await archive.clearUsage()
        #expect(try await archive.usage().isEmpty)
        #expect(try await archive.calls() == [call])
    }

    @Test func corruptedLinkedCallStaysPlayableUntilFamilyDeletion() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let db = try priorArchive(fixture)
        try db.execute(
            """
            INSERT INTO archive_calls VALUES('retry',6000,'old','not-json','{}');
            INSERT INTO archive_chunks VALUES('retry','partner',1,1,zeroblob(32));
            """)
        let archive = fixture.archive
        let calls = try await archive.calls()
        let retry = try #require(calls.first)
        #expect(retry.partial)
        #expect(retry.durationMs == 2)
        #expect(try await archive.media(for: retry.id).partner.count == 64)
        try await archive.save(retry)
        try await archive.delete("old")
        #expect(try await archive.calls().isEmpty)
        #expect(try await archive.usage().count == 2)
        #expect(try db.query("SELECT count(*) FROM archive_chunks") { $0.int(0) } == [0])
        await #expect(throws: ArchiveError.missing) { try await archive.save(retry) }
    }

    @Test func savedAnswersPlayInQuestionOrderWithTheirMarksAndFeedback() async throws {
        let fixture = ArchiveFixture()
        defer { fixture.remove() }
        let db = try ArchiveDatabase(url: fixture.file)
        try db.execute(
            """
            PRAGMA user_version=3;
            CREATE TABLE sessions(id INTEGER PRIMARY KEY,created_ms INTEGER,summary TEXT,wav BLOB,
              transcript TEXT,reflection TEXT,mark_ms INTEGER,interrupted INTEGER,
              owner_id INTEGER REFERENCES sessions(id) ON DELETE CASCADE,answer_number INTEGER);
            CREATE TABLE session_reviews(session_id INTEGER,content TEXT);
            CREATE TABLE session_frames(session_id INTEGER,at_ms INTEGER,jpeg BLOB);
            CREATE TABLE session_moments(session_id INTEGER,moments TEXT);
            INSERT INTO sessions VALUES(10,100,'{"exercise":"coffee","durationMs":1}',NULL,
              'Second','Practice note',0,0,NULL,2);
            INSERT INTO sessions VALUES(11,200,'{"durationMs":1}',NULL,'First',NULL,NULL,0,10,1);
            INSERT INTO session_reviews VALUES(10,'{"scene":{"listener":"Cashier"},
              "feedback":{"text":"Clear order"}}');
            INSERT INTO session_moments VALUES(11,'[
              {"kind":"filler","startMs":0,"endMs":1,"status":"confirmed"}]');
            """)
        let wavHeader = Data([
            82, 73, 70, 70, 68, 0, 0, 0, 87, 65, 86, 69, 102, 109, 116, 32, 16, 0, 0, 0, 1, 0, 1, 0,
            128, 62, 0, 0, 0, 125, 0, 0, 2, 0, 16, 0, 100, 97, 116, 97, 32, 0, 0, 0,
        ])
        let first = Data(repeating: 1, count: 32)
        let second = Data(repeating: 2, count: 32)
        try db.write("UPDATE sessions SET wav=? WHERE id=10", [.bytes(wavHeader + second)])
        try db.write("UPDATE sessions SET wav=? WHERE id=11", [.bytes(wavHeader + first)])
        try db.write("INSERT INTO session_frames VALUES(10,0,?)", [.bytes(try fixture.jpeg())])
        let archive = fixture.archive
        let entries = try await archive.calls()
        let entry = try #require(entries.first)
        #expect(entries.count == 1)
        #expect(entry.notes == "Practice note")
        #expect(entry.title == "Cashier")
        #expect(entry.turns.map(\.text) == ["First", "Second"])
        #expect(entry.review?.findings.first?.explanation == "Clear order")
        #expect(entry.review?.findings.first?.startMs == 1)
        #expect(entry.review?.findings.first?.endMs == 2)
        #expect(entry.bookmarks == [0, 1])
        #expect(entry.durationMs == 2)
        let media = try await archive.media(for: entry.id)
        #expect(media.you == first + second)
        #expect(media.frames.first?.atMs == 1)
        try await archive.clearCalls()
        #expect(try await archive.calls().isEmpty)
        #expect(try db.query("SELECT count(*) FROM session_frames") { $0.int(0) } == [0])
        #expect(try db.query("SELECT count(*) FROM session_reviews") { $0.int(0) } == [0])
        await #expect(throws: ArchiveError.missing) { try await archive.save(entry) }
    }
}
