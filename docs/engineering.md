# Inside Lisani

[App.tsx](../src/shell/App.tsx) switches between Today, Practice, Progress, Usage and Settings. [Tauri 2](https://v2.tauri.app/concept/architecture/) hosts React in the [system webview](https://v2.tauri.app/reference/webview-versions/). The webview gets a take ID, duration and waveform peaks. Rust keeps the samples.

## First launch and microphone access

[Onboarding](../src/onboarding/Onboarding.tsx) guides the speaker through OpenAI setup and microphone access before they choose a situation and goal. **Start sample call** opens an AI conversation with the selected scene. Changing either phrase makes no request and leaves the Today draft untouched. Completing or skipping setup updates [preferences](../src/preferences.ts). Existing preferences without a first-run flag open Today.

[Microphone setup](../src/ui/MicrophoneSetup.tsx) requests permission on macOS without opening a stream. On Windows and Linux, **Check microphone** briefly opens the selected input. [Sample call setup](../src/onboarding/useCallInput.ts) checks it again before the call. Neither check saves or sends audio. The [native commands](../src-tauri/src/studio/input.rs) open a fixed microphone settings page on macOS and Windows. Returning to Lisani refreshes the checks without starting a conversation.

The [Today draft](../src/shell/App.tsx) contains one description. [Prepared scenes](../src/conversation/scenes.ts) and the sample call also supply a listener and goal. Editing the sample in [Review scene](../src/conversation/ChangePartner.tsx) replaces all three fields with the new description. [Native validation](../src-tauri/src/conversation/setup.rs) accepts only these two scene formats. Review keeps the scene with each answer in memory and leaves it out of saved summaries.

From Today or Practice, [Rehearsal](../src/conversation/Rehearsal.tsx) checks that the selected input is available. On macOS, pending, denied or restricted access also blocks the opening request. On Windows and Linux, the app can only confirm access when recording starts. If microphone setup opens, **Done** returns to the scene. The speaker must [start again](../tests/mic.spec.ts) to send it.

## Follow a recording

1. [Recorder](../src/ui/Recorder.tsx) starts capture on a click or the recording shortcut. [AVFoundation](../src-tauri/src/capture/permission.rs) checks microphone access on macOS. The [recorder](../src-tauri/src/capture/recording.rs) opens the selected device with [CPAL](https://github.com/RustAudio/cpal) through Core Audio, WASAPI or ALSA. A recording requires an active conversation. If permission is denied, the speaker can grant access and retry or end the conversation.
2. The [capture callback](../src-tauri/src/capture.rs) mixes channels to mono, writes into a [ring buffer](https://docs.rs/rtrb/latest/rtrb/) and updates the level meter. A worker drains the buffer. The [monitor](../src-tauri/src/capture/monitor.rs) keeps up to twelve seconds of audio for captions. Off the callback, the [spectrum](../src-tauri/src/capture/spectrum.rs) measures 25 frequency bands per 20 ms frame using [reusable FFT buffers](https://docs.rs/realfft/latest/realfft/trait.RealToComplex.html#tymethod.process_with_scratch). Only the latest levels reach the bars. Clipping still uses the original input. Keep [allocation, locks, logging and file access](https://files.portaudio.com/docs/v19-doxydocs/writing_a_callback.html) off the callback. Missing frames for three seconds, dropped samples or a recording exceeding 67,108,864 input samples flag an interruption. Silence still produces frames.
3. [Live input](../src/ui/LiveInput.tsx) polls the meter about 30 times a second, independently of [draft words](../src-tauri/src/speech/preview.rs). A caption request waits for the previous one to return. Preview and review use the [same speech test](research.md#what-the-microphone-measures). Two drafts can agree and still be wrong.
   [Microphone changes](../src-tauri/src/studio/switch.rs) start a second input while the original is still active. Studio checks the recording ID before accepting the new stream. A failed switch leaves the previous microphone in place. Stop and discard release both streams. A successful switch starts a new caption draft and keeps the earlier audio for the final take.
4. [Studio](../src-tauri/src/studio.rs) stops capture and returns a [16 kHz take](../src-tauri/src/audio.rs). Playback can start before analysis finishes. Discarding a take cancels local analysis. [The input handler](../src-tauri/src/studio/input.rs) checks that the same practice is open before starting the stream. Closing or reloading the window releases the microphone.
5. [Delivery](../src-tauri/src/delivery.rs) checks the signal and locates speech. [Speech recognition](../src-tauri/src/speech.rs) passes the captured audio to an installed English recognizer on a worker. A pending final transcript takes priority over previews. The app never downloads a speech model or sends audio to a remote transcription service.
6. [useAnswers](../src/practice/useAnswers.ts) matches results by take ID. A speaker correction takes precedence over late transcripts. [Partner feedback](../src-tauri/src/conversation/feedback.rs) uses the conversation before it closes. A correction in Review clears the assessment for every answer in that conversation. [Conversation totals](../src/conversation/benchmark.ts) include only completed exchanges. Lisani carries forward the counts and durations when older clips expire.

[Replay](../src-tauri/src/studio/playback.rs) uses the system default output. If it fails to open, try other formats on the same device. Avoid [Rodio’s automatic device fallback](https://github.com/RustAudio/rodio/blob/v0.23.0/src/stream.rs). A private recording could otherwise play through another speaker. The operating system controls the route when a device disconnects.

## Quick breath

The [Quick breath button](../src/breath/BreathLauncher.tsx) on Today and Practice opens a full page. The [transition](../src/styles/breath-launcher.css) pairs the background waves with the guide and contracts the whole page on exit. Keep the [wave](../src/breath/BreathWave.tsx) mounted but hidden during the [countdown](../src/styles/breath-countdown.css). The [guide clock](../src/breath/useGuide.ts) starts the wave and controls on the first inhale and keeps motion and color in sync after a pause or a hidden window. Reduced motion keeps the wave still.

The [tray](../src-tauri/src/tray.rs) opens a [Quick breath window](../src-tauri/src/breath.rs) without starting an audio session. During capture, the tray reveals the main window instead. Quick breath has no microphone, history or provider permissions.

[Connectivity changes](../src/ui/useOnline.ts) update Today, Practice and conversation controls. When the system reports a disconnect, keep drafts and leave submission to the speaker. A connected device can still fail to reach a provider. [Conversation state](../src/conversation/useConversation.ts) handles errors without retrying a paid turn.

## Desktop configuration

[Tauri merges](https://v2.tauri.app/develop/configuration-files/) the [shared configuration](../src-tauri/tauri.conf.json) with one platform file. Arrays replace their common value. Keep the window, security policy and shared resources in the common file. Check the resulting bundle after changing a target.

| Host | Platform file | Native data folder |
| --- | --- | --- |
| macOS | [Application bundle](../src-tauri/tauri.macos.conf.json) | `~/Library/Application Support/app.lisani.desktop/` |
| Windows | [Per-user installer](../src-tauri/tauri.windows.conf.json) | `%LOCALAPPDATA%\app.lisani.desktop` |
| Linux | [Debian package](../src-tauri/tauri.linux.conf.json) | `$XDG_DATA_HOME/app.lisani.desktop/`, normally [under `~/.local/share`](https://specifications.freedesktop.org/basedir/latest/) |

[The host](../src-tauri/src/main.rs) tells the [interface](../src/platform.ts) whether to reserve space for Mac window controls. Browser identification can be misleading in WebKit. Change [menu accelerators](../src-tauri/src/menu.rs), [labels](../src/shell/Shortcuts.tsx) and [keyboard tests](../tests/platform.spec.ts) together.

Edit the lām (ل) and eight-point star in [scripts/icons.mjs](../scripts/icons.mjs), then run `npm run icons`. This rebuilds the desktop icons, the in-app logo and the Mac menu bar template. The template uses its alpha channel for the outline. Keep the letter upright in both reading directions.

On Mac, [window materials](../src-tauri/src/material.rs) use [Tauri’s native effects](https://v2.tauri.app/reference/config/#windoweffectsconfig). Keep controls legible over both light and dark backgrounds. Reduce Transparency and Increase Contrast switch to solid surfaces. Check the [material guidance](https://developer.apple.com/design/human-interface-guidelines/materials) before applying another layer.

## Local files

The paths below are relative to the native data folder.

| Path | Contents | How to remove it |
| --- | --- | --- |
| `Models/ggml-base.en.bin` | A download left by an earlier version. Lisani no longer uses this file. | Quit Lisani and delete just this file to reclaim 148 MB. |
| `Practice/history.sqlite3` | The [history store](../src-tauri/src/history.rs) writes one answer summary and any chosen WAV, text and note in one insert. A completed answer can include a [versioned conversation summary](../src-tauri/src/history/records/conversation.rs) with totals, measurement coverage, comparison settings and the three optional AI labels. The store rejects AI explanations, turn references and unknown fields in the summary. [Comparisons](research.md#compare-answers-across-conversations) use the summary alone. The optional partner language accepts only the four supported choices. | **Progress → Clear history** deletes saved practices. |
| `Practice/history.sqlite3` | A separate [usage table](../src-tauri/src/history/usage.rs) keeps a local session ID, timestamp, model, reply type, answer duration, reported token counts and estimated USD cost for each completed reply. | **Usage → Clear usage → Delete usage** deletes all usage rows. |

The system webview stores [preferences](../src/preferences.ts) separately. Lisani doesn’t encrypt the database itself. SQLite [secure deletion](https://www.sqlite.org/pragma.html#pragma_secure_delete) is enabled. Deleting a row cannot remove copies in system backups. Keep the database and its [journal files](https://www.sqlite.org/wal.html) out of bug reports.

## Boundaries

Declare native commands in [build.rs](../src-tauri/build.rs) and [main.rs](../src-tauri/src/main.rs). The [main capability](../src-tauri/capabilities/main.json) names the local webview and grants each operation explicitly. [Tauri combines permissions across matching capabilities](https://v2.tauri.app/security/capabilities/). The [breath window](../src-tauri/capabilities/breath.json) can only finish a break. Avoid wildcard grants. Rust validates IDs and time ranges, chooses file paths and fixes the network destinations.

- [Speech availability](../src/settings/useSpeech.ts) checks for on-device English recognition. Only **Allow English speech recognition** requests permission. GPT-6 Luna requires recognition before setup can finish. A refusal keeps Realtime models available.
- [Use OpenAI](voice-providers.md) is off by default. A masked operating system prompt passes the key to [native code](../src-tauri/src/openai/credentials.rs). The main webview gets only the key’s status and revision. Lisani uses one [OpenAI entry](../src-tauri/src/openai/keys.rs) in [macOS Keychain](https://developer.apple.com/documentation/security/searching-for-keychain-items), [Windows Credential Manager](https://learn.microsoft.com/windows/win32/api/wincred/nf-wincred-credreadw) or the [Linux Secret Service](https://gnome.pages.gitlab.gnome.org/libsecret/func.password_search_sync.html). [Saved keys](voice-providers.md#change-or-remove-a-key) checks for the entry without activating it. Changing the key invalidates outstanding requests.
- A [conversation](../src-tauri/src/conversation.rs) accepts an opening, the ID of the current recording from its own practice or a final feedback request. Rust checks that the recording passed speech analysis. Realtime models receive the audio. For GPT-6 Luna, Rust keeps the final transcript with the recording and sends those words when the speaker approves. The webview cannot supply replacement words. Changing models closes the connection and starts with the scene alone.
- [Ending a call](../src/conversation/useConversation.ts) between turns requests feedback once if the speaker is online and has a completed exchange with the current partner. Native code checks [dialogue coverage](conversation-review.md#preserve-the-complete-exchange), applies the shared rubric, validates the reply before display and closes the session. Switching partners, stopping a reply or ending offline skips that request. **Stop waiting** closes the session and ignores late feedback.
- **Check for updates** uses GitHub in a build with an update key. The [updater](../src-tauri/src/updates.rs) accepts stable, newer versions and checks the archive location. Tauri verifies the signature and signed version before installation. See [Releases](releases.md).

## Check a regression

Use the [native desktop test](../tests/native-smoke.mjs) for command permissions, the system webview and storage. The [test harness](../src-tauri/src/smoke.rs) uses temporary directories, a private webview, synthetic input and [simulated recognition](../src-tauri/src/speech.rs). Release builds reject the `smoke` feature. To exercise the installed recognizer, run the [separate speech check](testing.md#know-what-ran).

For a delay, measure the time from the stop square to replay separately from transcription. Time the same recording twice with a fresh process. Report the clip length, OS, processor, system recognizer and both timings. For dropped audio, check the capture worker while resizing the window and changing input devices. A successful synthetic test can’t verify hardware.

## Language and direction

Lisani’s interface and written exercises are in English. A speaker can use Arabic in a rehearsal, keep an English menu and use the system’s regional number format. English transcription stays off for voice conversations in other languages.

- Use [stable identifiers](../src/conversation/scenes.ts) for conversation scenes. Keep labels and complete phrases in [messages](../src/i18n/messages.ts). Give translators a complete [message with its variables](https://www.w3.org/International/articles/composite-messages/) so they can reorder a name, number or unit.
- Format dates, amounts and durations at the display boundary with [Intl](../src/i18n/format.ts). Store numbers in their original units. Never parse a translated label to recover a setting.
- Set [`lang` and `dir`](https://www.w3.org/International/questions/qa-html-dir) together on the document for a translated interface. Use `dir="auto"` on text fields and answers. Wrap a name or quotation inside a sentence with [`bdi`](https://www.w3.org/International/articles/inline-bidi-markup/). A recording’s playhead and elapsed time advance together from the left.
- Use [logical CSS properties](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Logical_properties_and_values) for spacing and alignment. Mirror navigation arrows. Check the title bar against the native window controls on each platform. Try [long labels and right-to-left layouts](https://developer.apple.com/documentation/xcode/previewing-localizations/) at the minimum window size.

To add a display language, cover the controls, dialogs, accessible names, native menus, permission descriptions and errors. Fall back to the bundled English messages for an unavailable locale. Translating the interface does not qualify a speech model or an English rule for a new language. Evaluate each with [paired examples](research.md#how-to-test-a-change). The [direction tests](../tests/direction.spec.ts) exercise layout and reading order with mixed scripts.
