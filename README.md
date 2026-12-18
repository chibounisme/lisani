![Lisani · لساني](docs/assets/lisani.png)

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Version](docs/assets/version.svg)](package.json)
[![Local release](docs/assets/release.svg)](docs/releases.md)

**Lisani** is a desktop app for rehearsing conversations on macOS, Windows and Linux. Practise a call, ask for more time or prepare for an interview.

On first launch, [set up OpenAI and your microphone](docs/product.md#try-a-sample-call) to try a sample call. You can choose **Skip to Today** at any step.

Choose a [conversation partner](docs/voice-providers.md) in **Settings → Providers**, then describe a situation on **Today**. Conversations require internet access and your own API key. Provider charges may apply.

![Today with a situation field, Start rehearsing, Practice call and Quick breath](docs/assets/today.jpg)

## Try a conversation

1. On **Today**, type “I need to move my Tuesday appointment to Thursday morning.” Open **Listener and goal** if you want to add details.
2. Choose **Start rehearsing**. After your partner replies, choose **Start speaking** or **Type a reply**.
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
