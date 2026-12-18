# Test a change

Start with the [platform setup](../CONTRIBUTING.md#start-the-app). Pick a case the change should fix and a similar case it should leave alone. Use the smallest test that can tell the difference. Add a [browser journey](https://playwright.dev/docs/best-practices) when the result depends on two controls working together.

## Pick a test

| Change | Where to exercise it | Failure worth reproducing |
| --- | --- | --- |
| Review | [Speech estimates](../src/practice/feedback.test.ts) and [review](../tests/review.spec.ts) | Check that a correction clears outdated timings for individual phrases. |
| Whole conversations | [Shared rubric](conversation-review.md), [dialogue coverage](../src-tauri/src/conversation/text/tests/archive.rs), [delivery arithmetic](../src/conversation/benchmark.test.ts) and [Review through Progress](../tests/conversationBenchmark.spec.ts) | Finish seven answers, check six recordings and seven measured answers, then save. Edit an earlier answer in the next attempt. Check that the current AI labels disappear and local timing remains. |
| Answer comparisons | [Shared measures](../src/practice/benchmark.test.ts) and [Review and Progress](../tests/benchmark.spec.ts) | Switch partner languages, then save the earlier answer. Check that its comparison stays in its original language. Delete the earlier match and reopen the summary. |
| Usage | [Totals](../src/usage/totals.test.ts), [Usage and Progress](../tests/usage.spec.ts), [native window](../tests/native-usage.mjs) and [storage](../src-tauri/src/history/usage/tests.rs) | Choose **Finish without saving** and reload. Completed replies still count in Usage. A late reply after **Stop waiting** adds no estimate. Clearing usage keeps saved practices. |
| Audio or storage | [Capture](../src-tauri/src/capture.rs), [studio](../src-tauri/src/studio/tests.rs) and [history](../src-tauri/src/history/tests.rs) | A late permission grant reaches a different practice. One damaged row hides the remaining recordings. |
| First launch | [Welcome and profile](../tests/welcome.spec.ts), [first call](../tests/onboarding.spec.ts) and [navigation and restart](../tests/setup.spec.ts) | Try Esc, menu commands and an old `firstRun: false` preference. Go back during a microphone prompt. A late grant must leave the key step open. Back and Esc should stop at the profile. Test both microphone screen actions on separate fresh profiles. Only **Start call** should send the fixed introduction to the local provider fixture. Check that the scene excludes profile data. |
| First key | [Native setup](../tests/native-onboarding.mjs), [credential tests](../src-tauri/src/openai/keys/tests.rs) and [window permissions](../tests/native-access.mjs) | Try blank and malformed keys, a failed save and a locked credential store. Check that the masked field clears on submit, including on failure. **Continue** should advance directly to the microphone after a successful save or restore. Verify that `save_onboarding_key` refuses replacements, calls after setup and calls from the untrusted webview. |
| Personal rehearsal | [Today](../tests/today.spec.ts) and [scene changes](../tests/rehearsal.spec.ts) | Write a draft, change the model in **Settings → Providers** and return to **Today**. The draft should stay unsent. With OpenAI off, choose **Start rehearsing** and press Esc in **Providers**. Focus should return to the same draft. |
| Captions | [Rehearsal](../tests/rehearsal.spec.ts), [microphone](../tests/mic.spec.ts), [live input](../tests/live.spec.ts) and [recovery](../tests/recover.spec.ts) | Stop before words arrive. Deny [speech access](../tests/speech.spec.ts) in setup. Keep the current recording and the speaker’s edits intact. |
| Disconnected practice | [Connectivity](../tests/offline.spec.ts) and [library](../tests/library.spec.ts) | Open an old shortcut, lose connectivity during a turn and reconnect. Check that no request was sent. |
| Input switching | [Microphone](../tests/mic.spec.ts) and [native switch](../src-tauri/src/studio/switch.rs) | Finish while a new device is opening. Deliver its response after another turn begins. |
| Quick breath | [Full page](../tests/breathPage.spec.ts), [tray shortcut](../tests/breath.spec.ts), [guide](../tests/breathGuide.spec.ts) and [ring animation](../tests/breathMorph.spec.ts) | Open the guide from the wind icon and the tray. Press Esc as the ring opens to cancel. Restart and check that the wave is ready when the first inhale starts. The first number should stay visible for a full second. Pause, resume and stop. Check that the draft and focus return. With reduced motion, expect a still wave. |
| Controls or keyboard | [Playwright tests](../tests) in WebKit and Chromium | Release a hold during startup. Check that Esc drops the current take without sending. |
| In-app messages | [Notification tests](../tests/notices.spec.ts) | Retry a failed preference save after leaving Settings. Check that the latest choice survives a reload. |
| Conversation partners | [Setup](../tests/partners.spec.ts), [voice tests](../tests/voiceTest.spec.ts), [turns](../tests/voiceControl.spec.ts), [review](../tests/turnReview.spec.ts) and [switching](../tests/conversation.spec.ts) | Cancel a test, change models and deliver the old reply late. Check that the new conversation stays unchanged. Load an [obsolete selection](../tests/setup.spec.ts) and check that OpenAI stays off. Use fictional keys and local responses. |
| Screen layout and motion | [Design checks](../DESIGN.md#verify-a-change) and [page transitions](../tests/transitions.spec.ts) | Compare the new page with Today. Interrupt a transition, return to the previous step and check focus. |
| App language | [Switching](../tests/language.spec.ts), [layout](../tests/languageLayout.spec.ts), [Arabic calls](../tests/arabicConversation.spec.ts) and [review](../tests/arabicReview.spec.ts) | Switch languages with the text buttons on each setup step. Check that the profile stays filled and the key stays masked. Switch again in Settings. Check the right-hand sidebar, digits 0–9 and a mixed-script draft. Reload to check the language and partner. |
| Language and accessibility | [Direction](../tests/direction.spec.ts) and [accessibility](../tests/accessibility.spec.ts) | Try an Arabic answer, a Hebrew note and Latin identifiers. Check focus after scrolling and changing steps. |
| Native bridge | [Window permissions](../tests/native-access.mjs) and [native smoke test](../tests/native-smoke.mjs) with [disposable storage](../src-tauri/src/smoke.rs) | Verify that the untrusted webview cannot start capture. During capture, the tray’s Quick Breath shortcut should only reveal the main window. Reloading it must release the session. |
| Feedback and keys | [Final turn](../tests/feedback.spec.ts), [key storage](../tests/keyAccess.spec.ts) and [native feedback](../src-tauri/src/conversation/tests/feedback.rs) | After a completed exchange, **End conversation** or Esc between turns should request feedback once. Try Esc while recording, ending offline and ending before answering a new partner. None should request feedback. Choose **Stop waiting** and deliver a late reply. Replay must remain available. Use fictional keys and local replies. |
| Updates and packaging | [Signature tests](../src-tauri/src/updates/tests.rs) and [Mac ZIP](../scripts/check-app.sh) and [installer checks](../scripts/check-installer.mjs) | Alter the archive, change the version, start a practice or add an unexpected file. |

See [fixture setup](../CONTRIBUTING.md#set-up-the-checks) before the first run. Run `npm run check` for code, local integrations and repository checks. [`npm run verify`](../scripts/check.sh) adds both browsers, both native window checks and a [speech check](#know-what-ran) that can skip system recognition. Run `npm run security` to refresh advisories and scan for secrets.

## Check documentation

Run `npm run check:docs` from the repository root. The [checker](../scripts/check-docs.mjs) reads Markdown, including nested agent instructions, [skills](../.agents/skills) and [GitHub templates](../.github/pull_request_template.md). It also scans `.mdc`, `.cursorrules`, `.windsurfrules` and `.rules` files. The [regression tests](../scripts/test-docs.mjs) use temporary files.

- Follow a local link to its file and heading. Keep [Contributing](../CONTRIBUTING.md) accessible from the README and each guide under `docs/` reachable from the README or [AGENTS.md](../AGENTS.md).
- Check each skill’s directory name, description, instructions and link from AGENTS.md. Check documented npm tasks and commands that call scripts directly.
- Compare [bold interface labels](../CONTRIBUTING.md#write-for-the-next-reader) with the TypeScript source. A match only confirms that the words occur somewhere. Verify the control in the right screen and state.

The command names guides that link directly to tracked files changed since `HEAD`. For example, editing [the capture callback](../src-tauri/src/capture.rs) should flag [engineering](engineering.md#follow-a-recording). The [pre-commit hook](../.githooks/pre-commit) checks only the staged snapshot. Review indirect effects, screenshots, external sources and any harness configuration separately.

### Refresh the README screenshot

After [setting up Playwright](../CONTRIBUTING.md#set-up-the-checks), run the [README walkthroughs](../tests/readme.spec.ts). They use a fictional profile and appointment with a simulated microphone, key and partner. The offline test chooses **Finish setup**, then starts and stops Quick breath without making a call.

```sh
npm run e2e -- --project=webkit --output=.local/playwright/readme tests/readme.spec.ts
```

Open `recorder.jpg` in the **Practice call** results folder under `.local/playwright/readme`. Check that the appointment prompt, live words, signal and stop square fit the full 760 × 580 window. If the view has changed, replace [the screenshot](assets/recorder.jpg) and check the [README](../README.md) text and image description together. The test never overwrites the published image.

## Run Playwright in parallel

Each `npm run e2e` starts Vite on a free local port. In a shared checkout, give each task its own output directory so Playwright only clears that task’s results. For example, run these commands in separate terminals.

```sh
npm run e2e -- --output=.local/playwright/breath tests/breath*.spec.ts
npm run e2e -- --output=.local/playwright/offline tests/offline.spec.ts
```

Both runs should start together. Set `DEBUG=pw:webserver` to see the two local URLs.

## Know what ran

| Command | What it exercises | What to check |
| --- | --- | --- |
| `npm run e2e` | WebKit and Chromium with a [simulated native bridge](../tests/desktop.ts) | The fixture can delay a command, deny permission or interrupt a recording. Use `openDesktop(page, { firstRun: true })` for Welcome and `introduce(page)` to enter a fictional profile. The default fixture simulates completed setup and opens Today. |
| `npm run test:window` | [Native window](../tests/native-smoke.mjs) with synthetic silence and recognition unavailable | Look for **Nothing sent** after a silent turn. Switch to Arabic and check that the [tray shortcut](../src-tauri/src/smoke/breath.rs) opens Quick breath in the main window. |
| `npm run test:native` | Native window with a synthetic voice and [simulated recognition](../src-tauri/src/speech.rs) | Check captions, transcript approval, feedback, saving and deletion. |
| `npm run test:speech` | Synthetic voice and the [installed recognizer](../src-tauri/src/capture/tests/captions.rs) when available | Look for `System recognition passed`. If you see `Skipped system recognition`, report the skip even if the test passes. The test never requests permission. |
| `npm run test:playback` | Silent sample on the [default audio output](../src-tauri/src/studio/tests.rs) | Stopping the previous player leaves the new one playing. |

Both native window checks exercise Tauri command permissions with [synthetic input](../src-tauri/src/capture/recording.rs) and a fictional partner. They check that navigation is disabled until setup finishes, reject missing, malformed and stale keys and confirm that the fictional key and profile stay out of web storage. They switch inputs, discard a turn and confirm that reloading releases capture. Test microphone access and denial separately on the target device. Report whether you used a physical microphone, a [virtual audio device](platforms/linux.md#check-capture-without-a-microphone) or simulated input. Identify virtual displays and cross-builds.

For a visual change, inspect the affected screen at 760 × 580 and at the normal window size. Check both appearances, larger text, reduced motion and increased contrast. Follow the focus ring through the entire task. Compare a shortcut’s menu label, [`aria-keyshortcuts`](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-keyshortcuts) and actual behavior on each platform. [Automated accessibility checks](https://playwright.dev/docs/accessibility-testing) miss problems a screen reader user can hear. Test the system screen reader and the physical microphone on the [release candidate](releases.md#decide-whether-to-ship).

## Run the desktop job

Keep hosted jobs disabled for private repositories. Run `npm run ci` locally from a clean commit with [dependencies installed](../CONTRIBUTING.md#set-up-the-checks). It runs the code checks, both browsers and the native window with simulated silence, then packages and inspects the app. Look for a successful package checksum at the end. The job discards its copy. Use [local release packaging](releases.md#prepare-a-candidate) to keep an installer.

In the [pull request](../.github/pull_request_template.md), record local results under **Verification**. Include the commit from `git rev-parse HEAD`, OS, architecture, input and skipped checks.

### Read hosted results

The [workflow](../.github/workflows/ci.yml) declares triggers for pushes to main, pull requests, merge groups and manual dispatches. It has no repository visibility check. Verify the status of hosted runs in the repository settings.

When hosted checks run, compare **Desktop checks** on the latest commit with the [expected tests](#check-which-tests-a-pull-request-runs). Check all three platforms for each selected browser or native job. A skipped job provides no test result. Report hosted results separately from local checks.

The workflow runs lint, type checks and selected unit tests once on Ubuntu. After they pass, the browser, native and security jobs can run in parallel. If a browser test fails, rerun the matching browser job without rebuilding its installer. The security job checks the workflow, shell scripts, secrets and dependency advisories.

The browser and native jobs each cover Apple silicon, Windows x64 with MSVC and Ubuntu x64. Browser tests use WebKit and Chromium on each host. Native checks exercise the window and inspect the package. Ubuntu also tests the packaged app for [keyboard access, capture and replay](platforms/linux.md#check-capture-without-a-microphone). On machines without a display, use the [Ubuntu instructions](platforms/linux.md#check-the-window). [Signature tests](../scripts/test-update.sh) generate temporary keys. CI uses no release credentials, downloads no speech models, makes no paid provider calls and uploads no artifacts.

### Check which tests a pull request runs

Run `node scripts/ci-scope.mjs origin/main` on the committed branch. The [selector](../scripts/ci-scope.mjs) compares HEAD with the common ancestor of the base and the branch. A commit hash in `unit` or `browsers` selects tests affected since that commit. Uncommitted edits are excluded.

| Changed files | Tests in addition to shared checks |
| --- | --- |
| Additions or edits to `README.md`, `AGENTS.md`, `CONTRIBUTING.md` or Markdown, PNG, JPG and SVG files under `docs/` | None |
| Unit tests or browser specs | Vitest or Playwright runs the affected tests. A shared browser fixture runs all journeys. |
| App TypeScript | Related unit tests, all browser journeys, native window and package |
| Styles or the HTML entry point | All browser journeys, native window and package |
| Rust source or native fixtures | Rust checks, update signatures, native window and package |

Changes combine. Local and hosted runs use the worker count in [playwright.config.ts](../playwright.config.ts). The browser tests load the app through Vite, so Playwright cannot trace app imports to individual journeys.

Shared configuration, dependencies, scripts, unknown paths, renames, deletions and an unavailable or empty diff select the full suite. Pushes to main, merge groups, manual runs and local `npm run ci` also run the full suite.

## Change the workflow

Install [ShellCheck](https://www.shellcheck.net/), [actionlint](https://github.com/rhysd/actionlint) and [GitHub’s lockfile tool](https://github.com/github/gh-actions-lock). Run `npm run check:workflow` to test the selector, lint the workflow and shell scripts, and check the lockfile. The staged hook runs it when a workflow or its lockfile changes.

For an action upgrade, read the upstream release, change the tag and run `gh actions-lock`. Check the repository identity and commit in [actions.lock](../.github/workflows/actions.lock). Run `gh actions-lock --no-fix` with network access to verify the references. The [offline check](../scripts/check-workflow.sh) verifies coverage only. The [lockfile](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles) covers actions. Check the hashes for downloaded tools separately in [ci-tools.sh](../scripts/ci-tools.sh).
