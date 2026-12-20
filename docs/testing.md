# Test a change

Start with the [platform setup](../CONTRIBUTING.md#start-the-app). Pick a case the change should fix and a similar case it should leave alone. Use the smallest test that can tell the difference. Add a [browser journey](https://playwright.dev/docs/best-practices) when the result depends on two controls working together.

## Pick a test

| Change | Where to exercise it | Failure worth reproducing |
| --- | --- | --- |
| GPT-Live | [Local transport](../tests/liveTransport.spec.ts), [fragment timing](../src/live/timeline.test.ts) and [checkpoint cases](../src/live/checkpoints.test.ts) | Shift the simulated server clock, drop a frame and deliver the same quote twice. Confirm the replay point or the decision to withhold it. |
| Review | [Speech estimates](../src/practice/feedback.test.ts) and [review](../tests/review.spec.ts) | Check that a correction clears outdated timings for individual phrases. |
| Whole conversations | [Shared rubric](conversation-review.md), [dialogue coverage](../src-tauri/src/conversation/tests.rs), [delivery arithmetic](../src/conversation/benchmark.test.ts) and [Review through Progress](../tests/conversationBenchmark.spec.ts) | Finish seven answers, check six recordings and seven measured answers, then save. Edit an earlier answer in the next attempt. Check that the current AI labels disappear and local timing remains. |
| Answer comparisons | [Shared measures](../src/practice/benchmark.test.ts) and [Review and Progress](../tests/benchmark.spec.ts) | Switch partner languages, then save the earlier answer. Check that its comparison stays in its original language. Delete the earlier match and reopen the summary. |
| Progress | [Overview](../tests/runOverview.spec.ts) and [history](../tests/history.spec.ts) | Save a conversation with two answers. The overview should count one practice and two measured answers, even if you keep one recording. Mix in an unreadable entry. Check the measurement coverage, delete a practice and check the totals and keyboard focus. |
| Saved feedback | [Reopening a review](../tests/savedReview.spec.ts) and [native review](../tests/native-partner.mjs) | Compare a summary alone with a separate save using **Keep the scene, partner and feedback**. Only the entry with the scene should identify the partner. Keep the recording and unedited answer text together. Check that each available phrase plays its own range. Repeat with corrected text and verify that the phrase links disappear. Open **Replay moments** and select a gap to hear that part of the chosen answer. |
| Usage | [Totals](../src/usage/totals.test.ts), [Usage and Progress](../tests/usage.spec.ts), [native window](../tests/native-usage.mjs) and [storage](../src-tauri/src/history/usage/tests.rs) | After connecting, interrupt a session and verify the initial 15-second voice estimate survives a reload. End another session normally. Its final estimate should reflect session duration and time sending video in a single row, even after **Finish without saving**. Clearing usage keeps saved practices. |
| Audio or storage | [Capture](../src-tauri/src/capture.rs), [studio](../src-tauri/src/studio/tests.rs) and [history](../src-tauri/src/history/tests.rs) | A late permission grant reaches a different practice. One damaged row hides the remaining recordings. |
| First launch | [Welcome and profile](../tests/welcome.spec.ts), [microphone and draft](../tests/onboarding.spec.ts), [navigation and restart](../tests/setup.spec.ts) and [profile storage](../src-tauri/src/onboarding.rs) | Enter just a name. Go back during a microphone prompt. A late grant must leave the key step open. Try **Finish setup** with the optional answer blank, then with a draft on a fresh profile. **Today** should show whatever you entered. Check that no recording or conversation started and that reloading clears the draft. |
| First key | [Native setup](../tests/native-onboarding.mjs), [credential tests](../src-tauri/src/openai/keys/tests.rs) and [window permissions](../tests/native-access.mjs) | Try blank and malformed keys, a failed save and a locked credential store. Check that the masked field clears on submit, including on failure. **Continue** should advance directly to the microphone after a successful save or restore. Verify that `save_onboarding_key` refuses replacements, calls after setup and calls from the untrusted webview. |
| Personal rehearsal | [Today](../tests/today.spec.ts), [scene checks](../tests/rehearsal.spec.ts) and [native partner checks](../tests/native-partner.mjs) | Write a draft and choose **Review scene**. Try leaving **Conversation partner** blank, then enter two names. Both should block starting. Enter one role, try **Set up AI partner** with OpenAI off and press Esc. Check that the scene stays intact and unsent until **Start conversation**. |
| Natural conversation | [Hands-free calls](../tests/handsFree.spec.ts), [microphone controls](../tests/voiceControl.spec.ts) and [local transport](../tests/liveTransport.spec.ts) | Check that a fresh profile starts listening after the opening question and resumes after each reply. Expect no send button or silence countdown. Check that muting, losing focus, going offline and opening settings stop capture. Cancel the hang-up prompt and check that the microphone stays muted. Stall the input and reach the two-minute limit separately. Each should mute the microphone. |
| Capture consent | [Camera access](../tests/speech.spec.ts), [live input](../tests/live.spec.ts) and [native frames](../src-tauri/src/camera/tests.rs) | Start without a camera prompt. Deny access and check that audio remains available. Toggle the camera while listening. Check that a fresh take starts and the discarded partial take stays out of replay and feedback. Check that a new conversation starts with the camera off. |
| Disconnected practice | [Connectivity](../tests/offline.spec.ts) and [retired commands](../tests/library.spec.ts) | Try a retired shortcut with an unsent draft. Check that the draft survives and no request starts. Disconnect during live listening. Check that capture stops and that the app never resends earlier audio. |
| Input switching | [Microphone](../tests/mic.spec.ts) and [native switch](../src-tauri/src/studio/switch.rs) | Choose another input while listening and check that live capture stops. During a manual audio take, finish while another input is opening and deliver its response late. Check that switching is disabled during a manual camera take. |
| Quick breath | [Full page](../tests/breathPage.spec.ts), [tray shortcut](../tests/breath.spec.ts), [guide](../tests/breathGuide.spec.ts) and [ring animation](../tests/breathMorph.spec.ts) | Open the guide from the wind icon and the tray. Press Esc as the ring opens to cancel. Restart and check that the wave is ready when the first inhale starts. The first number should stay visible for a full second. Pause, resume and stop. Check that the draft and focus return. With reduced motion, expect a still wave. |
| Controls or keyboard | [Playwright tests](../tests) in WebKit and Chromium | Check that the microphone shortcut toggles mute during Natural conversation. Esc should mute live input. During a manual reply it should discard the take without sending it. Release a hold during startup. |
| In-app messages | [Notification tests](../tests/notices.spec.ts) | Retry a failed preference save after leaving Settings. Check that the latest choice survives a reload. |
| Conversation partners | [Setup](../tests/partners.spec.ts), [voice tests](../tests/voiceTest.spec.ts), [turns](../tests/voiceControl.spec.ts), [review](../tests/turnReview.spec.ts) and [switching](../tests/conversation.spec.ts) | Cancel a test, change voices and deliver the old reply late. Check that the new conversation stays unchanged. Load an [obsolete selection](../tests/setup.spec.ts) and check that OpenAI stays off. Use fictional keys and local responses. |
| Screen layout and motion | [Design checks](../DESIGN.md#verify-a-change), [setup layout](../tests/languageLayout.spec.ts) and [page transitions](../tests/transitions.spec.ts) | Switch between English and Arabic at larger text sizes. Keep at least 16px between the logo and the setup question, including during motion. Interrupt a transition, return to the previous step and check focus. |
| App language | [Switching](../tests/language.spec.ts), [layout](../tests/languageLayout.spec.ts), [Arabic calls](../tests/arabicConversation.spec.ts) and [review](../tests/arabicReview.spec.ts) | Switch languages with the text buttons on each setup step. Check that the profile stays filled and the key stays masked. Switch again in Settings. Check the right-hand sidebar, digits 0–9 and a mixed-script draft. Reload to check the language and partner. |
| Language and accessibility | [Direction](../tests/direction.spec.ts) and [accessibility](../tests/accessibility.spec.ts) | Try an Arabic answer, a Hebrew note and Latin identifiers. Check focus after scrolling and changing steps. |
| Native bridge | [Window permissions](../tests/native-access.mjs) and [native smoke test](../tests/native-smoke.mjs) with [disposable storage](../src-tauri/src/smoke.rs) | Verify that the untrusted webview cannot request camera access, start capture or read a take. During capture, the tray’s Quick Breath shortcut should only reveal the main window. Reloading it must release the session. |
| Feedback and keys | [Final turn](../tests/feedback.spec.ts), [key storage](../tests/keyAccess.spec.ts) and [native feedback](../src-tauri/src/conversation/feedback/tests.rs) | After a completed exchange, select **Hang up** or press Esc. Cancel and check that the call stays open without a feedback request. Repeat and confirm. Expect one request. Try Esc while recording, interrupting a reply, ending offline and ending before answering a new partner. None should request feedback. Choose **Stop waiting** and deliver a late reply. Replay must remain available. Use fictional keys and local replies. |
| Updates and packaging | [Signature tests](../src-tauri/src/updates/tests.rs) and [Mac ZIP](../scripts/check-app.sh) and [installer checks](../scripts/check-installer.mjs) | Alter the archive, change the version, start a practice or add an unexpected file. |

See [fixture setup](../CONTRIBUTING.md#set-up-the-checks) before the first run. Run `npm run check` for code, local integrations and repository checks. [`npm run verify`](../scripts/check.sh) adds both browsers, both native window checks and a [synthetic speech check](#know-what-ran). Run `npm run security` to refresh advisories and scan for secrets.

## Check documentation

Run `npm run check:docs` from the repository root. The [checker](../scripts/check-docs.mjs) reads Markdown, including nested agent instructions, optional skills and [GitHub templates](../.github/pull_request_template.md). It also scans `.mdc`, `.cursorrules`, `.windsurfrules` and `.rules` files. The [regression tests](../scripts/test-docs.mjs) use temporary files.

- Follow a local link to its file and heading. Keep [Contributing](../CONTRIBUTING.md) accessible from the README and each guide under `docs/` reachable from the README or [AGENTS.md](../AGENTS.md).
- Check each skill’s directory name, description, instructions and link from AGENTS.md. Check documented npm tasks and commands that call scripts directly.
- Compare [bold interface labels](../CONTRIBUTING.md#write-for-the-next-reader) with the TypeScript source. A match only confirms that the words occur somewhere. Verify the control in the right screen and state.

The command names guides that link directly to tracked files changed since `HEAD`. For example, editing [the capture callback](../src-tauri/src/capture.rs) should flag [engineering](engineering.md#follow-a-recording). The [pre-commit hook](../.githooks/pre-commit) checks only the staged snapshot. Review indirect effects, screenshots, external sources and any harness configuration separately.

### Refresh the README screenshot

After [setting up Playwright](../CONTRIBUTING.md#set-up-the-checks), run the [README walkthroughs](../tests/readme.spec.ts). The first enters a fictional request for more time and names a manager as the partner. It uses a simulated microphone, key and partner. The offline test chooses **Finish setup**, then starts and stops Quick breath without opening a conversation.

```sh
npm run e2e -- --project=webkit --output=.local/playwright/readme tests/readme.spec.ts
```

Open `today.jpg` and `recorder.jpg` in the `readme-README-personal-*` folder under `.local/playwright/readme`. Check the draft and **Review scene** against the [practice guide](product.md#start-an-ai-conversation) and [Today image](assets/today.jpg). Check that the partner’s question, input selector, signal and full control row fit the 760 × 580 window. Check the microphone state against the selected mode. Only a manual recording should show the **Send reply** paper plane. If the view has changed, replace [the screenshot](assets/recorder.jpg) and check the [README](../README.md) text and image description together. The test never overwrites the published image.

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
| `npm run test:window` | [Native window](../tests/native-smoke.mjs) with synthetic silence and simulated camera frames | Look for **Nothing sent** after a silent manual turn. Switch to Arabic and check that the [tray shortcut](../src-tauri/src/smoke/breath.rs) opens Quick breath in the main window. |
| `npm run test:native` | Native window with a synthetic voice, generated frame samples and a [simulated GPT-Live connection](../tests/native-live.mjs) | Check the reply, review and saved feedback. Confirm that deleting history removes saved entries. Opt into camera sharing in the next conversation and check that reloading closes capture. |
| `npm run test:speech` | A synthetic voice through the [capture and timing pipeline](../src-tauri/src/capture/tests.rs) | Expect one passing test. It checks that the speech is usable, the duration is preserved and no camera frames are added. |
| `npm run test:playback` | Silent sample on the [default audio output](../src-tauri/src/studio/tests.rs) | Stopping the previous player leaves the new one playing. |

The [simulated partner](../tests/native-live.mjs) can play a fictional turn even on a test runner without media APIs. Its substitute audio clock follows the sample length. The native window checks also take Today offline, open Quick breath, return with Esc and restore the scene editor after reconnecting.

The [local WebRTC test](../tests/liveTransport.spec.ts) runs without the simulated peer or media substitutes. Chromium and macOS WebKit check that the [local peer](../tests/localPeer.ts) receives silence and no video before the opening reply. Both check the generated tone. When H.264 is available, the test turns on the camera, checks video packets and replays a possible visual block. Linux WebKit checks negotiation and cancellation. When Windows WebKit lacks Web Audio, the test requires a clear error, no offer and a return to setup. These checks cannot establish provider access or detection accuracy. Use the [evaluation plan](research.md#how-to-test-a-change) to evaluate the model separately.

Both native window checks exercise Tauri command permissions with [synthetic input](../src-tauri/src/capture/recording.rs) and a fictional partner. They check that navigation is disabled until setup finishes, reject missing, malformed and stale keys and confirm that the fictional key and profile stay out of web storage. They verify that setup leaves Usage empty, reject a missing partner or two names in the window and at the native boundary, then start a conversation with one person. They switch inputs, discard a turn and confirm that reloading releases capture.

Test microphone access and denial separately on the target device. On [macOS](platforms/macos.md#check-the-window), check camera grants, refusals and the recording indicator with a physical camera. Report whether you used a physical microphone, a [virtual audio device](platforms/linux.md#check-capture-without-a-microphone) or simulated input. Identify virtual displays and cross-builds.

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
