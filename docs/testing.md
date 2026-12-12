# Test a change

Start with the [Mac setup](../CONTRIBUTING.md#run-it-on-a-mac). Pick a case the change should fix and a similar case it should leave alone. Use the smallest test that can tell the difference. Add a [browser journey](https://playwright.dev/docs/best-practices) when the result depends on two controls working together.

## Pick a test

| Change | Where to exercise it | Failure worth reproducing |
| --- | --- | --- |
| Prompt or wording | [Practice tests](../src/practice/feedback.test.ts) and [follow-ups](../src/practice/exercises.test.ts) | “I can’t do Monday. I can do Friday.” The question must leave Monday alone. |
| Audio or storage | [Capture](../src-tauri/src/capture.rs), [studio](../src-tauri/src/studio/tests.rs) and [history](../src-tauri/src/history/tests.rs) | A late permission grant reaches a different practice. One damaged row hides the remaining recordings. |
| Controls or keyboard | [Playwright tests](../tests) in WebKit and Chromium | Start recording while the prompt is queued. Press ⌘ Return during **Redo answer**. |
| Screen layout | [Direction](../tests/direction.spec.ts) and [accessibility](../tests/accessibility.spec.ts) | Try an Arabic answer, a Hebrew note and Latin identifiers. Check focus after scrolling and changing steps. |
| Native bridge | [Mac window test](../tests/native-smoke.mjs) with [disposable storage](../src-tauri/src/smoke.rs) | A second webview tries to start capture. A reload leaves a session behind. |
| External transcription | [Local socket test](../scripts/test-provider.mjs) | Count requests before consent and after a provider error. No key or external request is needed. |
| Updates and packaging | [Signature tests](../src-tauri/src/updates/tests.rs) and [bundle check](../scripts/check-app.sh) | Alter the archive, change the version, start a practice or add an unexpected file. |

Run `npm run check` for code, local integrations and repository checks. Run `npm run verify` for those checks plus both browsers, offline transcription and the native window. See [fixture setup](../CONTRIBUTING.md#set-up-the-checks) before the first run. The model download is a separate choice. Security checks refresh advisories with `npm run security`.

## Know what ran

The [browser fixture](../tests/desktop.ts) stands in for the native bridge. It can delay a command, deny permission or interrupt a recording. A browser pass alone says nothing about the Mac’s microphone or file permissions.

The native test uses a synthetic recording and a real WebKit window. It checks permissions, model loading, transcript content, persistence and cleanup. The speech test reports cold and warm timings for the same clip. Measure [replay and recognition separately](engineering.md#check-a-regression).

For a visual change, inspect the affected screen at 760 × 580 and at the normal window size. Check both appearances, larger text, reduced motion and increased contrast. Follow the focus ring through the entire task. [Automated accessibility checks](https://playwright.dev/docs/accessibility-testing) miss problems a screen reader user can hear. Test VoiceOver and the physical microphone on the [release candidate](releases.md#decide-whether-to-ship).
