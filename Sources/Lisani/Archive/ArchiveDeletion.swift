import Foundation

extension ArchiveDatabase {
    var groupedSessions: Bool {
        get throws {
            try query("PRAGMA table_info(sessions)") { $0.text(1) }.contains("owner_id")
        }
    }

    private func deleteSessions(_ id: Int?) throws {
        guard try hasTable("sessions") else { return }
        let grouped = try groupedSessions
        let filter = grouped ? "id=?1 OR owner_id=?1" : "id=?1"
        let values: [Value] = id.map { [.integer($0)] } ?? []
        for table in ["session_frames", "session_moments", "session_phrases", "session_reviews"]
        where try hasTable(table) {
            let clause = id == nil ? "" : " WHERE session_id IN (SELECT id FROM sessions WHERE \(filter))"
            try write("DELETE FROM \(table)\(clause)", values)
        }
        try write("DELETE FROM sessions" + (id == nil ? "" : " WHERE \(filter)"), values)
    }

    func deleteLegacy(_ id: String) throws -> Set<String> {
        if let session = CallArchive.sessionID(id) {
            try deleteSessions(session)
            return []
        }
        guard try hasTable("archive_calls") else { return [] }
        let family = try query(
            """
            WITH RECURSIVE family(id) AS (
                SELECT id FROM archive_calls WHERE id=?1
                UNION SELECT c.id FROM archive_calls c JOIN family ON c.parent_id=family.id
            ) SELECT id FROM family
            """, [.text(id)]
        ) { $0.text(0) }.compactMap { $0 }
        for table in ["archive_chunks", "archive_trimmed"] where try hasTable(table) {
            for member in family {
                try write("DELETE FROM \(table) WHERE call_id=?", [.text(member)])
            }
        }
        for member in family {
            try write("DELETE FROM archive_calls WHERE id=?", [.text(member)])
        }
        return Set(family)
    }

    func clearLegacy() throws {
        if try hasTable("archive_calls") {
            try execute("INSERT OR IGNORE INTO native_deleted SELECT id FROM archive_calls")
            for table in ["archive_chunks", "archive_trimmed", "archive_calls"] where try hasTable(table) {
                try execute("DELETE FROM \(table)")
            }
        }
        if try hasTable("sessions") {
            try execute("INSERT OR IGNORE INTO native_deleted SELECT 'session:' || id FROM sessions")
            try deleteSessions(nil)
        }
    }
}
