# Lisani · Desktop engineering

**Chosen direction, 12 December 2026.** One desktop application for macOS and Windows. Use [Tauri 2](https://v2.tauri.app/concept/architecture/) to share the React and TypeScript interface while Rust owns native audio, local inference, SQLite and any approved provider requests. Keep these concerns in modules in one repository. The offline path needs no hosted service.

**Trade-off.** Using the [system webview](https://v2.tauri.app/reference/webview-versions/) saves bundling a browser on macOS. It also means testing WebKit and Windows WebView2 separately. Revisit the stack if native capture, accessibility or latency fails on either system after profiling. The sequence below is proposed. No builds or hardware tests have run.

## 1. Record and replay one take

Show one bundled prompt. Let the speaker start recording, choose **Done speaking**, replay the take and discard it. Keep the take in memory. Never end a turn on silence. Show recording status only once capture starts. Check that stopping, closing the window or losing the device releases the microphone.

Give the main webview only the commands needed for that flow. [Tauri combines permissions across matching capabilities](https://v2.tauri.app/security/capabilities/) and allows all windows to invoke registered app commands by default. Generate individual permissions with [`AppManifest::commands`](https://docs.rs/tauri-build/latest/tauri_build/struct.AppManifest.html#method.commands) and explicitly list enabled capabilities. Test that an unauthorized webview cannot start capture.

Have Rust own devices and recordings. [Validate requests at the IPC boundary](https://v2.tauri.app/security/#trust-boundaries). Accept a take ID, reject stale IDs and invalid state changes, and keep arbitrary file paths, SQL and shell execution out of the interface. Set a restrictive [content security policy](https://v2.tauri.app/security/csp/) allowing bundled assets and required IPC. Leave remote content without native permissions.

Evaluate [CPAL](https://docs.rs/cpal/0.18.2/cpal/), which typically delivers audio on a high-priority thread. Choose a supported input format and handle disconnects through the [stream error callback](https://docs.rs/cpal/0.18.2/cpal/traits/trait.DeviceTrait.html). Copy frames into a preallocated, nonblocking [ring buffer](https://docs.rs/rtrb/latest/rtrb/). Keep [allocation, locks, logging and file access](https://files.portaudio.com/docs/v19-doxydocs/writing_a_callback.html) outside the audio callback. Have a worker handle conversion. If frames are lost, mark the take incomplete and offer a retry. Never interpret missing frames as a pause.

## 2. Add local analysis without delaying controls

Keep raw audio in Rust. Run analysis on a worker. Use [Tauri events](https://v2.tauri.app/develop/calling-frontend/) for occasional non-sensitive progress updates and a channel if ordered streaming becomes necessary. Return private results directly to the requesting webview. Identify each take and version text-derived results by transcript revision. Cancel work on discard and ignore late results after a correction.

Start with one replayable speech interval. Add transcription and one answer-dependent follow-up next. Keep timing independent of the transcript. Prefer reviewed local questions with a fallback when the match is uncertain. Validate every quoted phrase against the current text and every playback range against captured frames. Keep model output as data and give it no authority to run commands, save a take or send a request.

Compare [ONNX Runtime](https://onnxruntime.ai/docs/performance/tune-performance/threading.html) and specialist native runtimes on the same examples. Measure CPU contention before running multiple models concurrently. Check [quantized models](https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html) for lost negation, changed dates, missed quiet starts and alignment errors as well as speed. [Candidate models and limits](research.md#local-speech-models-worth-comparing)

Enable [strict TypeScript](https://www.typescriptlang.org/tsconfig/strict.html). Model recording, review and interruption as [distinct states checked exhaustively](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#exhaustiveness-checking). Start capture from a [user action](https://react.dev/learn/you-might-not-need-an-effect). [Clean up subscriptions](https://react.dev/reference/react/useEffect) on unmount. Keep stop, replay and typing immediate. If profiling shows lag during corrections, [defer rendering](https://react.dev/reference/react/useDeferredValue) the analysis panel and hide invalidated advice immediately.

Bundle the first prompt, fonts, model and supporting files. Resolve [Tauri resources](https://v2.tauri.app/develop/resources/) from Rust. Record the model revision, checksum and redistribution terms. A missing or damaged model should leave replay available. Never send a failed local request to a provider. If external review is added, preview the exact selection and destination and require confirmation for each send.

## 3. Save only what the speaker chooses

Introduce SQLite with local progress. Store minimal measures separately from optional recordings and text. Use [bound parameters](https://www.sqlite.org/c3ref/bind_blob.html), enable and verify [foreign keys per connection](https://www.sqlite.org/foreignkeys.html), and group related edits in a [transaction](https://www.sqlite.org/lang_transaction.html). Test an interrupted save and a migration from the previous release. If audio lives in separate files, test recovery from a crash between deleting a file and updating its row.

Keep audio and transcripts out of logs. After discard and restart, inspect temporary files and [SQLite journals](https://www.sqlite.org/wal.html) for leftover content. Explain what deletion removes. Even [secure deletion](https://www.sqlite.org/pragma.html#pragma_secure_delete) can leave traces in full-text indexes. Standard SQLite provides no [database encryption](https://www.sqlite.org/see/doc/trunk/www/readme.wiki).

## Desktop experience and performance

Keep standard window controls, system fonts and [platform menus](https://v2.tauri.app/learn/window-menu/). On macOS, check the [menu bar](https://developer.apple.com/design/human-interface-guidelines/the-menu-bar), Command shortcuts and [VoiceOver](https://developer.apple.com/documentation/accessibility/performing-accessibility-testing-for-your-app). On Windows, check [title bar behavior](https://learn.microsoft.com/en-us/windows/apps/design/basics/titlebar-design), snapping, Ctrl shortcuts, mixed display scaling, high contrast and [Narrator](https://learn.microsoft.com/en-us/windows/apps/design/accessibility/accessibility-testing).

Try each [practice state](product.md#first-screen-design-to-try) using just the keyboard. Check [visible focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) after a denied permission, a transcript correction and a retry. [Announce recording changes](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html) once. Keep level meters silent to assistive technology. Check [reduced motion](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) and large text in both themes.

**Proposed budgets** for a release build on an 8 GB computer using CPU inference without a dedicated GPU. These are design targets. Identify representative hardware on both systems before accepting a result.

| Measure | Target |
| --- | --- |
| Complete offline installer including default models and Windows runtime where needed | Under 1 GB per platform |
| Cold launch to an actionable Today screen | Under 3 seconds |
| Stop to replay | Playback available before any analysis finishes, with no model dependency |
| Done speaking to a relevant follow-up on a typical 30-second answer | Under 3 seconds |
| Done speaking to detailed feedback on a 60-second answer | Under 10 seconds |

Report cold and warm runs separately, with sample count, median, slowest run, peak memory, OS, CPU, webview and model versions. Time button feedback, first captured sample and first audible playback independently. Resize and move the window while recording, then verify that no frames were lost. Measure fallback questions separately so they cannot hide a slow adaptive path.

## Check each change and release

From the first step, pin the [Rust toolchain](https://rust-lang.github.io/rustup/overrides.html) and Node version. Commit both dependency lockfiles. Have CI reject any build that needs to rewrite [`Cargo.lock`](https://doc.rust-lang.org/cargo/commands/cargo-build.html#manifest-options) or the frontend lockfile. [Tauri recommends matching](https://v2.tauri.app/develop/updating-dependencies/) the minor versions of `@tauri-apps/api` and `tauri` and matching each plugin pair exactly. Review dependency changes separately from changes to speech analysis.

When executable checks exist, run them on macOS and Windows. Follow [GitHub’s workflow security guidance](https://docs.github.com/en/actions/reference/security/secure-use). Default to read-only contents, pin external actions by full commit SHA and isolate signing credentials from pull request builds. Keep private speech out of logs, test artifacts and crash reports.

| Where | What to verify |
| --- | --- |
| Automated checks on both systems | Type-check the UI. Test Rust with synthetic samples for silence, missing frames and cancellation. Use [mock IPC](https://v2.tauri.app/develop/tests/mocking/) to test denied access and stale results. Mocks bypass Rust and the real webview. |
| Running app on both systems | Exercise the full keyboard flow with [embedded WebdriverIO](https://v2.tauri.app/develop/tests/webdriver/). Standalone `tauri-driver` lacks macOS support. Exclude [test plugins](https://webdriver.io/docs/desktop-testing/tauri/plugin-setup) from release builds. |
| Packaged macOS app | Check [the microphone purpose string](https://developer.apple.com/documentation/bundleresources/requesting-authorization-for-media-capture-on-macos) and [audio input entitlement](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.device.audio-input). For direct downloads, [sign and notarize](https://v2.tauri.app/distribute/sign/macos/), then [staple the ticket](https://developer.apple.com/documentation/security/customizing-the-notarization-workflow) for offline verification. |
| Packaged Windows app | Include [offline WebView2 setup](https://v2.tauri.app/distribute/windows-installer/#offline-installer). [Sign, timestamp and verify](https://learn.microsoft.com/en-us/windows/win32/seccrypto/signtool) the executable and installer. Test recovery when [desktop microphone access](https://support.microsoft.com/en-us/windows/privacy/turn-on-app-permissions-for-your-microphone-in-windows) is off. |

On clean machines, install offline and complete a session with a real microphone. Deny access, retry, unplug a headset mid-take and listen for gaps. Repeat online and check for outbound traffic in local mode, including first launch, voice playback and error recovery. Attribute traffic to the app, webview, [runtime updater](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) or OS. Investigate any connection before claiming a network-free session.
