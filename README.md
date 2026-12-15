![Lisani · لساني](docs/assets/lisani.png)

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Version](docs/assets/version.svg)](package.json)
[![Local release](docs/assets/release.svg)](docs/releases.md)

**Lisani** is a desktop app for rehearsing conversations on macOS, Windows and Linux. Practise a call, ask for more time or prepare for an interview.

**New rehearsal** starts with one question. Describe the situation, choose a [conversation partner](docs/voice-providers.md) and check what it will receive. Conversations require internet access and your own API key. Provider charges may apply.

![Today with New rehearsal, Practice call and Quick breath](docs/assets/today.jpg)

## Try a conversation

1. Choose **New rehearsal** and enter “I need to move my Tuesday appointment to Thursday morning.” You can add a listener and goal, or leave both blank.
2. Choose **Start conversation**. Speak when you’re ready, or choose **Type a reply**.
3. Choose **End conversation** to listen back. You decide what to keep in **Progress**.

**Quick breath** is the only offline exercise. It needs no account or microphone.

[Practice guide](docs/product.md) · [Provider setup](docs/voice-providers.md) · [Optional coaching](docs/openai.md) · [Contributing](CONTRIBUTING.md)

## Run from source

Install the tools for [macOS on Apple silicon](docs/platforms/macos.md), [Windows x64](docs/platforms/windows.md) or [Ubuntu](docs/platforms/linux.md), then follow the [shared setup](CONTRIBUTING.md#start-the-app).

```sh
npm ci --ignore-scripts
npm run tauri dev
```

Choose your microphone under **Settings → General** or change it during a turn. To [report a problem](https://github.com/chibounisme/lisani/issues), include your operating system and steps to reproduce it. Keep recordings, transcripts and keys private.

[How it works](docs/engineering.md) · [Speech research](docs/research.md) · [Testing](docs/testing.md) · [Release notes](docs/release-notes.md)
