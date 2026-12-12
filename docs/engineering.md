# Inside Lisani

[App.tsx](../src/shell/App.tsx) switches between the library, practice, progress and settings. [Tauri 2](https://v2.tauri.app/concept/architecture/) hosts React in the [system webview](https://v2.tauri.app/reference/webview-versions/). The webview gets a take ID, duration and waveform peaks. Rust keeps the samples.

## Follow a recording

1. [Recorder](../src/ui/Recorder.tsx) starts capture on a click or the recording shortcut. [AVFoundation](../src-tauri/src/capture/permission.rs) checks microphone access on macOS. [CPAL](https://github.com/RustAudio/cpal) opens the selected device through Core Audio, WASAPI or ALSA. If permission is denied, the speaker can still answer without recording.
2. The [capture callback](../src-tauri/src/capture.rs) mixes channels to mono, writes into a [ring buffer](https://docs.rs/rtrb/latest/rtrb/) and updates the level meter. The worker drains the buffer. Keep [allocation, locks, logging and file access](https://files.portaudio.com/docs/v19-doxydocs/writing_a_callback.html) off the callback. A missing stream, lost frames or the memory limit flags the take as interrupted. Silence still produces frames.
3. [Studio](../src-tauri/src/studio.rs) stops capture and returns a [16 kHz take](../src-tauri/src/audio.rs). Playback can start before analysis finishes. Discarding a take cancels local analysis. [The input handler](../src-tauri/src/studio/input.rs) checks that the same practice is open before starting the stream. Closing or reloading the window releases the microphone.
4. [Delivery](../src-tauri/src/delivery.rs) checks the signal and locates speech. [Transcription](../src-tauri/src/speech.rs) runs on a worker when English feedback is on and the signal is usable. The recognizer reuses its model between takes.
5. [useAnswers](../src/practice/useAnswers.ts) matches results by take ID. Edits take precedence over late transcripts. [Feedback](../src/practice/feedback.ts) uses the selected text to choose a question and quote any phrases it suggests changing.

[Replay](../src-tauri/src/studio/playback.rs) uses the system default output. If it fails to open, try other formats on the same device. Avoid [Rodio’s automatic device fallback](https://github.com/RustAudio/rodio/blob/v0.23.0/src/stream.rs). A private recording could otherwise play through another speaker. The operating system controls the route when a device disconnects.

## Desktop configuration

[Tauri merges](https://v2.tauri.app/develop/configuration-files/) the [shared configuration](../src-tauri/tauri.conf.json) with one platform file. Arrays replace their common value. Keep the window, security policy and shared resources in the common file. Check the resulting bundle after changing a target.

| Host | Platform file | Native data folder |
| --- | --- | --- |
| macOS | [Application bundle](../src-tauri/tauri.macos.conf.json) | `~/Library/Application Support/app.lisani.desktop/` |
| Windows | [Per-user installer](../src-tauri/tauri.windows.conf.json) | `%LOCALAPPDATA%\app.lisani.desktop` |
| Linux | [Debian package](../src-tauri/tauri.linux.conf.json) | `$XDG_DATA_HOME/app.lisani.desktop/`, normally [under `~/.local/share`](https://specifications.freedesktop.org/basedir/latest/) |

[The host](../src-tauri/src/main.rs) tells the [interface](../src/platform.ts) whether to reserve space for Mac window controls. Browser identification can be misleading in WebKit. Change [menu accelerators](../src-tauri/src/menu.rs), [labels](../src/shell/Shortcuts.tsx) and [keyboard tests](../tests/platform.spec.ts) together.

## Local files

The paths below are relative to the native data folder.

| Path | Contents | How to remove it |
| --- | --- | --- |
| `Models/ggml-base.en.bin` | Optional English model. The [downloader](../src-tauri/src/model/download.rs) verifies the size and [SHA-256](../src-tauri/resources/whisper.sha256) before replacing a file. | **Settings → Remove model** also unloads the recognizer. |
| `Practice/history.sqlite3` | The [history store](../src-tauri/src/history.rs) writes the selected summary and any chosen WAV, text and note in one insert. | **Progress → Clear history** deletes the rows. |
| `Provider/transcribe.sock` | A private Unix socket or the [Windows pipe session](../scripts/provider-endpoint.mjs) for the optional helper. | Stop the helper with Control-C. |

The system webview stores [preferences](../src/preferences.ts) separately. Lisani doesn’t encrypt the database itself. SQLite [secure deletion](https://www.sqlite.org/pragma.html#pragma_secure_delete) is enabled. Deleting a row cannot remove copies in system backups. Keep the database and its [journal files](https://www.sqlite.org/wal.html) out of bug reports.

## Boundaries

Declare native commands in [build.rs](../src-tauri/build.rs) and [main.rs](../src-tauri/src/main.rs). The [main capability](../src-tauri/capabilities/main.json) names the local webview and grants each operation explicitly. [Tauri combines permissions across matching capabilities](https://v2.tauri.app/security/capabilities/). Avoid wildcard grants. Rust validates IDs and time ranges, chooses file paths and fixes the network destinations.

- **Download English** fetches a pinned model from Hugging Face. An incomplete file never becomes the installed model.
- **Send this recording** passes one WAV to the local helper. Only the helper holds the API key. It uses a private socket directory on macOS and Linux. On Windows the [client checks the named pipe](../src-tauri/src/provider/pipe.rs) before sending audio. Treat the session file as a credential. The [transcription client](../src-tauri/src/provider.rs) rejects redirects and disables retries.
- **Check for updates** uses GitHub in a build with an update key. The [updater](../src-tauri/src/updates.rs) accepts stable, newer versions and checks the archive location. Tauri verifies the signature and signed version before installation. See [Releases](releases.md).

## Check a regression

Use the [native desktop test](../tests/native-smoke.mjs) for command permissions, the system webview, offline recognition and storage. The [test harness](../src-tauri/src/smoke.rs) uses temporary directories and a private webview. Release builds reject the smoke feature.

For a delay, measure the time from **Done speaking** to replay separately from transcription. Time the same recording twice with a fresh process. Report the clip length, OS, processor, model and both timings. For dropped audio, check the capture worker while resizing the window and changing input devices. A successful synthetic test can’t verify hardware.

## Language and direction

Lisani’s interface and written exercises are in English. A speaker can use Arabic in a rehearsal, keep an English menu and use the system’s regional number format. Turning off **English feedback** leaves recording, timing, typed answers and replay available.

- Use [stable identifiers](../src/practice/exercises.ts) for exercises and skills. Keep labels and complete phrases in [messages](../src/i18n/messages.ts). Give translators a complete [message with its variables](https://www.w3.org/International/articles/composite-messages/) so they can reorder a name, number or unit.
- Format dates, amounts and durations at the display boundary with [Intl](../src/i18n/format.ts). Store numbers in their original units. Never parse a translated label to recover a setting.
- Set [`lang` and `dir`](https://www.w3.org/International/questions/qa-html-dir) together on the document for a translated interface. Use `dir="auto"` on text fields and answers. Wrap a name or quotation inside a sentence with [`bdi`](https://www.w3.org/International/articles/inline-bidi-markup/). A recording’s playhead and elapsed time advance together from the left.
- Use [logical CSS properties](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Logical_properties_and_values) for spacing and alignment. Mirror navigation arrows. Check the title bar against the native window controls on each platform. Try [long labels and right-to-left layouts](https://developer.apple.com/documentation/xcode/previewing-localizations/) at the minimum window size.

To add a display language, cover the controls, dialogs, accessible names, native menus, permission descriptions and errors. Fall back to the bundled English messages for an unavailable locale. Translating the interface does not qualify a speech model or an English rule for a new language. Evaluate each with [paired examples](research.md#how-to-test-a-change). The [direction tests](../tests/direction.spec.ts) exercise layout and reading order with mixed scripts.
