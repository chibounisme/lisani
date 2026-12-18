# Test a change

Start with the [platform setup](../CONTRIBUTING.md#start-the-app). Pick a case the change should fix and a similar case it should leave alone. Use the smallest test that can tell the difference. Add a [browser journey](https://playwright.dev/docs/best-practices) when the result depends on two controls working together.

## Pick a test

| Change | Where to exercise it | Failure worth reproducing |
| --- | --- | --- |
| Review | [Speech estimates](../src/practice/feedback.test.ts) and [review](../tests/review.spec.ts) | Check that a correction clears outdated timings for individual phrases. |
| Whole conversations | [Shared rubric](conversation-review.md), [dialogue coverage](../src-tauri/src/conversation/text/tests/archive.rs), [delivery arithmetic](../src/conversation/benchmark.test.ts) and [Review through Progress](../tests/conversationBenchmark.spec.ts) | Finish seven answers, check six recordings and seven measured answers, then save. Edit an earlier answer in the next attempt. Check that the current AI labels disappear and local timing remains. |
| Answer comparisons | [Shared measures](../src/practice/benchmark.test.ts) and [Review and Progress](../tests/benchmark.spec.ts) | Switch partner languages, then save the earlier answer. Check that its comparison stays in its original language. Delete the earlier match and reopen the summary. |
| Audio or storage | [Capture](../src-tauri/src/capture.rs), [studio](../src-tauri/src/studio/tests.rs) and [history](../src-tauri/src/history/tests.rs) | A late permission grant reaches a different practice. One damaged row hides the remaining recordings. |
| First launch | [Sample and setup](../tests/onboarding.spec.ts), [Settings](../tests/setup.spec.ts) and [native setup](../tests/native-onboarding.mjs) | Skip while microphone permission is pending. A late grant must leave Today open. Reopen setup, change both phrases and verify that only **Start sample call** sends the scene to the local provider fixture. |
| Captions | [Rehearsal](../tests/rehearsal.spec.ts), [microphone](../tests/mic.spec.ts), [live input](../tests/live.spec.ts) and [recovery](../tests/recover.spec.ts) | Stop before words arrive. Deny [speech access](../tests/speech.spec.ts) in setup. Keep the current recording and the speaker’s edits intact. |
| Disconnected practice | [Connectivity](../tests/offline.spec.ts) and [library](../tests/library.spec.ts) | Open an old shortcut, lose connectivity during a turn and reconnect. Check that no request was sent. |
| Input switching | [Microphone](../tests/mic.spec.ts) and [native switch](../src-tauri/src/studio/switch.rs) | Finish while a new device is opening. Deliver its response after another turn begins. |
| Quick breath | [Tray window](../tests/breath.spec.ts) and [guide](../tests/breathGuide.spec.ts) | Pause during the countdown and again mid-breath. Check that the wave and both clocks resume together. |
| Controls or keyboard | [Playwright tests](../tests) in WebKit and Chromium | Release a hold during startup. Check that Esc drops the current take without sending. |
| In-app messages | [Notification tests](../tests/notices.spec.ts) | Retry a failed preference save after leaving Settings. Check that the latest choice survives a reload. |
| Conversation partners | [Setup](../tests/partners.spec.ts), [voice tests](../tests/voiceTest.spec.ts), [turns](../tests/voiceControl.spec.ts), [review](../tests/turnReview.spec.ts) and [switching](../tests/conversation.spec.ts) | Cancel a test, change models and deliver the old reply late. Check that the new conversation stays unchanged. Load an [obsolete selection](../tests/setup.spec.ts) and check that OpenAI stays off. Use fictional keys and local responses. |
| Screen layout and motion | [Design checks](../DESIGN.md#verify-a-change) and [page transitions](../tests/transitions.spec.ts) | Compare the new page with Today. Interrupt a transition, return to the previous step and check focus. |
| Language and accessibility | [Direction](../tests/direction.spec.ts) and [accessibility](../tests/accessibility.spec.ts) | Try an Arabic answer, a Hebrew note and Latin identifiers. Check focus after scrolling and changing steps. |
| Native bridge | [Native window test](../tests/native-smoke.mjs) with [disposable storage](../src-tauri/src/smoke.rs) | A second webview tries to start capture. A reload leaves a session behind. |
| Feedback and keys | [Final turn](../tests/feedback.spec.ts), [key storage](../tests/keyAccess.spec.ts) and [native feedback](../src-tauri/src/conversation/tests/feedback.rs) | Change partners and try to request feedback before answering. Stop waiting and deliver the old reply late. Use fictional keys and local replies. |
| Updates and packaging | [Signature tests](../src-tauri/src/updates/tests.rs) and [Mac ZIP](../scripts/check-app.sh) and [installer checks](../scripts/check-installer.mjs) | Alter the archive, change the version, start a practice or add an unexpected file. |

Run `npm run check` for code, local integrations and repository checks. Run `npm run verify` for those checks plus both browsers, system recognition and both native window checks. See [fixture setup](../CONTRIBUTING.md#set-up-the-checks) before the first run. Security checks refresh advisories with `npm run security`.

## Run Playwright in parallel

Each `npm run e2e` starts Vite on a free local port. In a shared checkout, give each task its own output directory so Playwright only clears that task’s results. For example, run these commands in separate terminals.

```sh
npm run e2e -- --output=.local/playwright/breath tests/breathGuide.spec.ts
npm run e2e -- --output=.local/playwright/offline tests/offline.spec.ts
```

Both runs should start together. Set `DEBUG=pw:webserver` to see the two local URLs.

## Know what ran

The [browser fixture](../tests/desktop.ts) stands in for the native bridge. Use `openDesktop(page, { firstRun: true })` for a fresh profile. By default, the fixture opens Today with existing preferences. It can delay a command, deny permission or interrupt a recording. A browser pass alone says nothing about the microphone or file permissions on a real device.

The native window tests substitute [synthetic input](../src-tauri/src/capture/recording.rs) for a hardware stream and use a fictional partner in a private webview. They open Quick breath, deny recording outside a conversation, switch microphones, reject a late request, discard a turn and confirm that reloading releases capture.

- `npm run test:window` supplies silence with recognition unavailable. Expect an explanation of the missing speech and no submitted audio.
- `npm run test:native` uses a system voice with simulated recognition and a fictional partner. It checks captions, feedback, saving, deletion and transcript approval.
- `npm run test:playback` opens a default output, plays silence and checks ownership when switching players.
- `npm run test:speech` sends a synthetic voice to the installed system recognizer when available. Check the output for a skip if recognition is unavailable. The test never requests permission.

For a visual change, inspect the affected screen at 760 × 580 and at the normal window size. Check both appearances, larger text, reduced motion and increased contrast. Follow the focus ring through the entire task. Compare a shortcut’s menu label, [`aria-keyshortcuts`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-keyshortcuts) and actual behavior on each platform. [Automated accessibility checks](https://playwright.dev/docs/accessibility-testing) miss problems a screen reader user can hear. Test the system screen reader and the physical microphone on the [release candidate](releases.md#decide-whether-to-ship).

## Run the desktop job

From a clean commit with [dependencies installed](../CONTRIBUTING.md#set-up-the-checks), run `npm run ci`. It runs the code checks, both browsers, the native window with simulated silence, then packages and inspects the app. Look for a successful package checksum at the end. The job discards its copy. Use [local release packaging](releases.md#prepare-a-candidate) to keep an installer.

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
