import Foundation
import Security

actor Credentials {
    private var cached: String?
    private let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "app.lisani.desktop.openai",
        kSecAttrAccount as String: "OpenAI project key",
    ]

    enum Failure: LocalizedError {
        case locked, unavailable, missing
        var errorDescription: String? {
            switch self {
            case .locked: "Unlock your login Keychain and allow Lisani to use your saved key."
            case .unavailable: "Keychain is unavailable. Try again after unlocking your Mac."
            case .missing: "Connect your OpenAI account in Settings to start a call."
            }
        }
    }

    nonisolated static func validated(_ input: String) throws -> String {
        let key = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard key.wholeMatch(of: /sk-[A-Za-z0-9_-]{9,509}/) != nil,
            !key.hasPrefix("sk-admin-"), !key.hasPrefix("sk-or-")
        else { throw InputError.key }
        return key
    }

    private func check(_ code: OSStatus) throws {
        switch code {
        case errSecSuccess: return
        case errSecInteractionNotAllowed, errSecAuthFailed, errSecUserCanceled: throw Failure.locked
        case errSecItemNotFound: throw Failure.missing
        default: throw Failure.unavailable
        }
    }

    func exists() throws -> Bool {
        if cached != nil { return true }
        var request = query
        request[kSecReturnAttributes as String] = true
        let code = SecItemCopyMatching(request as CFDictionary, nil)
        if code == errSecItemNotFound { return false }
        try check(code)
        return true
    }

    func value() throws -> String {
        if let cached { return cached }
        var request = query
        request[kSecReturnData as String] = true
        var item: CFTypeRef?
        try check(SecItemCopyMatching(request as CFDictionary, &item))
        guard let data = item as? Data else { throw Failure.missing }
        let key = try Self.validated(String(decoding: data, as: UTF8.self))
        cached = key
        return key
    }

    func set(_ input: String) throws {
        let key = try Self.validated(input)
        let changes = [kSecValueData as String: Data(key.utf8)]
        let status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if status == errSecItemNotFound {
            try check(SecItemAdd(query.merging(changes) { _, new in new } as CFDictionary, nil))
        } else {
            try check(status)
        }
        cached = key
    }

    func remove() throws {
        let status = SecItemDelete(query as CFDictionary)
        if status != errSecItemNotFound { try check(status) }
        cached = nil
    }
}
