import Foundation
import ImageIO
import UniformTypeIdentifiers

enum ReviewError: Error, LocalizedError {
    case missingKey, rejected, limit, access, size, credentials, network, unusable, noSpeech, missingAudio

    var errorDescription: String? {
        switch self {
        case .missingKey: "Connect OpenAI in Settings for a full review."
        case .rejected: "OpenAI rejected your key. Check it in Settings."
        case .access: "This OpenAI project doesn’t have access to the selected review model."
        case .limit: "OpenAI reached a usage limit. Check your balance or try later."
        case .size: "This recording exceeds the review limit. Only local measurements are available."
        case .credentials: "The transcript or situation may contain an API key. Nothing was sent."
        case .network: "Couldn’t reach OpenAI. Your recording is saved."
        case .unusable: "The review didn’t include verifiable feedback."
        case .noSpeech: "There wasn’t a transcribed reply to review."
        case .missingAudio: "There wasn’t enough clear microphone audio for an audio review."
        }
    }
}

struct ReviewRequest {
    let model: Reviewer
    let window: TimeSpan
    let audio: [TimeSpan]
    let frames: [TimedFrame]

    static func prepare(
        call: PracticeCall, media: CallMedia, local: LocalReview, model: Reviewer, includeVideo: Bool
    ) throws -> [ReviewRequest] {
        guard local.turns.contains(where: { $0.speaker == .you && !$0.text.isEmpty }) else {
            throw ReviewError.noSpeech
        }
        guard call.durationMs <= 3_600_000, local.turns.count <= 4_000,
            try JSONEncoder().encode(local.turns).count + call.situation.utf8.count <= 450_000
        else { throw ReviewError.size }
        guard !sensitive(call.situation), !local.turns.contains(where: { sensitive($0.text) })
        else { throw ReviewError.credentials }
        let length = model == .luna ? call.durationMs : 600_000
        var requests: [ReviewRequest] = []
        for start in stride(from: 0, to: call.durationMs, by: length) {
            try Task.checkCancellation()
            let end = min(start + length, call.durationMs)
            let audio =
                model == .luna
                ? []
                : local.microphone.compactMap { range -> TimeSpan? in
                    let a = max(start, range.startMs)
                    let b = min(end, range.endMs)
                    return a < b ? TimeSpan(startMs: a, endMs: b) : nil
                }
            if model == .astra && audio.isEmpty { continue }
            let frames =
                model == .astra && includeVideo
                ? sampledFrames(media.frames, audio: audio, speech: local.speech) : []
            requests.append(
                ReviewRequest(
                    model: model, window: TimeSpan(startMs: start, endMs: end), audio: audio,
                    frames: frames
                )
            )
        }
        guard !requests.isEmpty else { throw ReviewError.missingAudio }
        return requests
    }

    static func sensitive(_ text: String) -> Bool {
        text.range(
            of: #"(?i)\b(?:sk-(?:proj-|svcacct-)?[a-z0-9_-]{8,}|bearer\s+\S{8,}|AIza[a-z0-9_-]{20,})"#,
            options: .regularExpression
        ) != nil
    }

