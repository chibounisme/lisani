import AVFoundation
import Speech
import os

// Only the calling Rust worker waits here. Async tasks own their audio and never
// retain a caller's pointer, even if a microphone switch cancels the request.
private final class Reply<Value: Sendable>: Sendable {
    private let ready = DispatchSemaphore(value: 0)
    private let state = OSAllocatedUnfairLock(initialState: (finished: false, value: Value?.none))

    func finish(_ result: Value?) {
        state.withLock { current in
            if current.finished { return }
            current = (true, result)
            ready.signal()
        }
    }

    func wait(seconds: Int, cancelled: () -> Bool = { false }) -> Value? {
        let deadline = DispatchTime.now() + .seconds(seconds)
        while ready.wait(timeout: .now() + .milliseconds(50)) == .timedOut {
            if cancelled() || DispatchTime.now() >= deadline { return nil }
        }
        return state.withLock { $0.value }
    }
}

private struct Phrase {
    let start: Double
    let end: Double
    let text: String
}

private func installedEnglish() -> Locale? {
    #if compiler(>=6.2)
    if #available(macOS 26, *), SpeechTranscriber.isAvailable {
        let result = Reply<Locale>()
        Task.detached {
            let installed = await SpeechTranscriber.installedLocales.filter {
                $0.language.languageCode?.identifier == "en"
            }
            result.finish(installed.first { $0.region == Locale.current.region }
                ?? installed.first { $0.region?.identifier == "US" } ?? installed.first)
        }
        return result.wait(seconds: 5)
    }
    #endif
    return nil
}

private func localRecognizer() -> SFSpeechRecognizer? {
    for locale in [Locale.current, Locale(identifier: "en-US"), Locale(identifier: "en-GB")]
        where locale.language.languageCode?.identifier == "en" {
        if let recognizer = SFSpeechRecognizer(locale: locale),
           recognizer.supportsOnDeviceRecognition, recognizer.isAvailable { return recognizer }
    }
    return nil
}

@_cdecl("lisani_speech_status")
func speechStatus(request: Bool) -> Int32 {
    if installedEnglish() != nil { return 1 }
    guard localRecognizer() != nil else { return 0 }
    var status = SFSpeechRecognizer.authorizationStatus()
    if status == .notDetermined && request {
        guard Bundle.main.object(forInfoDictionaryKey: "NSSpeechRecognitionUsageDescription") != nil
            else { return 0 }
        let reply = Reply<SFSpeechRecognizerAuthorizationStatus>()
        SFSpeechRecognizer.requestAuthorization { reply.finish($0) }
        status = reply.wait(seconds: 120) ?? .notDetermined
    }
    switch status {
    case .authorized: return 1
    case .notDetermined: return 2
    default: return 3
    }
}

private func audio(_ samples: UnsafePointer<Int16>, count: Int) -> AVAudioPCMBuffer? {
    guard let format = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: 16000,
                                     channels: 1, interleaved: false),
          let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(count)),
          let channel = buffer.int16ChannelData?[0] else { return nil }
    buffer.frameLength = buffer.frameCapacity
    channel.update(from: samples, count: count)
    return buffer
}

#if compiler(>=6.2)
@available(macOS 26, *)
private func analyze(_ input: AnalyzerInput, locale: Locale) async throws -> [Phrase] {
    let transcriber = SpeechTranscriber(locale: locale, preset: .transcription)
    let analyzer = SpeechAnalyzer(modules: [transcriber])
    let inputs = AsyncStream<AnalyzerInput> { continuation in
        continuation.yield(input)
        continuation.finish()
    }
    return try await withTaskCancellationHandler {
        try await analyzer.start(inputSequence: inputs)
        try await analyzer.finalizeAndFinishThroughEndOfInput()
        var phrases = [Phrase]()
        for try await result in transcriber.results {
            let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
            if !text.isEmpty {
                phrases.append(Phrase(start: result.range.start.seconds, end: result.range.end.seconds,
                    text: text))
            }
        }
        return phrases
    } onCancel: {
        Task { await analyzer.cancelAndFinishNow() }
    }
}
#endif

private func recognize(_ buffer: AVAudioPCMBuffer, using recognizer: SFSpeechRecognizer,
                       cancelled: () -> Bool) -> Phrase? {
    let request = SFSpeechAudioBufferRecognitionRequest()
    request.requiresOnDeviceRecognition = true
    request.shouldReportPartialResults = false
    let reply = Reply<Phrase>()
    let task = recognizer.recognitionTask(with: request) { result, error in
        if let result, result.isFinal {
            let words = result.bestTranscription
            guard let first = words.segments.first, let last = words.segments.last else {
                reply.finish(nil)
                return
            }
            reply.finish(Phrase(start: first.timestamp, end: last.timestamp + last.duration,
                                text: words.formattedString))
        } else if error != nil {
            reply.finish(nil)
        }
    }
    defer { task.cancel() }
    request.append(buffer)
    request.endAudio()
    return reply.wait(seconds: 45, cancelled: cancelled)
}

@_cdecl("lisani_transcribe")
func transcribe(_ samples: UnsafePointer<Int16>, count: Int, context: UnsafeMutableRawPointer,
                stopped: @convention(c) (UnsafeRawPointer) -> Bool,
                append: @convention(c) (UnsafeMutableRawPointer, Double, Double, UnsafePointer<CChar>) -> Void) -> Bool {
    guard count > 0 else { return false }
    let cancelled = { stopped(context) }
    #if compiler(>=6.2)
    if #available(macOS 26, *), let locale = installedEnglish() {
        guard let buffer = audio(samples, count: count), !cancelled() else { return false }
        let input = AnalyzerInput(buffer: buffer)
        let reply = Reply<[Phrase]>()
        let task = Task.detached {
            reply.finish(try? await analyze(input, locale: locale))
        }
        guard let phrases = reply.wait(seconds: 60, cancelled: cancelled) else {
            task.cancel()
            return false
        }
        for phrase in phrases {
            phrase.text.withCString { append(context, phrase.start, phrase.end, $0) }
        }
        return true
    }
    #endif
    guard SFSpeechRecognizer.authorizationStatus() == .authorized,
          let recognizer = localRecognizer() else { return false }
    // Older recognizers can stop after a minute. Do not submit a truncated answer.
    let limit = 50 * 16000
    let parts = (count + limit - 1) / limit
    let chunk = (count + parts - 1) / parts
    for start in stride(from: 0, to: count, by: chunk) {
        let offset = Double(start) / 16000
        guard !cancelled(), let buffer = audio(samples + start, count: min(chunk, count - start)),
              let phrase = recognize(buffer, using: recognizer, cancelled: cancelled) else { return false }
        phrase.text.withCString { append(context, offset + phrase.start, offset + phrase.end, $0) }
    }
    return true
}
