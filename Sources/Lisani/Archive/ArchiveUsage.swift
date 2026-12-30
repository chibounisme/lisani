import Foundation

extension UsageItem {
    var validForStorage: Bool {
        !id.isEmpty && id.utf8.count <= 256 && !callID.isEmpty && !model.isEmpty
            && created.timeIntervalSince1970.isFinite && (0...Int(UInt32.max)).contains(durationMs)
            && [inputTokens, outputTokens].compactMap { $0 }.allSatisfy { UInt32(exactly: $0) != nil }
            && (costUSD.map { $0.isFinite && $0 >= 0 } ?? true)
    }
}

extension ArchiveDatabase {
    func recordUsage(_ item: UsageItem) throws {
        guard item.validForStorage else { throw ArchiveError.invalidRecord }
        let payload = try JSONEncoder().encode(item)
        guard payload.count <= 65_536 else { throw ArchiveError.invalidRecord }
        let changes = try write(
            """
            INSERT INTO native_usage(id,call_id,record) VALUES(?,?,?)
            ON CONFLICT(id) DO UPDATE SET record=excluded.record WHERE call_id=excluded.call_id
            """,
            [.text(item.id), .text(item.callID), .bytes(payload)]
        )
        guard changes == 1 else { throw ArchiveError.invalidRecord }
    }

    private func usageLinks() throws -> [Int: String] {
        guard try hasTable("archive_calls") else { return [:] }
        var links: [Int: String] = [:]
        var seen = Set<Int>()
        try query("SELECT id,created_ms,meta FROM archive_calls") { row in
            guard let meta = SavedJSON.read(row.data(2)), let id = row.text(0),
                meta["version"] as? Int == 1, meta["id"] as? String == id,
                meta["createdMs"] as? Int == row.int(1), let usage = meta["usageId"] as? Int, usage > 0
            else { return }
            links[usage] = seen.insert(usage).inserted ? id : nil
        }
        return links
    }

    func legacyUsage() throws -> [UsageItem] {
        guard try hasTable("usage") else { return [] }
        let links = try usageLinks()
        let rows = try query(
            "SELECT id,coalesce(session_id,id),created_ms,metrics FROM usage"
        ) { row -> UsageItem? in
            guard let metrics = SavedJSON.read(row.data(3, limit: 65_536)),
                let model = metrics.string("model"), let kind = metrics.string("kind"),
                row.int(0) > 0, row.int(1) > 0, row.int(1) <= row.int(0),
                (0...253_402_300_799_999).contains(row.int(2))
            else { return nil }
            let tokens = metrics["tokens"] as? SavedJSON
            let item = UsageItem(
                id: "usage:\(row.int(0))", callID: links[row.int(1)] ?? "usage:\(row.int(1))",
                created: Date(timeIntervalSince1970: Double(row.int(2)) / 1000),
                model: model, kind: kind == "live" ? "Call" : kind.capitalized,
                durationMs: metrics["activeMs"] as? Int ?? metrics["durationMs"] as? Int ?? 0,
                inputTokens: tokens?["input"] as? Int, outputTokens: tokens?["output"] as? Int,
                costUSD: metrics["costUsd"] as? Double
            )
            return item.validForStorage ? item : nil
        }
        return rows.compactMap { $0 }
    }
}
