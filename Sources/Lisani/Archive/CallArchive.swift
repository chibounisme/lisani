import Foundation

actor CallArchive {
    private let url: URL
    private var connection: ArchiveDatabase?

    init(
        url: URL = URL.applicationSupportDirectory.appending(
            path: "app.lisani.desktop/Practice", directoryHint: .isDirectory
        )
    ) {
        self.url = url
    }

    private func database() throws -> ArchiveDatabase {
        if let connection { return connection }
        let db = try ArchiveDatabase(url: url)
        guard let version = try db.query("PRAGMA user_version", [], { $0.int(0) }).first,
            (0...4).contains(version)
        else { throw ArchiveError.newerVersion }
        try db.transaction {
            try db.execute(
                """
                CREATE TABLE IF NOT EXISTS native_calls(
                    id TEXT PRIMARY KEY, record BLOB NOT NULL, media_override INTEGER NOT NULL
                ) STRICT;
                CREATE TABLE IF NOT EXISTS native_media(
                    call_id TEXT NOT NULL REFERENCES native_calls(id) ON DELETE CASCADE,
                    track TEXT NOT NULL, at_ms INTEGER NOT NULL, bytes BLOB NOT NULL,
                    PRIMARY KEY(call_id,track,at_ms)
                ) STRICT;
                CREATE TABLE IF NOT EXISTS native_deleted(id TEXT PRIMARY KEY) STRICT;
                CREATE TABLE IF NOT EXISTS native_usage(
                    id TEXT PRIMARY KEY, call_id TEXT NOT NULL, record BLOB NOT NULL
                ) STRICT;
                """)
        }
        connection = db
        return db
    }

    func calls() throws -> [PracticeCall] {
        let db = try database()
        let saved = try db.query("SELECT id,record FROM native_calls") { row in
            guard let id = row.text(0) else { throw ArchiveError.damaged }
            return PracticeCall.stored(row.data(1), id: id) ?? PracticeCall.unreadable(id: id)
        }
        let earlier = try db.legacyCalls() + db.sessions()
        return (saved + earlier).sorted {
            $0.created == $1.created ? $0.id > $1.id : $0.created > $1.created
        }
    }

    func media(for id: String) throws -> CallMedia {
        let db = try database()
        let saved = try db.query(
            "SELECT media_override FROM native_calls WHERE id=?", [.text(id)]
        ) { $0.int(0) == 1 }.first
        if saved == true { return try db.nativeMedia(id) }
        if let session = Self.sessionID(id), try db.hasTable("sessions") {
            return try db.sessionMedia(session)
        }
        if try db.hasTable("archive_calls"),
            try !db.query("SELECT 1 FROM archive_calls WHERE id=?", [.text(id)], { $0.int(0) }).isEmpty
        {
            return try db.legacyMedia(id)
        }
        guard saved != nil else { throw ArchiveError.missing }
        return CallMedia()
    }

    func save(_ call: PracticeCall, media: CallMedia? = nil, usage: [UsageItem] = []) throws {
        guard call.validForStorage else { throw ArchiveError.invalidRecord }
        let record = try JSONEncoder().encode(call)
        guard record.count <= 8 * 1024 * 1024 else { throw ArchiveError.invalidRecord }
        let db = try database()
        try db.transaction {
            try db.query("SELECT record FROM native_calls WHERE id=?", [.text(call.id)]) { row in
                guard PracticeCall.stored(row.data(0), id: call.id) != nil else {
                    throw ArchiveError.damaged
                }
            }
            if try db.hasTable("archive_deleted"),
                try !db.query("SELECT 1 FROM archive_deleted WHERE id=?", [.text(call.id)], { $0.int(0) })
                    .isEmpty
            {
                throw ArchiveError.missing
            }
            let changes = try db.write(
                """
                INSERT INTO native_calls(id,record,media_override)
                SELECT ?1,?2,?3 WHERE NOT EXISTS (SELECT 1 FROM native_deleted WHERE id=?1)
                ON CONFLICT(id) DO UPDATE SET record=excluded.record,
                    media_override=max(media_override,excluded.media_override)
                """,
                [.text(call.id), .bytes(record), .integer(media == nil ? 0 : 1)]
            )
            guard changes == 1 else { throw ArchiveError.missing }
            if let media { try db.replaceMedia(media, for: call.id) }
            for item in usage {
                guard item.callID == call.id else { throw ArchiveError.invalidRecord }
                try db.recordUsage(item)
            }
        }
    }

    func delete(_ id: String) throws {
        let db = try database()
        try db.transaction {
            let removed = try db.deleteLegacy(id)
            for key in removed.union([id]) {
                try db.write("DELETE FROM native_calls WHERE id=?", [.text(key)])
                try db.write("INSERT OR IGNORE INTO native_deleted(id) VALUES(?)", [.text(key)])
            }
        }
    }

    func clearCalls() throws {
        let db = try database()
        try db.transaction {
            try db.execute(
                """
                INSERT OR IGNORE INTO native_deleted SELECT id FROM native_calls;
                DELETE FROM native_calls;
                """)
            try db.clearLegacy()
        }
    }

    func usage() throws -> [UsageItem] {
        let db = try database()
        let saved = try db.query("SELECT id,call_id,record FROM native_usage") { row -> UsageItem? in
            guard let data = row.data(2),
                let item = try? JSONDecoder().decode(UsageItem.self, from: data),
                item.id == row.text(0), item.callID == row.text(1), item.validForStorage
            else { return nil }
            return item
        }
        return try (saved.compactMap { $0 } + db.legacyUsage()).sorted {
            $0.created == $1.created ? $0.id > $1.id : $0.created > $1.created
        }
    }

    func clearUsage() throws {
        let db = try database()
        try db.transaction {
            try db.execute("DELETE FROM native_usage")
            if try db.hasTable("usage") { try db.execute("DELETE FROM usage") }
        }
    }

    static func sessionID(_ id: String) -> Int? {
        guard id.hasPrefix("session:"), let number = Int(id.dropFirst(8)), number > 0,
            "session:\(number)" == id
        else { return nil }
        return number
    }
}

extension PracticeCall {
    fileprivate static func stored(_ data: Data?, id: String) -> PracticeCall? {
        guard let data, let call = try? JSONDecoder().decode(PracticeCall.self, from: data),
            call.id == id, call.validForStorage
        else { return nil }
        return call
    }

    fileprivate var validForStorage: Bool {
        guard !id.isEmpty, id.utf8.count <= 256, created.timeIntervalSince1970.isFinite,
            (0...7_200_000).contains(durationMs), Set(turns.map(\.id)).count == turns.count
        else { return false }
        return turns.allSatisfy { $0.startMs >= 0 && $0.endMs >= $0.startMs && $0.endMs <= 7_200_000 }
    }

    static func unreadable(id: String, created: Date = .distantPast) -> PracticeCall {
        PracticeCall(id: id, created: created, title: "Recovered practice", situation: "", partial: true)
    }
}
