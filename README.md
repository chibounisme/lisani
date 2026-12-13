![Lisani · لساني](docs/assets/lisani.png)

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Version](docs/assets/version.svg)](package.json)
[![Local release](docs/assets/release.svg)](docs/releases.md)
[![Offline practice](docs/assets/practice.svg)](docs/product.md)

**Lisani** is a free desktop app for speaking practice and dictation on macOS, Windows and Linux. Rehearse a call, explain a decision or practise a talk. Listen to the part you want to change and try it again.

[Run from source](#run-from-source) · [Practice guide](docs/product.md) · [Conversation partners](docs/voice-providers.md) · [Contributing](CONTRIBUTING.md)

## Practise with a voice partner

Choose **On this device** in setup for an English conversation that works offline after a download. Or use your own API key for **OpenAI**, **Google Gemini** or **OpenRouter**. [Set up and test a partner](docs/voice-providers.md), then choose **Today → Practice call**. Check the scene and what you’ll share before **Start conversation**.

Your partner waits for **Done speaking** by default. Choose **Change partner** between turns to start fresh with the same scene. To practise solo, choose **Set up later** or **Settings → Conversation → Practise on my own**.

## Try a first take

For a solo take, choose **Today → Start practice**. A teammate needs your recommendation.

> Your team can ship today, but two customers still can’t check out. What do you recommend?

Select **Start speaking**. Watch the sound level and, if you’ve downloaded English, follow the draft transcript. Take as long as you need. Choose **Done speaking** to listen back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/replay-dark.png">
  <img src="docs/assets/replay.png" width="800" alt="A sample answer with its waveform, a question for the speaker and an editable transcript.">
</picture>

Choose **Try another take** and lead with your decision. Can a teammate tell what you want to do from the first sentence? Compare your two openings or choose **Ask a follow-up**.

## What to practise

| If you have… | Try |
| --- | --- |
| A call to make | **Practice call**. Ask to move a visit, respond to the alternatives and check the final time. |
| A presentation | **Present and take questions**. Explain a chart and answer an objection. |
| A message to get across | **Switch audiences**. Explain the same change to two people who need different information. |
| A minute before a meeting | Open **Quick Breath** from the menu bar or tray and follow the breathing guide. |
| A line that feels rushed | **Pace a sentence**. Follow the marker as you read, then try another rhythm. |
| Your own situation | **File → New Rehearsal**. Describe your listener and what you want them to do. |

Open **Practice** for the full [exercise list](docs/product.md#pick-an-exercise), including reading aloud, pacing, directions and impromptu questions.

## Dictate a message

Turn on **Settings → Dictation** and download English. Place the cursor in another app and start from the menu bar, tray or shortcut. The small bar shows your microphone level and the controls to stop or cancel.

On Mac, **As I speak** updates the draft in supported fields. In a local Codex prompt in Rex, inserted phrases stay in place even if you cancel. Windows and Linux offer **Copy text** when you stop. For replay and optional feedback, enable **Review my delivery**. [Try dictation](docs/product.md#dictate-outside-a-practice).

## Your voice and your data

Recording, replay and speech timing work offline in any language. The interface and prompts are in English. **Download English** adds live captions, local transcription and dictation. The optional Whisper model is a separate 148 MB download.

You decide whether to save a summary, a recording, text or a note. **Progress** compares answers to the same opening question. You can finish without saving.

[OpenAI transcription and coaching](docs/openai.md) are optional and use your own paid API access. Lisani shows what it would send and asks you to confirm each request.

## Run from source

Install the tools for [macOS on Apple silicon](docs/platforms/macos.md), [Windows x64](docs/platforms/windows.md) or [Ubuntu](docs/platforms/linux.md), then follow the [shared setup](CONTRIBUTING.md#start-the-app).

```sh
npm ci --ignore-scripts
npm run tauri dev
```

For microphone problems, start with **Settings → General → Test microphone**. To [report a problem](https://github.com/chibounisme/lisani/issues), include your operating system and steps to reproduce it. Keep recordings, transcripts and keys private.

[How it works](docs/engineering.md) · [Speech research](docs/research.md) · [Testing](docs/testing.md) · [Release notes](docs/release-notes.md)
