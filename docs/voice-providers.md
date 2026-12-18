# Choose a conversation partner

On **Today**, choose **Set up AI partner** or your current partner’s settings to open **Settings → Providers**. Select a partner, then choose **Back to Today** to return to the draft. Changes you make in a prepared scene or between turns apply when you choose **Start conversation**. All partners require internet access and a provider key.

In **Settings → Providers**, choose a **Conversation partner**. If the provider offers more than one model, select a **Conversation model**. Use **Settings → Conversation** for language, voice, speed, difficulty and turn-taking. Voice models accept recordings or typed replies. Text models accept words you approve. For those models you can type in English or download the English speech model to transcribe your answer on this device. An installed system voice can read the reply aloud.

## Try OpenAI

1. In **Settings → Providers**, choose **OpenAI**. The default model is **GPT-Realtime 2.1 mini**. You can speak without downloading English. [API billing is separate from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
2. Choose **Get an API key** to open [OpenAI project keys](https://platform.openai.com/api-keys). Choose **Add key** and paste it into the system prompt. On Windows, use the **Password** field. Adding a key alone makes no provider request.
3. To hear a sample, choose **Settings → Conversation → Test voice → Run paid test**. The test uses a fictional scene with the microphone off.
4. Write a situation on **Today** and choose **Start rehearsing**. OpenAI receives the scene and each submitted recording or typed reply. [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) describe default abuse monitoring and exceptions.

**GPT-Realtime 2.1** offers the same controls. With **GPT-6 Luna · Text**, your audio stays on this computer. Check or edit the English transcript before **Send reply**. The text model receives the scene, approved words and recent dialogue. Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching).

OpenAI conversations and [coaching](openai.md) share one key. Other providers have separate keys. See [Saved keys](openai.md#change-or-remove-a-key) to replace or remove one.

## Connect another provider

- **Google Gemini → Gemini 4 Live** uses a [Google AI Studio key](https://aistudio.google.com/apikey). Read [Google’s terms](https://ai.google.dev/gemini-api/terms). Lisani asks adults to confirm professional use, an eligible region and a paid project. Google receives the scene and submitted recordings or typed replies. Keep private details out of the scene. Lisani cannot verify your account’s billing status.
- **OpenRouter** uses [its own key](https://openrouter.ai/settings/keys) and credits. Select GPT-6 Luna through OpenAI or Gemini 3.1 Flash Lite through Google Vertex AI. OpenRouter and the named provider receive the scene, approved words and recent dialogue. Audio stays on this computer. Lisani [limits routing](https://openrouter.ai/docs/guides/routing/provider-selection) to the displayed provider, denies data collection and disables fallback routes. A route can be unavailable with these settings.

## Change or stop a conversation

Between turns, choose **Conversation settings** beside **End conversation**. Choose a partner and open **Review scene** to check the details. **Cancel** keeps the current conversation. **Start conversation** closes it and shares the scene with the new partner. The previous dialogue stays out of the next request. Your last six answers remain available for review until you leave practice. **Stop reply** ends the connection. It cannot recall a submitted turn. A failure never switches providers or repeats a paid request.

Choose **End conversation** to review your answers. **Finish** lets you choose one answer to save.

## Check costs

**Settings → Providers → View usage** opens your provider’s records. Lisani shows an estimate when it can account for the reported usage. An interrupted or failed request can still incur a charge. Check model access, billing and usage limits before retrying.

Check the provider’s rates for your selected model. [Previous turns, cached inputs, text and reasoning](https://developers.openai.com/api/docs/guides/voice-latency-cost) can change the total.

## Why turns are explicit

Both [OpenAI Realtime](https://developers.openai.com/api/docs/guides/realtime-conversations#disable-vad) and [Gemini Live](https://ai.google.dev/gemini-api/docs/live-guide#disable-automatic-vad) let Lisani wait for the speaker’s chosen end of turn. See [why a pause can be intentional](research.md#why-the-speaker-ends-the-turn).
