# Choose a conversation partner

Choose **Conversation partner** during setup or in **Settings → Conversation**. From **Today**, open **Set up AI conversations** or the button with your partner’s name. Selecting a partner saves the choice. **Test voice** and **Start conversation** are separate actions.

## Try OpenAI

1. Choose **OpenAI → GPT-Realtime 2.1 mini**. You can speak without downloading English. [API billing is separate from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
2. Choose **Create API key** to open [OpenAI project keys](https://platform.openai.com/api-keys). Use a project with Realtime access. Choose **Use key until I quit** or **Save in Keychain** on Mac (**Save securely** on Windows and Linux). Enter the key in the system prompt. On Windows, paste it into **Password**.
3. Open **Voice and conversation** to choose a voice, language, pace, difficulty and turn-taking. **Test voice → Run paid test** asks a fictional appointment question with the microphone off. Listen for a reply. Adding a key alone makes no provider request.
4. Choose **Today → Practice call**. Review the scene and sharing details, then choose **Start conversation**. OpenAI receives the scene and each submitted recording or typed reply. [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) describe default abuse monitoring and exceptions.

**GPT-Realtime 2.1** offers the same controls. With **GPT-6 Luna · Text**, your audio stays on this computer. Check or edit the English transcript before **Send reply**. The text model receives the scene, approved words and recent dialogue. Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching).

OpenAI conversation and [coaching](openai.md) share one key. Each feature has its own controls. Other providers have separate keys. **Replace key** changes the active key. **Stop using key** disconnects a saved key. **Remove saved key → Remove key** deletes the local entry. Revoke a compromised key with its issuer. See [key storage](openai.md#change-or-remove-a-key).

## Practise offline

Choose **On this device → LFM3 Audio 2B → Download voice**. Lisani shows the size, about 1.4 GB, and verifies the files from Hugging Face and GitHub. **Cancel download** discards the unfinished download. After installation, disconnect the network and choose **Test voice → Play sample**. The first reply includes time to load the model.

If files go missing or fail verification, choose **Download voice** to replace just those files. **Remove local voice** also works offline for a partial installation. It leaves your recordings and English model intact.

[Liquid AI’s open-weight model](https://huggingface.co/LiquidAI/LFM3-Audio-2B-GGUF) handles English voice chat without a key or separate transcription download. Review its [LFM Open License](https://huggingface.co/LiquidAI/LFM3-Audio-2B-GGUF/blob/16545e15b5d3a32fb419bc7a35a5874eff7ff830/LICENSE), including the conditions on commercial use and redistribution. Lisani runs [llama.cpp](https://github.com/ggml-org/llama.cpp/blob/b12977/tools/server/README.md#realtime-conversation) on this computer for the session. If the model sends only text, Lisani asks that same model to speak it. If it still returns no audio, **Read aloud** lets you use an installed English voice.

### Use a local text model

Install [Ollama](https://ollama.com/download). [Disable Ollama cloud features](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) with `disable_ollama_cloud` set to `true` in its server settings or `OLLAMA_NO_CLOUD=1` in the server environment. Restart Ollama, then run one of these commands.

| Model | Install |
| --- | --- |
| [Qwen3 4B Instruct](https://ollama.com/library/qwen3:4b-instruct) | `ollama pull qwen3:4b-instruct` |
| [Qwen2.5 1.5B](https://ollama.com/library/qwen2.5:1.5b) | `ollama pull qwen2.5:1.5b` |

Choose the matching model under **On this device**. Before each turn, Lisani checks the server at `127.0.0.1:11434` for disabled cloud features and an installed local model. If the check fails, update or restart Ollama and try **Test voice**. A model download needs internet access. Practice can run offline once the files are present.

### Choose a reply voice for text models

Choose **Download English** for local [Whisper](https://github.com/openai/whisper#license) transcription or **Type a reply** without a microphone. Open **Voice and conversation → Reply voice**. An installed English voice needs no server. If none is available, **Continue with text** lets you read the replies. Paid text requests still count towards usage.

If you choose a local service, only the partner’s reply goes to it. Start the service before testing. Its downloads, logs and network settings are under your control.

- [Pocket TTS](https://github.com/kyutai-labs/pocket-tts/releases/tag/v4.0.1) uses the default English configuration at normal speed. Run `pocket-tts serve --host 127.0.0.1 --port 8000`. Allow time for the first model download. Check the [model](https://huggingface.co/kyutai/pocket-tts-without-voice-cloning) and [voice licenses](https://huggingface.co/kyutai/tts-voices).
- [Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI/tree/v0.10.0#readme) uses [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M) with `af_heart` on `127.0.0.1:8880`. Bind the service to loopback. Set `API_LOG_LEVEL=WARNING` because [debug logging can include the reply](https://github.com/remsky/Kokoro-FastAPI/blob/v0.10.0/api/src/inference/kokoro_v1.py#L397-L399). Set `CORS_ENABLED=false` and, after downloading the required files, `HF_HUB_OFFLINE=1`. See [server configuration](https://github.com/remsky/Kokoro-FastAPI/blob/v0.10.0/docs/configuration.md).

## Connect another provider

- **Google Gemini → Gemini 4 Live** uses a [Google AI Studio key](https://aistudio.google.com/apikey). Read [Google’s terms](https://ai.google.dev/gemini-api/terms). Lisani asks adults to confirm professional use, an eligible region and a paid project. Google receives the scene and submitted recordings or typed replies. Keep private details out of the scene. Lisani cannot verify your account’s billing status.
- **OpenRouter** uses [its own key](https://openrouter.ai/settings/keys). Select GPT-6 Luna through OpenAI or Gemini 3.1 Flash Lite through Google Vertex AI. OpenRouter and the named provider receive the scene, approved words and recent dialogue. Audio stays on this computer. Lisani [requests a route](https://openrouter.ai/docs/guides/routing/provider-selection) through the displayed provider with data collection and fallback routes disabled. A route can be unavailable with these settings.

## Change or stop a conversation

Choose **Change partner** between turns, then confirm the new partner and scene with **Start conversation**. The previous dialogue stays out of the next request. Your last six answers remain available for review until you leave practice. **Stop reply** ends the connection. It cannot recall a submitted turn. A failure never switches providers or repeats a paid request.

For solo practice choose **Practise on my own** in Settings or **Set up later** during setup. Dictation, microphone testing and the reading tools work independently.

## Check costs

**View usage** opens your provider’s records. Lisani shows an estimate when it can account for the reported usage. If [OpenRouter uses a provider key you linked](https://openrouter.ai/docs/guides/overview/auth/byok), check both accounts for charges. Lisani hides the estimate for those requests. An interrupted or failed request can still incur a charge. Check model access, billing and usage limits before retrying.

For six minutes of submitted audio and four minutes of generated speech, the table prices just the new audio. [Previous turns, cached inputs, text and reasoning](https://developers.openai.com/api/docs/guides/voice-latency-cost) can change the total.

| Model | Per input minute | Per output minute | New audio only |
| --- | ---: | ---: | ---: |
| [GPT-Realtime 2.1 mini](https://developers.openai.com/api/docs/models/gpt-realtime-2.1-mini) | $0.006 | $0.024 | $0.132 |
| [GPT-Realtime 2.1](https://developers.openai.com/api/docs/models/gpt-realtime-2.1) | $0.0192 | $0.0768 | $0.4224 |
| [Gemini 4 Live, paid rates](https://ai.google.dev/gemini-api/docs/pricing#gemini-4-live) | ~$0.005 | $0.018 | ~$0.102 |

With local recognition and playback, [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) bills for text. At standard rates, 10,000 input tokens and 1,000 billed output tokens cost $0.0015.

## Why turns are explicit

[OpenAI Realtime](https://developers.openai.com/api/docs/guides/realtime-conversations#disable-vad), [Gemini Live](https://ai.google.dev/gemini-api/docs/live-guide#disable-automatic-vad) and the local server let Lisani wait for the speaker’s chosen end of turn. See [why a pause can be intentional](research.md#why-the-speaker-ends-the-turn).

[GPT-Live](https://developers.openai.com/api/docs/guides/voice-agents), [Moshi](https://github.com/kyutai-labs/moshi#requirements), [PersonaPlex](https://huggingface.co/nvidia/personaplex-7b-v1) and [MiniCPM-o 4.5’s live demo](https://github.com/OpenBMB/MiniCPM-V/blob/main/docs/minicpm_o4dot5_en.md) support simultaneous listening and speaking. Lisani leaves these modes out so it can keep an entire recording local until the speaker submits it and discard cancelled turns.
