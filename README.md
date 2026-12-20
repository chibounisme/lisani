# Lisani · لساني

[![Build targets for macOS, Windows and Linux](docs/assets/build.svg)](CONTRIBUTING.md#start-the-app)
[![Project version](docs/assets/version.svg)](docs/release-notes.md)
[![Local release](docs/assets/release.svg)](docs/releases.md)

Lisani is a desktop app for practising conversations out loud. Rehearse a job interview, ask for more time or move an appointment. Listen back to your answers and decide what to keep.

[Run from source](CONTRIBUTING.md#start-the-app) · [First launch](docs/product.md#first-launch) · [Contribute](CONTRIBUTING.md)

First launch requires your own [OpenAI API key](docs/voice-providers.md) and microphone access. Setup is free. Starting a conversation can incur charges before you speak. If you confirm **Hang up** between turns after a completed exchange, Lisani [requests feedback](docs/voice-providers.md#change-or-stop-a-conversation) in the same paid session while online.

![Lisani asks “Does Tuesday work for you?” The microphone bars show incoming sound and the camera is off.](docs/assets/recorder.jpg)

## Try Lisani

[Build the desktop app](CONTRIBUTING.md#start-the-app) on macOS, Windows or Ubuntu. Installers stay local.

- [Choose English or Arabic](docs/product.md#change-the-app-language) at any setup step or in **Settings → General → App language**.
- Choose **Get started** to [set up Lisani](docs/product.md#first-launch). Enter the name you’d like Lisani to use and choose **Continue**. Your name stays on this device. Enter your project key in the masked field and choose **Continue** to save it in this device’s credential manager. You can also use a saved key.
- Answer **What would you like to practise?** if you’d like a head start. Choose **Finish setup**. On **Today**, [describe your situation](docs/product.md#start-an-ai-conversation), choose **Review scene** and enter one **Conversation partner**. Only **Start conversation** sends the scene and role to OpenAI.
- After setup, [**Quick breath**](docs/product.md#quick-breath) works offline. The wind icon on **Today** and the tray shortcut open the same guide in the main window. Choose **Start** for a four-second countdown. The ring opens into a wave just before **Breathe in**. Press **Esc** to return.

## What happens during a call?

Lisani sends your scene to [GPT-Live 1.2](https://developers.openai.com/api/docs/models/gpt-live-1.2) for the conversation, transcript and feedback. New profiles use **Natural conversation**. After the first question, Lisani streams audio to OpenAI whenever your microphone is unmuted. Speak normally. Your partner listens for pauses and replies automatically. You pay for connected time, including waiting.

Choose **Mute microphone** to stop sharing audio. Muting can’t recall audio already sent. To decide when to send each take, choose [a manual mode](docs/product.md#manual-replies) before the call. The camera starts off for every call. On supported Macs, choose **Turn on camera** to [share frames with OpenAI](docs/voice-providers.md#choose-what-to-share).

Review lets you replay possible repetitions, prolonged sounds, blocks and language suggestions. Camera observations need matching frames and audio. Times are approximate. You can confirm or dismiss a suggestion. Silence alone does not establish a stutter, and speech cannot establish spelling.

| When you press **Esc** | What happens |
| --- | --- |
| While Lisani listens in **Natural conversation** | Lisani mutes the microphone. |
| While recording a manual reply | Lisani discards the current take without sending it. |
| Between turns with capture off | Lisani asks you to confirm **Hang up**. Choose **Cancel** or press **Esc** again to stay on the call. |
| While waiting for feedback | Like **Stop waiting**, this skips the assessment. The request may still cost money. |

[Choose what to save in Progress](docs/product.md#choose-what-to-keep). The overview counts saved practices and measured answers. Keep one recording or up to six answers together. Reopen a practice to check its benchmark, read feedback you kept or replay a checkpoint with the original audio and any saved camera frames. [Usage](docs/product.md#usage) keeps local cost estimates separately, even if you finish without saving.

## For developers

Lisani uses React and TypeScript in a Tauri window. Rust handles capture, storage and authenticated setup. WebRTC carries live audio, optional camera frames and manually submitted recordings.

[Set up the checks](CONTRIBUTING.md#set-up-the-checks) · [Follow a recording](docs/engineering.md#follow-a-recording) · [Design a screen](DESIGN.md) · [Pick a test](docs/testing.md#pick-a-test) · [Review speech evidence](docs/research.md)

[Report a problem](https://github.com/chibounisme/lisani/issues) with your Lisani version, operating system and steps to reproduce it using a fictional situation. Leave out profiles, recordings, transcripts and keys.
