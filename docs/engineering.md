# Inside Lisani

[App.tsx](../src/shell/App.tsx) switches between Today, Practice, Progress and Settings. Dictation runs over the current page and leaves it in place. [Tauri 2](https://v2.tauri.app/concept/architecture/) hosts React in the [system webview](https://v2.tauri.app/reference/webview-versions/). The webview gets a take ID, duration and waveform peaks. Rust keeps the samples.

## Follow a recording

1. [Recorder](../src/ui/Recorder.tsx) starts capture on a click or the recording shortcut. [AVFoundation](../src-tauri/src/capture/permission.rs) checks microphone access on macOS. The [recorder](../src-tauri/src/capture/recording.rs) opens the selected device with [CPAL](https://github.com/RustAudio/cpal) through Core Audio, WASAPI or ALSA. If permission is denied, the speaker can still answer without recording.
2. The [capture callback](../src-tauri/src/capture.rs) mixes channels to mono, writes into a [ring buffer](https://docs.rs/rtrb/latest/rtrb/) and updates the level meter. A worker drains the buffer. The [monitor](../src-tauri/src/capture/monitor.rs) keeps up to twelve seconds of audio for captions. Off the callback, the [spectrum](../src-tauri/src/capture/spectrum.rs) measures 25 frequency bands per 20 ms frame using [reusable FFT buffers](https://docs.rs/realfft/latest/realfft/trait.RealToComplex.html#tymethod.process_with_scratch). Only the latest levels reach the bars. Clipping still uses the original input. Keep [allocation, locks, logging and file access](https://files.portaudio.com/docs/v19-doxydocs/writing_a_callback.html) off the callback. Missing frames for three seconds, dropped samples or a recording exceeding 67,108,864 input samples flag an interruption. Silence still produces frames.
3. [Live input](../src/ui/LiveInput.tsx) polls the meter about 30 times a second, independently of [draft words](../src-tauri/src/speech/preview.rs). A caption request waits for the previous one to return. Preview and review use the [same speech test](research.md#what-the-microphone-measures). Two drafts can agree and still be wrong. Follow-ups use the final transcript or the speaker’s own text. Only [external dictation](#dictation-and-the-tray) can write drafts into another app.
4. [Studio](../src-tauri/src/studio.rs) stops capture and returns a [16 kHz take](../src-tauri/src/audio.rs). Playback can start before analysis finishes. Discarding a take cancels local analysis. [The input handler](../src-tauri/src/studio/input.rs) checks that the same practice is open before starting the stream. Closing or reloading the window releases the microphone.
5. [Delivery](../src-tauri/src/delivery.rs) checks the signal and locates speech. [Transcription](../src-tauri/src/speech.rs) runs on a worker when the speaking language is English and the signal is usable. The recognizer reuses its model. A pending final decode takes priority over previews.
6. [useAnswers](../src/practice/useAnswers.ts) matches results by take ID. Installing the model can resume a pending take. A correction takes precedence over late transcripts, and the prompt stays fixed during an answer. [Follow-ups](../src/practice/followUp.ts) use the selected text. [Coaching](../src/openai/Coach.tsx) requires a separate preview and approval.

[Replay](../src-tauri/src/studio/playback.rs) uses the system default output. If it fails to open, try other formats on the same device. Avoid [Rodio’s automatic device fallback](https://github.com/RustAudio/rodio/blob/v0.23.0/src/stream.rs). A private recording could otherwise play through another speaker. The operating system controls the route when a device disconnects.

## Dictation and the tray

The [tray](../src-tauri/src/tray.rs) opens a small [Quick breath window](../src-tauri/src/breath.rs) without starting a session. An exercise request goes back to the main window. A request leaves an existing practice intact.

A [shortcut](../src-tauri/src/shortcut.rs) or tray action begins [dictation](../src-tauri/src/dictation.rs) only after the user enables it. On Mac, capture the destination before looking up window geometry. Discard it if focus changes during that lookup. The [indicator](../src-tauri/src/indicator.rs) follows the original window and receives the microphone levels, phase, writing mode, clipping flag and appearance. It has no transcript access.

The indicator must be visible before recording. Start permission expires four seconds after the gesture, including time spent in a permission prompt. [Native controls](../src-tauri/src/dictation/controls.rs) close the input before asking the main window for final text. Releasing a hold during startup cancels the request. A destroyed indicator cancels capture. The [watchdog](../src-tauri/src/indicator/presentation.rs) checks renderer polls independently of sound. On macOS 14 and newer Lisani [requests background event delivery](https://v2.tauri.app/reference/config/#backgroundthrottling) for the hidden main window. Check it with the [idle test](testing.md#know-what-ran).

With **Review my delivery** enabled, a successful insertion can leave one recording in [native memory](../src-tauri/src/studio/dictation_review.rs) for two minutes. Opening the review transfers it to the active session. A new session, opt-out or expiry discards the pending review. Copy mode opens the result immediately. Dictation never enters practice history.

The [writer](../src-tauri/src/dictation/output.rs) accepts a live caption only if both the shortcut registration and the current request allow it. It checks the recording ID, skips duplicate or busy revisions and revokes pending previews at Stop. Cancel can remove a draft only while the destination still matches.

- [Editable fields](../src-tauri/src/selection/draft.rs) require a single empty caret. Read back only the draft’s UTF-16 range. Confirm the field, selection and old words before replacing a changed suffix. Search fields wait for Stop. If a live pass fails, a verified field can still accept the final transcript. Leave unverified text alone and offer the speaker a copy.
- [Rex](../src-tauri/src/selection/rex.rs) exposes a terminal pane. Automation identifies the local session. Recheck the signed foreground process, pane, paste mode and [settled words](../src-tauri/src/selection/prefix.rs) before sending a paste event over standard input. Send only new words. Hold a trailing number and recent punctuation while the recognizer can still change “2” to “two” or a period to a comma. A conflicting final transcript opens the result for comparison. Avoid synthetic keystrokes, clipboard access and deletion in the terminal.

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
| `Models/ggml-base.en.bin` | Optional English model. The [downloader](../src-tauri/src/model/download.rs) verifies the size and [SHA-256](../src-tauri/resources/whisper.sha256) before replacing a file. | **Settings → Remove model** also unloads the recognizer. |
| `Models/LFM3-Audio-2B/` | Optional [voice model and runtime](../src-tauri/src/local_voice/assets.rs). Lisani verifies the pinned downloads before use. | **Settings → Conversation → On this device → Remove local voice** removes the bundle. |
| `Practice/history.sqlite3` | The [history store](../src-tauri/src/history.rs) writes the selected summary and any chosen WAV, text and note in one insert. | **Progress → Clear history** deletes the rows. |
| `Provider/transcribe.sock` | A private Unix socket or the [Windows pipe session](../scripts/provider-endpoint.mjs) for the optional helper. | Stop the helper with Control-C. |

The system webview stores [preferences](../src/preferences.ts) separately. Lisani doesn’t encrypt the database itself. SQLite [secure deletion](https://www.sqlite.org/pragma.html#pragma_secure_delete) is enabled. Deleting a row cannot remove copies in system backups. Keep the database and its [journal files](https://www.sqlite.org/wal.html) out of bug reports.

## Boundaries

Declare native commands in [build.rs](../src-tauri/build.rs) and [main.rs](../src-tauri/src/main.rs). The [main capability](../src-tauri/capabilities/main.json) names the local webview and grants each operation explicitly. [Tauri combines permissions across matching capabilities](https://v2.tauri.app/security/capabilities/). The [breath window](../src-tauri/capabilities/breath.json) can only finish a break. The [indicator](../src-tauri/capabilities/indicator.json) can read its display and request stop or cancel. Avoid wildcard grants. Rust validates IDs and time ranges, chooses file paths and fixes the network destinations.

- **Download English** fetches a pinned model from Hugging Face. An incomplete file never becomes the installed model.
- [Conversation partners](voice-providers.md) and [OpenAI coaching](openai.md) are off by default. A masked operating system prompt passes the key to [native code](../src-tauri/src/openai/credentials.rs). The main webview gets only the key’s status and revision. Each provider has a [separate entry](../src-tauri/src/openai/keys.rs) in [macOS Keychain](https://developer.apple.com/documentation/security/searching-for-keychain-items), [Windows Credential Manager](https://learn.microsoft.com/windows/win32/api/wincred/nf-wincred-credreadw) or the [Linux Secret Service](https://gnome.pages.gitlab.gnome.org/libsecret/func.password_search_sync.html). [Saved keys](openai.md#change-or-remove-a-key) checks for entries without activating them. Changing a key invalidates outstanding requests for that provider.
- A [conversation](../src-tauri/src/conversation.rs) accepts only the current recording from its own practice. Text routes accept approved words. Changing partners closes the connection and starts with the scene alone. The [local voice server](../src-tauri/src/local_voice/server.rs) runs offline on an authenticated loopback connection and stops with the conversation. [Ollama](../src-tauri/src/conversation/text.rs) and [speech services](../src-tauri/src/local_voice/synthesis.rs) use fixed loopback addresses and run separately.
- [Network requests](../src-tauri/src/openai/network.rs) use fixed endpoints. **Check model** requests metadata. **Send this recording** sends one WAV. **Send this text** sends the task, answer, coaching instructions and any approved timing. [Rust](../src-tauri/src/openai/coaching/timing.rs) verifies the timing against the take and omits the take ID. [Native validation](../src-tauri/src/openai/coaching.rs) and the [renderer](../src/openai/client.ts) check the focus, sentence and suggested retry. Test refusals, corrections and conflicting meanings in both.
- The [optional helper](../CONTRIBUTING.md#optional-transcription) handles WAV transcription only when the speaker selects it. A missing or changed key never selects it automatically. It uses a private socket directory on macOS and Linux. On Windows the [client checks the named pipe](../src-tauri/src/provider/pipe.rs). Treat the pipe session file as a credential.
- **Check for updates** uses GitHub in a build with an update key. The [updater](../src-tauri/src/updates.rs) accepts stable, newer versions and checks the archive location. Tauri verifies the signature and signed version before installation. See [Releases](releases.md).

## Check a regression

Use the [native desktop test](../tests/native-smoke.mjs) for command permissions, the system webview, offline recognition and storage. The [test harness](../src-tauri/src/smoke.rs) uses temporary directories and a private webview. The smoke feature offers synthetic input in place of the system microphone. Release builds reject it.

For a delay, measure the time from **Done speaking** to replay separately from transcription. Time the same recording twice with a fresh process. Report the clip length, OS, processor, model and both timings. For dropped audio, check the capture worker while resizing the window and changing input devices. A successful synthetic test can’t verify hardware.

## Language and direction

Lisani’s interface and written exercises are in English. A speaker can use Arabic in a rehearsal, keep an English menu and use the system’s regional number format. Choosing **Any language** leaves recording, timing, typed answers and replay available.

- Use [stable identifiers](../src/practice/exercises.ts) for exercises and skills. Keep labels and complete phrases in [messages](../src/i18n/messages.ts). Give translators a complete [message with its variables](https://www.w3.org/International/articles/composite-messages/) so they can reorder a name, number or unit.
- Format dates, amounts and durations at the display boundary with [Intl](../src/i18n/format.ts). Store numbers in their original units. Never parse a translated label to recover a setting.
- Set [`lang` and `dir`](https://www.w3.org/International/questions/qa-html-dir) together on the document for a translated interface. Use `dir="auto"` on text fields and answers. Wrap a name or quotation inside a sentence with [`bdi`](https://www.w3.org/International/articles/inline-bidi-markup/). A recording’s playhead and elapsed time advance together from the left.
- Use [logical CSS properties](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Logical_properties_and_values) for spacing and alignment. Mirror navigation arrows. Check the title bar against the native window controls on each platform. Try [long labels and right-to-left layouts](https://developer.apple.com/documentation/xcode/previewing-localizations/) at the minimum window size.

To add a display language, cover the controls, dialogs, accessible names, native menus, permission descriptions and errors. Fall back to the bundled English messages for an unavailable locale. Translating the interface does not qualify a speech model or an English rule for a new language. Evaluate each with [paired examples](research.md#how-to-test-a-change). The [direction tests](../tests/direction.spec.ts) exercise layout and reading order with mixed scripts.
