![Lisani · لساني](docs/assets/lisani.png)

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Version](docs/assets/version.svg)](package.json)
[![Local release](docs/assets/release.svg)](docs/releases.md)

**Lisani** is a desktop app for rehearsing conversations on macOS, Windows and Linux. Practise a call, ask for more time or prepare for an interview.

On first launch, [set up OpenAI and your microphone](docs/product.md#try-a-sample-call), then choose a situation and goal for your first call. **Skip to Today** is available at every step.

The sample call and all other AI conversations use your [OpenAI API key](docs/voice-providers.md) and may cost money. They require internet access and a microphone. **Quick breath** works offline without a key or microphone.

![Today with a situation field, Start rehearsing, Practice call and Quick breath](docs/assets/today.jpg)

## Try a conversation

1. If you skipped setup, choose **Set up AI partner** on **Today**. In **Settings → Providers**, turn on **Use OpenAI**, add your key and choose **Back to Today**.
2. Type “I need to move my Tuesday appointment to Thursday morning.” Open **Listener and goal** if you want to add details.
3. Choose **Start rehearsing**. When your partner replies, choose **Start speaking** and answer aloud. Choose **Done speaking** to finish your turn.
4. Choose **End conversation** to listen back or **End with feedback** for one extra paid reply from your partner. You decide what to keep in **Progress**.

[Practice guide](docs/product.md) · [OpenAI setup](docs/voice-providers.md) · [Contributing](CONTRIBUTING.md)

## Run from source

Install the tools for [macOS on Apple silicon](docs/platforms/macos.md), [Windows x64](docs/platforms/windows.md) or [Ubuntu](docs/platforms/linux.md), then follow the [shared setup](CONTRIBUTING.md#start-the-app).

```sh
npm ci --ignore-scripts
npm run tauri dev
```

Choose your microphone under **Settings → General** or change it during a turn. To [report a problem](https://github.com/chibounisme/lisani/issues), include your operating system and steps to reproduce it. Keep recordings, transcripts and keys private.

[How it works](docs/engineering.md) · [Speech research](docs/research.md) · [Testing](docs/testing.md) · [Release notes](docs/release-notes.md)
