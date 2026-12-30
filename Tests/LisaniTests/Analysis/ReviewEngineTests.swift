import CoreGraphics
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers

@testable import Lisani

private func response(model: Reviewer, note: String = "You proposed a specific day.", phase: String? = nil)
    throws -> Data
{
    let verdict = [
        "rating": "yes", "turnId": "1", "quote": "Friday morning",
        "evidenceId": "2", "evidenceQuote": "Friday it is.", "reason": "You agreed on a day.",
    ]
    let finding: [String: Any] = [
        "kind": "success", "turnId": "1", "quote": "Friday morning", "evidenceId": "2",
        "evidenceQuote": "Friday it is.", "startMs": 20, "endMs": 800,
        "explanation": note, "suggestion": "", "movement": "none",
    ]
    let report = try JSONSerialization.data(
        withJSONObject: [
            "goal": verdict, "clarity": verdict, "relevance": verdict, "findings": [finding],
        ] as [String: Any])
    let content = ["type": "output_text", "text": String(decoding: report, as: UTF8.self)]
    var message: [String: Any] = [
        "type": "message", "role": "assistant", "status": "completed", "content": [content],
    ]
    message["phase"] = phase
    let usage: [String: Any] = [
        "input_tokens": 5000, "output_tokens": 1000, "input_tokens_details": ["cached_tokens": 0],
    ]
    return try JSONSerialization.data(
        withJSONObject: [
            "id": "mock", "model": model.rawValue, "status": "completed", "service_tier": "default",
            "usage": usage, "output": [message],
        ] as [String: Any])
}

@Test func providerFinalAnswerPhaseIsAcceptedAndCommentaryIsIgnored() throws {
    let data = try response(model: .astra, phase: "final_answer")
    let report = try ReviewResponse.decode(data, model: .astra).feedback()
    #expect(report.findings.first?.quote == "Friday morning")
    let commentary = try response(model: .astra, phase: "commentary")
    let response = try ReviewResponse.decode(commentary, model: .astra)
    #expect(throws: ReviewError.self) { try response.feedback() }
}

@Test func transcriptOnlyReviewExcludesMediaAndPrivateMetadata() async throws {
    var call = reviewCall()
    call.notes = "do-not-send"
    call.turns[0].original = "private-original"
    let result = await ReviewEngine.review(
        call: call, media: CallMedia(you: reviewTone(1200)), key: "example",
        model: Reviewer.luna.rawValue, includeVideo: true
    ) { request in
        let body = String(decoding: request.httpBody ?? Data(), as: UTF8.self)
        #expect(body.contains("Friday morning"))
        for secret in ["input_audio", "input_image", "private-original", "do-not-send", "example"] {
            #expect(!body.contains(secret))
        }
        return (200, try response(model: .luna))
    }
    #expect(result.review.outcomes.count == 3)
    #expect(result.review.findings.first?.quote == "Friday morning")
    #expect(result.usage.first?.costUSD == 0.001)
    #expect(result.review.issue == nil)
}

@Test func ungroundedOrClinicalFeedbackIsExcludedAndUsageSurvives() async throws {
    for phrase in ["Friday morning works for me.", "Tuesday works instead."] {
        let result = await ReviewEngine.review(
            call: reviewCall(text: phrase), media: CallMedia(), key: "example",
            model: Reviewer.luna.rawValue, includeVideo: false
        ) { _ in
            (200, try response(model: .luna, note: "You sound anxious."))
        }
        #expect(result.review.findings.isEmpty)
        #expect(result.usage.first?.inputTokens == 5000)
        if phrase.hasPrefix("Tuesday") {
            #expect(result.review.issue != nil)
            #expect(result.review.outcomes.isEmpty)
        }
    }
}

@Test func noSilentPaidRetriesAndLocalResultsSurviveFailure() async {
    let result = await ReviewEngine.review(
        call: reviewCall(text: "Um I see."), media: CallMedia(), key: "example",
        model: Reviewer.luna.rawValue, includeVideo: false
    ) { _ in (429, Data()) }
    #expect(result.review.issue != nil)
    #expect(result.review.findings.first?.kind == "filler")
    #expect(result.usage.count == 1)
    #expect(result.usage.first?.costUSD == nil)
}

