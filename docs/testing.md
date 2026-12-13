# Test a change

Start with the [platform setup](../CONTRIBUTING.md#start-the-app). Pick a case the change should fix and a similar case it should leave alone. Use the smallest test that can tell the difference. Add a [browser journey](https://playwright.dev/docs/best-practices) when the result depends on two controls working together.

## Pick a test

| Change | Where to exercise it | Failure worth reproducing |
| --- | --- | --- |
| Prompt or wording | [Practice tests](../src/practice/feedback.test.ts) and [follow-ups](../src/practice/exercises.test.ts) | “I can’t do Monday. I can do Friday.” The question must leave Monday alone. |
| Audio or storage | [Capture](../src-tauri/src/capture.rs), [studio](../src-tauri/src/studio/tests.rs) and [history](../src-tauri/src/history/tests.rs) | A late permission grant reaches a different practice. One damaged row hides the remaining recordings. |
| Setup or captions | [Setup](../tests/setup.spec.ts), [microphone](../tests/mic.spec.ts), [live input](../tests/live.spec.ts) and [recovery](../tests/recover.spec.ts) | Stop before words arrive. Install English during the follow-up. Keep the current recording and the speaker’s edits intact. |
| Reading | [Alignment](../src/drills/alignment.test.ts) and [reading](../tests/reading.spec.ts) | Pause on a line. Skip a word, restart, then correct the final transcript while it loads. The draft edit must survive and the word count must clear. |
| Guided practice | [Drills](../tests/drills.spec.ts) and [turns](../tests/drillHandoffs.spec.ts) | Replace a turn after a listener check. End a test before a delayed signal check finishes. |
| Dictation and tray | [Shortcut](../tests/dictation.spec.ts), [live insertion](../tests/liveInsertion.spec.ts), [indicator](../tests/indicator.spec.ts), [review](../tests/dictationReview.spec.ts) and [Quick breath](../tests/breath.spec.ts) | Release a hold during startup. Change fields before the final transcript. Cancel while a draft is visible. |
| Controls or keyboard | [Playwright tests](../tests) in WebKit and Chromium | Start recording while the prompt is queued. Use the recording shortcut during **Discard and redo**. |
| In-app messages | [Notification tests](../tests/notices.spec.ts) | Finish a download during voice playback. Retry a failed download after leaving Settings. Dismiss a message with the keyboard. |
| Conversation partners | [Setup](../tests/partners.spec.ts), [voice tests](../tests/voiceTest.spec.ts), [turns](../tests/voiceControl.spec.ts), [review](../tests/turnReview.spec.ts) and [switching](../tests/conversation.spec.ts) | Cancel a test, change partner and deliver the old reply late. Check that another provider never receives it. Use fictional keys and local responses. |
| Screen layout | [Direction](../tests/direction.spec.ts) and [accessibility](../tests/accessibility.spec.ts) | Try an Arabic answer, a Hebrew note and Latin identifiers. Check focus after scrolling and changing steps. |
| Native bridge | [Native window test](../tests/native-smoke.mjs) with [disposable storage](../src-tauri/src/smoke.rs) | A second webview tries to start capture. A reload leaves a session behind. |
| Optional OpenAI requests | [Consent](../tests/coach.spec.ts), [key storage](../tests/keyAccess.spec.ts), [response checks](../src-tauri/src/openai/tests.rs) and [local helper](../scripts/test-provider.mjs) | Cancel before sending. Replace a key during a request. Reject a partial quote or a changed negative. Use fake replies and no paid calls. |
| Updates and packaging | [Signature tests](../src-tauri/src/updates/tests.rs) and [Mac ZIP](../scripts/check-app.sh) and [installer checks](../scripts/check-installer.mjs) | Alter the archive, change the version, start a practice or add an unexpected file. |

Run `npm run check` for code, local integrations and repository checks. Run `npm run verify` for those checks plus both browsers, offline transcription and the native window. See [fixture setup](../CONTRIBUTING.md#set-up-the-checks) before the first run. The model download is a separate choice. Security checks refresh advisories with `npm run security`.

## Know what ran

The [browser fixture](../tests/desktop.ts) stands in for the native bridge. It can delay a command, deny permission or interrupt a recording. A browser pass alone says nothing about the microphone or file permissions on a real device.

The native window tests substitute [synthetic input](../src-tauri/src/capture/recording.rs) for a hardware stream. Both go through **Test microphone**, the native dictation action, cancellation, a new take and **Listen back**. On macOS the main window hides before dictation starts. With the model installed, the indicator must show the microphone signal without any dictated words. The fixture ends on the last audible frame because the test supplies the whole recording at once. Cancel and Stop must clear the indicator without waiting for the main window. The action bypasses the physical keyboard. On macOS the [in-memory text view](../src-tauri/src/selection/smoke.rs) checks corrections, a changed selection and cancellation. It cannot verify another app’s Accessibility permissions. The tests also check capabilities, secondary windows, persistence, deletion and reload.

- `npm run test:window` supplies silence with no model. Expect an explanation of the missing speech.
- `npm run test:native` uses the downloaded test model and an operating system voice. Check for “Thursday” in the sample transcript, during the read-along and in the completed take.
- On macOS, `npm run test:native -- --idle` leaves the main window hidden for 330 seconds. The test triggers dictation and checks the signal in the indicator and “Thursday” in the native recognizer before it queries the main window again. Bringing it forward while the test waits invalidates the result.
- On macOS with Rex in `/Applications` and a signed Codex CLI, `npm run test:rex` starts a disposable local server and an empty profile with a loopback provider. It checks two updates before Stop and a single unsent sentence. A second pane with a lookalike process must stay empty. Check [real focus and permissions](platforms/macos.md#try-live-dictation) separately.
- `npm run test:playback` opens a default output, plays silence and checks ownership when switching players.
- `npm run test:speech` runs the speech samples one at a time. Check that live words survive a long pause, cancellation leaves the final transcript available and the date stays correct.
- For the optional [local voice trial](../src-tauri/src/conversation/tests.rs), set `LISANI_VOICE_TRIAL_DIR` to an absolute test directory and `LISANI_TEST_WAV` to a synthetic mono 16 kHz, 16-bit PCM WAV. Run `cargo test --manifest-path src-tauri/Cargo.toml --locked conversation::tests::local_voice_trial -- --exact --ignored --nocapture`. The first run downloads about 1.4 GB. Check the five audio replies, time to first audio data and day changes. Playback latency is outside this timer.
- With the same voice directory, `npm run test:native` [cancels and retries a muted sample](../tests/native-voice.mjs), submits synthetic speech in practice and opens the review. `npm run test:window` checks that silence stays local.
- `npm run test:speech -- --timing --release` measures [replay and recognition separately](engineering.md#check-a-regression) on a repeated 30-second sample. It also sends shorter fragments in real time through the native buffer, checks the first two words, the first settled phrase, silence and a fifteen-second gap. The timings exclude microphone startup and verification in the destination app. Report the processor, model, cold start, median and 95th percentile. Device latency and painting the words on screen are outside the timer.

For a visual change, inspect the affected screen at 760 × 580 and at the normal window size. Check both appearances, larger text, reduced motion and increased contrast. Follow the focus ring through the entire task. Compare a shortcut’s menu label, [`aria-keyshortcuts`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-keyshortcuts) and actual behavior on each platform. [Automated accessibility checks](https://playwright.dev/docs/accessibility-testing) miss problems a screen reader user can hear. Test the system screen reader and the physical microphone on the [release candidate](releases.md#decide-whether-to-ship).

## Run the desktop job

From a clean commit with [dependencies installed](../CONTRIBUTING.md#set-up-the-checks), run `npm run ci`. It runs the code checks, both browsers, the native window without a model, then packages and inspects the app. Look for a successful package checksum at the end. The job discards its copy. Use [local release packaging](releases.md#prepare-a-candidate) to keep an installer.

The [workflow](../.github/workflows/ci.yml) runs on pushes to main, pull requests, merge groups and manual dispatches in both public and private repositories. Private runs count toward the repository owner’s [GitHub Actions allowance](https://docs.github.com/en/billing/concepts/product-billing/github-actions). Usage beyond the allowance can incur charges.

On a pull request, compare **Desktop checks** on the latest commit with the [expected tests](#check-which-tests-a-pull-request-runs). Check all three platforms for each selected browser or native job. A skipped job provides no test result. Record local checks separately in **Verification**, including the commit from `git rev-parse HEAD`, the platform and any checks you skipped.

The workflow runs lint, type checks and selected unit tests once on Ubuntu. After they pass, the browser, native and security jobs can run in parallel. If a browser test fails, rerun the matching browser job without rebuilding its installer. The security job checks the workflow, shell scripts, secrets and dependency advisories.

The browser and native jobs each cover Apple silicon, Windows x64 with MSVC and Ubuntu x64. Browser tests use WebKit and Chromium on each host. Native checks exercise the window and inspect the package. Ubuntu also tests the packaged app for [keyboard access, capture and replay](platforms/linux.md#check-capture-without-a-microphone). On machines without a display, use the [Ubuntu instructions](platforms/linux.md#check-the-window). CI has no signing keys, speech downloads, paid provider calls or artifact uploads.

### Check which tests a pull request runs

Run `node scripts/ci-scope.mjs origin/main` on the committed branch. The [selector](../scripts/ci-scope.mjs) compares HEAD with the common ancestor of the base and the branch. A commit hash in `unit` or `browsers` selects tests affected since that commit. Uncommitted edits are excluded.

| Changed files | Tests in addition to shared checks |
| --- | --- |
| Guides and documentation images | None |
| Unit tests or browser specs | Vitest or Playwright runs the affected tests. A shared browser fixture runs all journeys. |
| App TypeScript | Related unit tests, all browser journeys, native window and package |
| Styles or the HTML entry point | All browser journeys, native window and package |
| Rust source or native fixtures | Rust checks, update signatures, native window and package |

Changes combine. Local and hosted runs use the worker count in [playwright.config.ts](../playwright.config.ts). The browser tests load the app through Vite, so Playwright cannot trace app imports to individual journeys.

Shared configuration, dependencies, scripts, unknown paths, renames, deletions and an unavailable or empty diff select the full suite. Pushes to main, merge groups, manual runs and local `npm run ci` also run the full suite.

## Change the workflow

Install [ShellCheck](https://www.shellcheck.net/), [actionlint](https://github.com/rhysd/actionlint) and [GitHub’s lockfile tool](https://github.com/github/gh-actions-lock). Run `npm run check:workflow` to test the selector, lint the workflow and shell scripts, and check the lockfile. The staged hook runs it when a workflow or its lockfile changes.

For an action upgrade, read the upstream release, change the tag and run `gh actions-lock`. Check the repository identity and commit in [actions.lock](../.github/workflows/actions.lock). Run `gh actions-lock --no-fix` with network access to verify the references. The [offline check](../scripts/check-workflow.sh) verifies coverage only. The [lockfile](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles) covers actions. Check the hashes for downloaded tools separately in [ci-tools.sh](../scripts/ci-tools.sh).
