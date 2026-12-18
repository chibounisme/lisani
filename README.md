# Lisani · لساني

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Project version](docs/assets/version.svg)](docs/release-notes.md)
[![Local release](docs/assets/release.svg)](docs/releases.md)

Lisani is a desktop app for practising conversations out loud. Rehearse a job interview, ask for more time or move an appointment. Listen back to your answers and decide what to keep.

[Run from source](CONTRIBUTING.md#start-the-app) · [Try the sample call](docs/product.md#try-a-sample-call) · [Contribute](CONTRIBUTING.md)

AI calls use your own [OpenAI API key](docs/voice-providers.md). Charges can start before you speak. Once your partner has answered you, ending the call between turns while online automatically requests [one more paid reply for feedback](docs/voice-providers.md#change-or-stop-a-conversation).

![Lisani asks “Does Tuesday work for you?” The microphone bars and live captions show the speaker answering “I would wait until Thursday.”](docs/assets/recorder.jpg)

## Try Lisani

[Build the desktop app](CONTRIBUTING.md#start-the-app) on macOS, Windows or Ubuntu. Installers stay local.

- [**Quick breath**](docs/product.md#quick-breath) works offline without a key or microphone. Choose **Skip to Today** and select the wind icon at the top right. Choose **Start** for a four-second countdown. The wave and controls appear on the first inhale. Press **Esc** to return.
- For a conversation, connect a microphone and go online. Try moving an appointment in the [sample call](docs/product.md#try-a-sample-call) or [describe your own situation](docs/product.md#start-an-ai-conversation).

## What happens during a call?

OpenAI receives your scene. The default voice model also receives submitted recordings. The [English transcript option](docs/voice-providers.md#choose-what-to-share) keeps audio on your computer and sends the words you approve.

| When you press **Esc** | What happens |
| --- | --- |
| While recording | Lisani discards the current take without sending it. |
| Between turns after a completed exchange | Like **End conversation**, this ends the call and requests feedback if you’re online. |
| While waiting for feedback | Like **Stop waiting**, this skips the assessment. The request may still cost money. |

[Choose what to save in Progress](docs/product.md#choose-what-to-keep). [Usage](docs/product.md#usage) keeps local cost estimates separately, even if you finish without saving.

## For developers

Lisani uses React and TypeScript in a Tauri window. Rust handles recording, storage and provider requests.

[Set up the checks](CONTRIBUTING.md#set-up-the-checks) · [Follow a recording](docs/engineering.md#follow-a-recording) · [Design a screen](DESIGN.md) · [Pick a test](docs/testing.md#pick-a-test) · [Review speech evidence](docs/research.md)

[Report a problem](https://github.com/chibounisme/lisani/issues) with your Lisani version, operating system and steps to reproduce it using a fictional situation. Leave out recordings, transcripts and keys.