@Test func credentialsSilenceAndMissingKeyBlockUpload() async {
    for (text, key, model) in [
        ("sk-proj-fictitious0000", "example", Reviewer.luna),
        ("My reply", nil, Reviewer.luna),
        ("My reply", "example", Reviewer.astra),
    ] {
        let result = await ReviewEngine.review(
            call: reviewCall(text: text), media: CallMedia(), key: key, model: model.rawValue,
            includeVideo: false
        ) { _ in
            Issue.record("Unexpected review request")
            throw CancellationError()
        }
        #expect(result.review.issue != nil)
        #expect(result.usage.isEmpty)
    }
}

@Test func frameConsentAndAudioMaskingAreEnforced() throws {
    let context = try #require(
        CGContext(
            data: nil, width: 40, height: 40, bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
        )
    )
    let frames = try [0, 250, 500, 750, 1000, 1250].map { ms -> TimedFrame in
        context.setFillColor(gray: CGFloat(ms) / 1300, alpha: 1)
        context.fill(CGRect(x: 0, y: 0, width: 40, height: 40))
        let buffer = NSMutableData()
        let writer = try #require(
            CGImageDestinationCreateWithData(buffer, UTType.jpeg.identifier as CFString, 1, nil))
        let image = try #require(context.makeImage())
        CGImageDestinationAddImage(writer, image, nil)
        #expect(CGImageDestinationFinalize(writer))
        return TimedFrame(atMs: ms, jpeg: buffer as Data)
    }
    var call = reviewCall()
    call.muted = [TimeSpan(startMs: 800, endMs: 1100)]
    let media = CallMedia(you: reviewTone(1700), frames: frames)
    let local = LocalReview(call: call, media: media)
    for allowed in [true, false] {
        let requests = try ReviewRequest.prepare(
            call: call, media: media, local: local, model: .astra, includeVideo: allowed
        )
        let segment = try #require(requests.first)
        #expect(segment.frames.map(\.atMs) == (allowed ? [0, 250, 500, 750] : []))
        let request = try segment.build(call: call, media: media, local: local, key: "example")
        let payload = try #require(request.httpBody)
        let object = try #require(JSONSerialization.jsonObject(with: payload) as? [String: Any])
        let input = try #require(object["input"] as? [[String: Any]])
        let content = try #require(input.first?["content"] as? [[String: Any]])
        let audio = try #require(content[1]["audio_url"] as? String)
        let pcm = try #require(Data(base64Encoded: String(audio.dropFirst("data:audio/pcm;base64,".count))))
        #expect(pcm.count == 1700 * 32)
        #expect(pcm.prefix(800 * 32) == media.you.prefix(800 * 32))
        #expect(pcm.dropFirst(800 * 32).allSatisfy { $0 == 0 })
        #expect(content.contains { $0["type"] as? String == "input_image" } == allowed)
    }
}

@Test func pricingDistinguishesCachedAndWrittenInput() throws {
    let sample = Data(
        """
        {"id":"metered","model":"gpt-6.3-astra","status":"incomplete","output":[],"service_tier":"default",
         "usage":{"input_tokens":3200,"output_tokens":500,"input_tokens_details":{"cached_tokens":2000,
         "cache_write_tokens":600,"cache_write_tokens_details":{"ttl_30m_tokens":400,"ttl_12h_tokens":200}}}}
        """.utf8
    )
    let response = try ReviewResponse.decode(sample, model: .astra)
    var item = UsageItem(callID: "call", model: Reviewer.astra.rawValue, kind: "Review")
    response.recordUsage(model: .astra, item: &item)
    let cost = try #require(item.costUSD)
    #expect(abs(cost - 0.0336) < 0.0000001)
    #expect(throws: ReviewError.self) { try response.feedback() }
}

@Test @MainActor func finishedCameraCannotBeReactivated() async {
    let camera = CallCamera()
    camera.stop()
    let first = await camera.finish()
    #expect(first.isEmpty)
    await camera.toggle(elapsedMs: 200)
    #expect(!camera.isOn)
    #expect(!camera.preparing)
    #expect(camera.preview == nil)
    #expect(camera.error == nil)
}
