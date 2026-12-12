![Lisani](docs/assets/lisani.png)

[![Build for macOS on Apple silicon](docs/assets/build.svg)](CONTRIBUTING.md#run-it-on-a-mac)
[![Version](docs/assets/version.svg)](package.json)
[![Local release](docs/assets/release.svg)](docs/releases.md)
[![Offline practice](docs/assets/practice.svg)](docs/product.md)

Lisani is a Mac app for practising conversations. Say what you think, answer a follow-up and listen back. You decide when the microphone stops.

> Your team can ship today, but two customers still can’t check out. What do you recommend?

Try answering as if a teammate just asked you in a meeting. Play the first sentence back. Could they repeat your decision and the reason for it?

## Run on your Mac

You’ll need an Apple silicon Mac, Xcode Command Line Tools, CMake, Rustup and [the project’s Node version](.nvmrc). See [setup and checks](CONTRIBUTING.md) for details.

```sh
npm ci --ignore-scripts
npm run tauri dev
```

Choose **Start practice**. Press **⌘ Return** to start speaking and again to finish. To practise without the microphone, choose **Continue without recording**.

## What you can practise

Pick from twelve exercises or open **New rehearsal** for a conversation of your own. Ask for a cue, hear the question aloud, or try a second take. Choose **See details** to replay a pause, check the ending of a sentence or edit a transcript.

Record, replay and measure timing offline. For English transcripts, choose **Settings → Download English**. The 148 MB model is optional and stays outside the app bundle.

## What stays on your Mac

You can finish without saving, keep a summary, or choose a recording and text to keep. Delete practices from **Progress**. No account is required. [Optional OpenAI transcription](CONTRIBUTING.md#optional-transcription) uses your own API access and asks before sending one recording.

[Practice guide](docs/product.md) · [Speech research](docs/research.md) · [How it works](docs/engineering.md) · [Contributing](CONTRIBUTING.md) · [Release notes](docs/release-notes.md)
