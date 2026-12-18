# Lisani · لساني

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Project version](docs/assets/version.svg)](docs/release-notes.md)
[![Local release](docs/assets/release.svg)](docs/releases.md)

Lisani is a desktop app for practising conversations out loud. Rehearse a job interview, ask for more time or move an appointment. Listen back to your answers and decide what to keep.

[Run from source](CONTRIBUTING.md#start-the-app) · [Your first call](docs/product.md#your-first-call) · [Contribute](CONTRIBUTING.md)

First launch requires your own [OpenAI API key](docs/voice-providers.md) and microphone access. Setup is free. Starting a call can incur charges before you speak. Once your partner has answered you, ending the call between turns while online automatically requests [one more paid reply for feedback](docs/voice-providers.md#change-or-stop-a-conversation).

![Lisani asks “Does Tuesday work for you?” The microphone bars and live captions show the speaker answering “I would wait until Thursday.”](docs/assets/recorder.jpg)

## Try Lisani

[Build the desktop app](CONTRIBUTING.md#start-the-app) on macOS, Windows or Ubuntu. Installers stay local.

- [Choose English or Arabic](docs/product.md#change-the-app-language) at any setup step or in **Settings → General → App language**.
- Choose **Get started** to [set up your profile, OpenAI and microphone](docs/product.md#your-first-call). Your profile stays on this device. Enter your project key in the masked field and choose **Continue** to save it in this device’s credential manager. You can also use a saved key.
- Choose **Start call** to introduce yourself and say why you want to use Lisani. To finish without a paid request, choose **Finish setup**. You can [describe your own situation](docs/product.md#start-an-ai-conversation) on **Today**.
- After setup, [**Quick breath**](docs/product.md#quick-breath) works offline. The wind icon on **Today** or **Practice** and the tray shortcut open the same guide in the main window. Choose **Start** for a four-second countdown. On the first inhale, the ring opens into a wave and the controls appear. Press **Esc** to return.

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

[Report a problem](https://github.com/chibounisme/lisani/issues) with your Lisani version, operating system and steps to reproduce it using a fictional situation. Leave out profiles, recordings, transcripts and keys.
