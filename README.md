# Lisani

Lisani is a native macOS app for practising spoken English. Rehearse a job interview, make an appointment, or describe a conversation you want to have. Speak at your own pace, then listen back with the transcript and feedback beside each other.

## Try it

Build with Xcode 26 or later on macOS 26 or later. Open `Lisani.xcodeproj`, select the **Lisani** scheme and press **⌘R**. The project uses Apple frameworks and the system SQLite library.

1. Open **Settings** with **⌘,** and add an [OpenAI project key](https://platform.openai.com/api-keys). Calls and cloud reviews require access to the selected models and use your OpenAI billing account.
2. In **Practice**, choose a situation and voice. Allow microphone access when you start. The camera starts off.
3. End the call to save it and start the review. Select a timestamp to hear the surrounding conversation. Right-click a transcript line to correct it. Editing a caption clears the previous review.
4. Use **History** to return to a recording, add a private note, or delete a call. **Breathing** works offline without a key.

## Recordings and privacy

Lisani keeps the API key in Keychain and stores recordings, transcripts, notes and reviews under `~/Library/Application Support/app.lisani.desktop/Practice/`. Deleting a call keeps its usage entry. Clear usage separately in **Usage**. Estimates can be incomplete. Check [OpenAI usage](https://platform.openai.com/usage) for billed activity.

The live partner receives the scenario and microphone audio. A cloud review sends the scenario, both transcripts and timing. Astra also receives microphone audio and can receive selected camera frames when enabled. Luna reviews text and timing. Private notes stay on your Mac.

Speech measurements are estimates. You can dismiss an observation that doesn’t fit what you hear. If cloud review is unavailable, Lisani keeps the recording and reports the measurements it can make locally.

## Development

Run `make check` to lint Swift, run the unit tests and build a universal app at `.build/Build/Products/Release/Lisani.app`. Tests use synthetic media, temporary databases and simulated provider responses. They require no API key or microphone.

| Command | Purpose |
| --- | --- |
| `make format` | Format app and test sources with Xcode’s Swift formatter. |
| `make test` | Run Swift Testing with code coverage. |
| `make build` | Build and verify both Apple silicon and Intel binaries. |
| `make security` | Check workflows, shell scripts, release safeguards and secrets. |
| `make hooks` | Enable the repository’s pre-commit and commit message checks. |

The security checks and hooks use `actionlint`, `shellcheck`, `gitleaks` and `jq`. On either Mac architecture, `bash scripts/tools.sh` installs the three pinned scanners in `.local/bin`. For consistent local signing, set `LISANI_SIGNING_IDENTITY` to your signing identity and run `make sign`.

## Releases

[macOS checks](https://github.com/chibounisme/lisani/actions/workflows/ci.yml) run on pull requests and on `main`. The version and build number live in [Version.xcconfig](Resources/Version.xcconfig).

[Release Lisani](https://github.com/chibounisme/lisani/actions/workflows/release.yml) runs manually from `main`. It requires the matching version without a `v` prefix, a Developer ID Application certificate and an App Store Connect team key. The [release workflow](.github/workflows/release.yml) lists the required secrets for the `release` environment. It verifies the commit, signs and notarizes the app, then publishes the ZIP and its SHA-256 checksum to [GitHub Releases](https://github.com/chibounisme/lisani/releases).
