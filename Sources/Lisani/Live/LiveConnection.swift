import Foundation

protocol LiveTransport: Sendable {
    func open(_ call: PracticeCall) async throws
    func send(_ string: String) async throws
    func next() async throws -> LiveEvent
    func cancel()
}

extension LiveSocket: LiveTransport {}

@MainActor
final class LiveConnection {
    private let transport: any LiveTransport
    private let queue = AsyncStream<String>.makeStream(bufferingPolicy: .bufferingOldest(30))
    private var sender: Task<Void, Never>?
    private var receiver: Task<Void, Never>?
    private var timer: Task<Void, Never>?
    private var cancelled = false

    init(_ transport: any LiveTransport) {
        self.transport = transport
    }

    func connect(_ call: PracticeCall) async throws {
        let timeout = Task { [transport] in
            try await Task.sleep(for: .seconds(15))
            transport.cancel()
        }
        defer { timeout.cancel() }
        try await withTaskCancellationHandler {
            try await transport.open(call)
            try Task.checkCancellation()
        } onCancel: { [transport] in
            transport.cancel()
        }
    }

    func listen(event: @escaping (LiveEvent) throws -> Void, failure: @escaping (LiveError) -> Void) {
        sender = Task { [transport, messages = queue.stream] in
            do {
                for await message in messages {
                    try Task.checkCancellation()
                    try await transport.send(message)
                }
            } catch {
                if !Task.isCancelled { failure(.interrupted) }
            }
        }
        receiver = Task { [transport] in
            do {
                while !Task.isCancelled {
                    let message = try await transport.next()
                    try Task.checkCancellation()
                    try event(message)
                }
            } catch {
                if !Task.isCancelled { failure(error as? LiveError ?? .interrupted) }
            }
        }
    }

    func send(_ text: String) throws {
        guard case .enqueued = queue.continuation.yield(text) else { throw LiveError.backlog }
    }

    func close() async throws {
        try send(LiveProtocol.close)
        queue.continuation.finish()
        timer = Task { [weak self] in
            do {
                try await Task.sleep(for: .seconds(4))
                self?.cancel()
            } catch {}
        }
        await waitForClose()
    }

    func waitForClose() async { await receiver?.value }

    func cancel() {
        guard !cancelled else { return }
        cancelled = true
        timer?.cancel()
        queue.continuation.finish()
        sender?.cancel()
        receiver?.cancel()
        transport.cancel()
    }
}
