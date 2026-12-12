![Lisani](docs/assets/lisani.png)

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Version](docs/assets/version.svg)](package.json)
[![Local release](docs/assets/release.svg)](docs/releases.md)
[![Offline practice](docs/assets/practice.svg)](docs/product.md)

**Lisani** is a speaking practice app for **macOS, Windows and Linux**. Rehearse a conversation, answer a follow-up and listen back. You can practise offline without an account.

[Run from source](#run-from-source) · [Practice guide](docs/product.md) · [Contributing](CONTRIBUTING.md)

## Try a first take

Choose **Start practice**. A teammate asks you to make a decision.

> Your team can ship today, but two customers still can’t check out. What do you recommend?

Take a moment to think. A pause won’t end your turn. Answer the follow-up, then play back your opening. How long does it take to hear your decision?

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/replay-dark.png">
  <img src="docs/assets/replay.png" width="680" alt="Listen back shows a marked moment on the recording and asks whether a teammate could repeat the decision and its reason.">
</picture>

Mark the moment you made your point. Choose **Try again**, lead with your decision and listen to both takes at the same timestamp.

## Choose a situation

Pick from twelve exercises or choose **Surprise me** for a random prompt.

| Skill | Example |
| --- | --- |
| On the spot | Describe a phone charger without saying “charger”. |
| At work | Explain an outage to an engineer, then to a customer who lost work. |
| Everyday life | Reschedule an appointment when the first time offered doesn’t work. |
| Pace & expression | Ask for a revised quote by Friday. Say it again so the deadline stands out. |

For a conversation of your own, open **New rehearsal**. Describe the situation, who’s listening and what you want to happen.

## Feedback and privacy

Replay speech in any language, listen around pauses and check the volume of your last words.

For English feedback, type what you said or choose **Settings → Download English**. The optional 148 MB model transcribes speech on your device. Lisani can use the words in your answer to pick a follow-up and suggest edits.

Finish without saving or keep a summary. You can also save one recording, its text and a private note. **Progress** compares your last three answers to the same opening question. You can delete any practice.

[Optional OpenAI transcription](CONTRIBUTING.md#optional-transcription) uses your own paid API access. Preview the recording and estimated cost before deciding whether to send it.

## Run from source

Choose your setup guide, then install the [shared build tools](CONTRIBUTING.md#start-the-app).

| Platform | Target | Verification |
| --- | --- | --- |
| [macOS](docs/platforms/macos.md) | Apple silicon | Launched the app from the ZIP. |
| [Windows](docs/platforms/windows.md) | x64 | Cross-built and inspected the installer. Native testing is still needed. |
| [Linux](docs/platforms/linux.md) | Ubuntu 24.04, x64 or ARM64 | Installed the Debian package on ARM64 and tested recording and replay with virtual audio. |

Start Lisani from the repository root.

```sh
npm ci --ignore-scripts
npm run tauri dev
```

Choose **Start practice**, then **Start speaking** or **Continue without recording**.

If something goes wrong, [open an issue](https://github.com/chibounisme/lisani/issues). Include your operating system and steps to reproduce the problem. Keep recordings, transcripts and API keys private.

[How it works](docs/engineering.md) · [Speech research](docs/research.md) · [Testing](docs/testing.md) · [Release notes](docs/release-notes.md)