    private static func sampledFrames(_ frames: [TimedFrame], audio: [TimeSpan], speech: [TimeSpan])
        -> [TimedFrame]
    {
        let candidates = frames.filter { frame in
            !frame.jpeg.isEmpty && frame.jpeg.count <= 512_000
                && audio.contains { $0.startMs <= frame.atMs && frame.atMs < $0.endMs }
                && speech.contains { $0.startMs <= frame.atMs && frame.atMs < $0.endMs }
        }.sorted { $0.atMs < $1.atMs }
        guard !candidates.isEmpty else { return [] }
        var selection: [TimedFrame] = []
        var seen = Set<Data>()
        for group in 0..<min(6, candidates.count) {
            let offset = group * candidates.count / 6
            let sequence = candidates.dropFirst(offset).prefix(5)
            for frame in sequence {
                if Task.isCancelled { return [] }
                if let last = selection.last, last.atMs >= frame.atMs { continue }
                guard let source = CGImageSourceCreateWithData(frame.jpeg as CFData, nil),
                    CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
                    let image = CGImageSourceCreateThumbnailAtIndex(
                        source, 0,
                        [
                            kCGImageSourceCreateThumbnailFromImageAlways: true,
                            kCGImageSourceCreateThumbnailWithTransform: true,
                            kCGImageSourceThumbnailMaxPixelSize: 512,
                        ] as CFDictionary
                    )
                else { continue }
                let data = NSMutableData()
                guard
                    let writer = CGImageDestinationCreateWithData(
                        data, UTType.jpeg.identifier as CFString, 1, nil)
                else { continue }
                CGImageDestinationAddImage(
                    writer, image, [kCGImageDestinationLossyCompressionQuality: 0.78] as CFDictionary
                )
                guard CGImageDestinationFinalize(writer), data.length <= 200_000,
                    seen.insert(data as Data).inserted
                else { continue }
                selection.append(TimedFrame(atMs: frame.atMs, jpeg: data as Data))
            }
        }
        return selection
    }

    func build(call: PracticeCall, media: CallMedia, local: LocalReview, key: String) throws -> URLRequest {
        struct Context: Encodable {
            let situation: String
            let turns: [SpeechTurn]
            let windowStartMs: Int
            let windowEndMs: Int
            let durationMs: Int
            let complete: Bool
            let microphoneIntervals: [TimeSpan]
        }
        let context = Context(
            situation: call.situation, turns: local.turns, windowStartMs: window.startMs,
            windowEndMs: window.endMs, durationMs: call.durationMs, complete: local.complete,
            microphoneIntervals: audio
        )
        let text = try JSONEncoder().encode(context)
        guard text.count <= 524_288 else { throw ReviewError.size }
        var content: [[String: Any]] = [
            ["type": "input_text", "text": String(decoding: text, as: UTF8.self)]
        ]
        if model == .astra {
            var pcm = Data(count: (window.endMs - window.startMs) * 32)
            for span in audio {
                let bytes = (span.startMs * 32)..<(span.endMs * 32)
                let offset = (span.startMs - window.startMs) * 32
                guard bytes.upperBound <= media.you.count else { throw ReviewError.missingAudio }
                let source = media.you.dropFirst(bytes.lowerBound).prefix(bytes.count)
                pcm.replaceSubrange(offset..<(offset + source.count), with: source)
            }
            content.append([
                "type": "input_audio", "audio_url": "data:audio/pcm;base64," + pcm.base64EncodedString(),
                "format": ["type": "audio/pcm", "sample_rate": 16_000] as [String: Any],
            ])
        }
        for frame in frames {
            content.append(["type": "input_text", "text": "Camera at \(frame.atMs) ms"])
            content.append([
                "type": "input_image",
                "image_url": "data:image/jpeg;base64," + frame.jpeg.base64EncodedString(),
                "detail": "low",
            ])
        }
        let body: [String: Any] = [
            "model": model.rawValue, "store": false, "stream": false, "truncation": "disabled",
            "service_tier": "default", "reasoning": ["effort": "low"], "max_output_tokens": 6000,
            "instructions": instructions, "input": [["role": "user", "content": content] as [String: Any]],
            "text": [
                "format": [
                    "type": "json_schema", "name": "call_review", "strict": true, "schema": schema,
                ] as [String: Any]
            ],
        ]
        let data = try JSONSerialization.data(withJSONObject: body, options: .withoutEscapingSlashes)
        guard data.count <= 36_000_000, let endpoint = URL(string: "https://api.openai.com/v1/responses")
        else { throw ReviewError.size }
        var request = URLRequest(
            url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 120)
        request.httpMethod = "POST"
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = data
        return request
    }
}
