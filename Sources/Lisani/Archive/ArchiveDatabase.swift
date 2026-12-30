import Foundation
import SQLite3

enum ArchiveError: LocalizedError {
    case unavailable, newerVersion, invalidRecord, missing, damaged

    var errorDescription: String? {
        switch self {
        case .unavailable: "Lisani couldn’t access the local history. Check disk space and permissions."
        case .newerVersion: "This history was saved by a newer version of Lisani."
        case .invalidRecord: "This recording couldn’t be saved."
        case .missing: "This practice is no longer in History."
        case .damaged: "Some of this saved practice couldn’t be read."
        }
    }
}

final class ArchiveDatabase {
    enum Value {
        case text(String)
        case integer(Int)
        case bytes(Data)
    }

    struct Row {
        fileprivate let statement: OpaquePointer

        func int(_ column: Int32) -> Int {
            Int(sqlite3_column_int64(statement, column))
        }

        func text(_ column: Int32) -> String? {
            guard let value = sqlite3_column_text(statement, column) else { return nil }
            let length = Int(sqlite3_column_bytes(statement, column))
            return String(bytes: UnsafeBufferPointer(start: value, count: length), encoding: .utf8)
        }

        func data(_ column: Int32, limit: Int = 8 * 1024 * 1024) -> Data? {
            let size = Int(sqlite3_column_bytes(statement, column))
            guard size > 0, size <= limit, let bytes = sqlite3_column_blob(statement, column) else {
                return nil
            }
            return Data(bytes: bytes, count: size)
        }
    }

    private let connection: OpaquePointer

    init(url: URL) throws {
        let files = FileManager.default
        guard url.isFileURL else { throw ArchiveError.unavailable }
        let directory = url.hasDirectoryPath ? url : url.deletingLastPathComponent()
        let parent = directory.deletingLastPathComponent()
        if parent.lastPathComponent == "app.lisani.desktop" {
            try Self.prepareDirectory(parent, restricted: false)
        }
        try Self.prepareDirectory(directory, restricted: url.hasDirectoryPath)
        let name = url.hasDirectoryPath ? "history.sqlite3" : url.lastPathComponent
        guard let canonical = realpath(directory.path, nil) else { throw ArchiveError.unavailable }
        defer { free(canonical) }
        let file = URL(filePath: String(cString: canonical)).appending(path: name)
        if files.fileExists(atPath: file.path) {
            try Self.protect(file, type: .typeRegular, mode: 0o600)
        }
        var database: OpaquePointer?
        let flags = SQLITE_OPEN_CREATE | SQLITE_OPEN_READWRITE | SQLITE_OPEN_NOFOLLOW
        guard sqlite3_open_v2(file.path, &database, flags, nil) == SQLITE_OK, let database else {
            sqlite3_close(database)
            throw ArchiveError.unavailable
        }
        connection = database
        try Self.protect(file, type: .typeRegular, mode: 0o600)
        sqlite3_busy_timeout(database, 3000)
        try execute("PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON; PRAGMA trusted_schema=OFF;")
    }

    deinit {
        sqlite3_close(connection)
    }

    private static func prepareDirectory(_ directory: URL, restricted: Bool) throws {
        let files = FileManager.default
        let created = !files.fileExists(atPath: directory.path)
        if created {
            try files.createDirectory(
                at: directory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700]
            )
        }
        if created || restricted {
            try protect(directory, type: .typeDirectory, mode: 0o700)
        } else {
            let info = try files.attributesOfItem(atPath: directory.path)
            guard info[.type] as? FileAttributeType == .typeDirectory else { throw ArchiveError.unavailable }
        }
    }

    private static func protect(_ url: URL, type: FileAttributeType, mode: Int) throws {
        let files = FileManager.default
        let info = try files.attributesOfItem(atPath: url.path)
        guard info[.type] as? FileAttributeType == type,
            let permissions = info[.posixPermissions] as? Int, permissions & mode == mode,
            type == .typeDirectory || info[.referenceCount] as? Int == 1
        else { throw ArchiveError.unavailable }
        if permissions != mode {
            try files.setAttributes([.posixPermissions: mode], ofItemAtPath: url.path)
        }
    }

    func transaction<T>(_ body: () throws -> T) throws -> T {
        try execute("BEGIN IMMEDIATE")
        do {
            let result = try body()
            try execute("COMMIT")
            return result
        } catch {
            try? execute("ROLLBACK")
            throw error
        }
    }

    func execute(_ sql: String) throws {
        guard sqlite3_exec(connection, sql, nil, nil, nil) == SQLITE_OK else {
            throw ArchiveError.unavailable
        }
    }

    @discardableResult
    func write(_ sql: String, _ values: [Value]) throws -> Int {
        try query(sql, values) { _ in () }
        return Int(sqlite3_changes(connection))
    }

    func hasTable(_ name: String) throws -> Bool {
        try !query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", [.text(name)]) {
            $0.int(0)
        }.isEmpty
    }

    @discardableResult
    func query<T>(_ sql: String, _ values: [Value] = [], _ read: (Row) throws -> T) throws -> [T] {
        var prepared: OpaquePointer?
        guard sqlite3_prepare_v2(connection, sql, -1, &prepared, nil) == SQLITE_OK, let prepared else {
            throw ArchiveError.unavailable
        }
        defer { sqlite3_finalize(prepared) }
        guard sqlite3_bind_parameter_count(prepared) == values.count else {
            throw ArchiveError.invalidRecord
        }
        let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        for (offset, value) in values.enumerated() {
            let index = Int32(offset + 1)
            let status: Int32
            switch value {
            case .integer(let number):
                status = sqlite3_bind_int64(prepared, index, Int64(number))
            case .text(let string):
                guard let count = Int32(exactly: string.utf8.count) else { throw ArchiveError.invalidRecord }
                status = sqlite3_bind_text(prepared, index, string, count, copy)
            case .bytes(let data):
                status = data.withUnsafeBytes {
                    sqlite3_bind_blob64(prepared, index, $0.baseAddress, UInt64(data.count), copy)
                }
            }
            guard status == SQLITE_OK else { throw ArchiveError.unavailable }
        }
        var result: [T] = []
        while true {
            switch sqlite3_step(prepared) {
            case SQLITE_DONE: return result
            case SQLITE_ROW: result.append(try read(Row(statement: prepared)))
            default: throw ArchiveError.unavailable
            }
        }
    }
}
