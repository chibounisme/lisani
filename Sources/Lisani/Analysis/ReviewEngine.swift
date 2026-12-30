import Foundation

enum ReviewEngine {
    typealias Transport = @Sendable (URLRequest) async throws -> (Int, Data)

    static func local(call: PracticeCall, media: CallMedia) -> CallReview {
        LocalReview(call: call, media: media).result
    }

    @concurrent
    static func review(
        call: PracticeCall, media: CallMedia, key: String?, model: String, includeVideo: Bool,
        send: Transport = transmit
    ) async -> (review: CallReview, usage: [UsageItem]) {
        let local = LocalReview(call: call, media: media)
        var review = local.result
        var usage: [UsageItem] = []
        do {
            try Task.checkCancellation()
            guard let key = key?.trimmingCharacters(in: .whitespacesAndNewlines), !key.isEmpty,
                !key.contains(where: { $0.isWhitespace || $0.isNewline })
            else { throw ReviewError.missingKey }
            guard let model = Reviewer(rawValue: model) else { throw ReviewError.access }
            let requests = try ReviewRequest.prepare(
                call: call, media: media, local: local, model: model, includeVideo: includeVideo
            )
            for request in requests {
                try Task.checkCancellation()
                let http = try request.build(call: call, media: media, local: local, key: key)
                try Task.checkCancellation()
                usage.append(UsageItem(callID: call.id, model: model.rawValue, kind: "Review"))
                let (status, data) = try await send(http)
                switch status {
                case 200: break
                case 401: throw ReviewError.rejected
                case 402, 429: throw ReviewError.limit
                case 403, 404: throw ReviewError.access
                case 413: throw ReviewError.size
                case 400, 422: throw ReviewError.unusable
                default: throw ReviewError.network
                }
                let response = try ReviewResponse.decode(data, model: model)
                response.recordUsage(model: model, item: &usage[usage.count - 1])
                try Task.checkCancellation()
                let report = try response.feedback()
                try report.apply(to: &review, request: request, local: local)
                review.model = model.rawValue
                review.frames += request.frames.map(\.atMs)
            }
            review.partial = !local.complete || (model == .astra && local.result.partial)
        } catch {
            review.partial = true
            if Task.isCancelled || error is CancellationError {
                review.issue = "Review cancelled."
            } else {
                review.issue = (error as? ReviewError ?? .network).errorDescription
            }
        }
        review.findings.sort { $0.startMs < $1.startMs }
        return (review, usage)
    }

    private static func transmit(_ request: URLRequest) async throws -> (Int, Data) {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForResource = 120
        let session = URLSession(
            configuration: configuration, delegate: RejectRedirects(), delegateQueue: nil)
        defer { session.invalidateAndCancel() }
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw ReviewError.network }
        guard http.statusCode == 200 else { return (http.statusCode, Data()) }
        let limit = 4_194_304
        guard response.expectedContentLength <= limit else { throw ReviewError.size }
        var data = Data()
        for try await byte in bytes {
            guard data.count < limit else { throw ReviewError.size }
            data.append(byte)
        }
        return (http.statusCode, data)
    }
}

private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest
    ) async -> URLRequest? {
        nil
    }
}
