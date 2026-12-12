# Test a change

Start with the [platform setup](../CONTRIBUTING.md#start-the-app). Pick a case the change should fix and a similar case it should leave alone. Use the smallest test that can tell the difference. Add a [browser journey](https://playwright.dev/docs/best-practices) when the result depends on two controls working together.

## Pick a test

| Change | Where to exercise it | Failure worth reproducing |
| --- | --- | --- |
| Prompt or wording | [Practice tests](../src/practice/feedback.test.ts) and [follow-ups](../src/practice/exercises.test.ts) | “I can’t do Monday. I can do Friday.” The question must leave Monday alone. |
| Audio or storage | [Capture](../src-tauri/src/capture.rs), [studio](../src-tauri/src/studio/tests.rs) and [history](../src-tauri/src/history/tests.rs) | A late permission grant reaches a different practice. One damaged row hides the remaining recordings. |
| Controls or keyboard | [Playwright tests](../tests) in WebKit and Chromium | Start recording while the prompt is queued. Use the recording shortcut during **Redo answer**. |
| Screen layout | [Direction](../tests/direction.spec.ts) and [accessibility](../tests/accessibility.spec.ts) | Try an Arabic answer, a Hebrew note and Latin identifiers. Check focus after scrolling and changing steps. |
| Native bridge | [Native window test](../tests/native-smoke.mjs) with [disposable storage](../src-tauri/src/smoke.rs) | A second webview tries to start capture. A reload leaves a session behind. |
| External transcription | [Local helper test](../scripts/test-provider.mjs) | Count requests before consent and after a provider error. No key or external request is needed. |
| Updates and packaging | [Signature tests](../src-tauri/src/updates/tests.rs) and [Mac ZIP](../scripts/check-app.sh) and [installer checks](../scripts/check-installer.mjs) | Alter the archive, change the version, start a practice or add an unexpected file. |

Run `npm run check` for code, local integrations and repository checks. Run `npm run verify` for those checks plus both browsers, offline transcription and the native window. See [fixture setup](../CONTRIBUTING.md#set-up-the-checks) before the first run. The model download is a separate choice. Security checks refresh advisories with `npm run security`.

## Know what ran

The [browser fixture](../tests/desktop.ts) stands in for the native bridge. It can delay a command, deny permission or interrupt a recording. A browser pass alone says nothing about the microphone or file permissions on a real device.

`npm run test:window` uses a silent sample in a real desktop window. It checks command permissions, a missing model, persistence, deletion and reload. `npm run test:native` also loads the opt-in model and checks the words in synthetic speech. With a default audio output, run `npm run test:playback` to check that a silent sample advances and switching players keeps the new replay active. The speech test reports cold and warm timings for the same clip. Measure [replay and recognition separately](engineering.md#check-a-regression).

For a visual change, inspect the affected screen at 760 × 580 and at the normal window size. Check both appearances, larger text, reduced motion and increased contrast. Follow the focus ring through the entire task. Compare a shortcut’s menu label, [`aria-keyshortcuts`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-keyshortcuts) and actual behavior on each platform. [Automated accessibility checks](https://playwright.dev/docs/accessibility-testing) miss problems a screen reader user can hear. Test the system screen reader and the physical microphone on the [release candidate](releases.md#decide-whether-to-ship).

## Run the desktop job

From a clean commit with [dependencies installed](../CONTRIBUTING.md#set-up-the-checks), run `npm run ci`. It runs the code checks, both browsers, the native window without a model, then packages and inspects the app. Look for a successful package checksum at the end. The job discards its copy. Use [local release packaging](releases.md#prepare-a-candidate) to keep an installer.

The [workflow](../.github/workflows/ci.yml) runs on pushes to main, pull requests, merge groups and manual dispatches **only for public repositories**. [Standard hosted runners](https://docs.github.com/en/billing/concepts/product-billing/github-actions) are free for public code. Private runs skip the job before any runner starts. A skipped job provides no test result. Record the output of the local command in the review.

The matrix builds on Apple silicon, Windows x64 with MSVC and Ubuntu x64. Ubuntu also tests the packaged app for [keyboard access, capture and replay](platforms/linux.md#check-capture-without-a-microphone). The same job checks workflow and shell syntax, secrets and dependency advisories. On machines without a display, use the [Ubuntu instructions](platforms/linux.md#check-the-window). CI has no signing keys, speech downloads, paid provider calls or artifact uploads.

## Change the workflow

Install [ShellCheck](https://www.shellcheck.net/), [actionlint](https://github.com/rhysd/actionlint) and [GitHub’s lockfile tool](https://github.com/github/gh-actions-lock). Run `npm run check:workflow`. The staged hook runs it when a workflow or its lockfile changes.

For an action upgrade, read the upstream release, change the tag and run `gh actions-lock`. Check the repository identity and commit in [actions.lock](../.github/workflows/actions.lock). Run `gh actions-lock --no-fix` with network access to verify the references. The [offline check](../scripts/check-workflow.sh) verifies coverage only. The [lockfile](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles) covers actions. Check the hashes for downloaded tools separately in [ci-tools.sh](../scripts/ci-tools.sh).
