import Foundation

extension Workspace {
    func begin(_ call: PracticeCall) {
        guard !locked else { return }
        title = call.title
        message = nil
        phase = .connecting
        let session = LiveSession()
        session.tipsEnabled = preferences.liveTips
        session.onEndRequested = { [weak self] in self?.finish() }
        live = session
        camera = CallCamera()
        operation = Task {
            do {
                let key = try await credentials.value()
                try Task.checkCancellation()
                try await session.start(call: call, key: key, microphone: preferences.microphone)
                try Task.checkCancellation()
                phase = .calling
            } catch {
                await session.abort()
                if !Task.isCancelled { message = error.localizedDescription }
                phase = .browsing
            }
        }
    }

    func finish() {
        guard phase == .calling else { return }
        phase = .saving
        message = live.failure
        operation = Task {
            async let frames = camera.finish()
            var result = await live.stop()
            let duration = result.call.durationMs
            result.media.frames = await frames.filter { $0.atMs <= duration }
            live = LiveSession()
            camera = CallCamera()
            let entry = CallRecord(call: result.call, media: result.media, usage: result.usage)
            await saveRecording(entry)
        }
    }

    func saveRecording(_ entry: CallRecord) async {
        phase = .saving
        do {
            try await archive.save(entry.call, media: entry.media, usage: entry.usage)
            pending = nil
            await analyze(entry, model: preferences.reviewer, includeVideo: preferences.includeVideo)
        } catch {
            pending = entry
            message = "The call is still in memory. \(error.localizedDescription)"
            phase = .unsaved
        }
    }

    func retrySave() {
        guard phase == .unsaved, let pending else { return }
        phase = .saving
        message = nil
        operation = Task { await saveRecording(pending) }
    }

    func reviewAgain(model: Reviewer, includeVideo: Bool) {
        guard !locked, let record else { return }
        phase = .reviewing
        message = nil
        operation = Task { await analyze(record, model: model, includeVideo: includeVideo) }
    }

    private func analyze(_ entry: CallRecord, model: Reviewer, includeVideo: Bool) async {
        phase = .reviewing
        var key: String?
        var keyIssue: String?
        if connected && !Task.isCancelled {
            do {
                key = try await credentials.value()
            } catch {
                keyIssue = error.localizedDescription
            }
        }
        var result = await ReviewEngine.review(
            call: entry.call, media: entry.media, key: key, model: model.rawValue,
            includeVideo: model == .astra && includeVideo
        )
        if let keyIssue { result.review.issue = keyIssue }
        var updated = entry.call
        if entry.call.review != nil, let issue = result.review.issue {
            message = "\(issue) Kept the previous review."
        } else {
            updated.review = result.review
        }
        do {
            try await archive.save(updated, usage: result.usage)
        } catch {
            message = "Your call is saved. The latest review couldn’t be saved."
        }
        record = CallRecord(call: updated, media: entry.media)
        await refresh()
        phase = .browsing
    }
}
