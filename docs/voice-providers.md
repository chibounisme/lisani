# Set up OpenAI for conversations

On **Today**, choose **Set up AI partner** or **OpenAI settings**. In **Settings → Providers**, turn on **Use OpenAI**. You need an internet connection, a microphone and an OpenAI project key. [API billing is separate from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).

1. Choose **Get an API key** to open [OpenAI project keys](https://platform.openai.com/api-keys). Choose **Add key** and paste it into the system prompt. On Windows, use the **Password** field. Adding a key alone makes no request to OpenAI.
2. Choose a **Conversation model**. Switch to the **Conversation** tab for voice, speed, difficulty and turn-taking. To hear a sample, choose **Test voice → Run paid test**. The test uses a fictional scene with the microphone off.
3. Choose **Back to Today**. Write a situation and choose **Start rehearsing** to send the scene to OpenAI.

**Settings** saves your defaults. In a prepared scene or between turns, open **OpenAI settings → Voice and practice** to adjust the same conversation controls. Your changes apply when you choose **Start conversation**.

## Choose what to share

- **GPT-Realtime 2.1 mini** (the default) and **GPT-Realtime 2.1** receive your scene and submitted recordings. Choose the language and voice under **Settings → Conversation**. Lisani [disables automatic turn detection](https://developers.openai.com/api/docs/guides/realtime-conversations#disable-vad) so you can [pause before finishing](research.md#why-the-speaker-ends-the-turn).
- **GPT-6 Luna** receives your scene, approved transcript and recent dialogue. Audio stays on this computer. Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching).

GPT-6 Luna requires on-device English speech recognition. If prompted, choose **Allow English speech recognition**. If recognition is unavailable, you can select a Realtime model. Lisani never switches models automatically.

Speak each answer and check the words before choosing **Send transcript**. Choose **Discard recording** to try again. An installed English voice can read the reply aloud. See [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) for retention details.

## Change or remove a key

Open **Settings → Providers**. Choose **Manage** beside **Key saved** or, if **Use OpenAI** is off, choose **Saved keys**. **Replace** opens a blank prompt. **Cancel** keeps the current key. **Remove → Remove key** removes the OpenAI key from Lisani on this device. To revoke it everywhere, visit [OpenAI project keys](https://platform.openai.com/api-keys).

Turning off **Use OpenAI** or quitting leaves your key in place. If the operating system blocks access, allow access when prompted and choose **Try again**.

### Keys from earlier versions

If you previously selected Gemini or OpenRouter, **Use OpenAI** starts off, even if you saved an OpenAI key. Lisani no longer accesses the other keys. To remove an old key, quit Lisani and delete only its entry in your system’s credential manager.

- In macOS Keychain Access or Windows Credential Manager, look for `app.lisani.desktop.gemini` or `app.lisani.desktop.openrouter`.
- In your Linux keyring, look for **Lisani · Gemini** or **Lisani · OpenRouter**.

## Change or stop a conversation

Between turns, select the **OpenAI settings** gear beside **End conversation**. Choose a model and open **Review scene** to check the details. **Cancel** keeps the current conversation. **Start conversation** closes it and shares the scene again without the previous dialogue. Your last six answers remain available for review until you leave practice.

**Stop reply** ends the connection. It cannot recall a submitted turn. Lisani never repeats a failed paid request automatically.

Choose **End conversation** for review alone. [End with feedback](product.md#feedback-and-progress) uses the current model for one more paid request. GPT-6 Luna receives the scene and the full dialogue again, including all approved answers. Longer conversations can cost more. Realtime uses the existing voice session. Lisani sends no new recording, local measurements or private notes for feedback.

If the complete dialogue exceeds the [review limits](conversation-review.md#preserve-the-complete-exchange), Lisani keeps the local measurements and skips the assessment. **Finish** lets you save the conversation summary and choose one answer to keep.

## Check costs

[Usage](product.md#usage) shows estimates for completed replies on this device. Lisani uses the token counts returned with each reply and stores the estimate at that time. Cached input and audio are already included in token totals. If only some replies have estimates, the total says **partial** and cost averages are unavailable. Earlier practices without usage records don’t appear.

Choose **OpenAI usage** on that page or **Settings → Providers → View usage** to check your OpenAI account. An interrupted or failed request can still incur a charge. Check model access, billing and usage limits before retrying.

Check the rates for your selected model. [Previous turns, cached inputs, text and reasoning](https://developers.openai.com/api/docs/guides/voice-latency-cost) can change the total.
