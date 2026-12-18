# Set up OpenAI for conversations

[First launch](product.md#your-first-call) requires an OpenAI project key and microphone access. Choose **Finish setup** to open **Today** without starting a call. Conversations require an internet connection. [API billing is separate from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).

If you need a key, choose **Get an API key** to open [OpenAI project keys](https://platform.openai.com/api-keys). Create a secret key for your project and copy it into the masked **OpenAI API key** field in Lisani.

During setup, the main window briefly holds the first key you enter. **Continue** clears the field and sends the key to Lisani’s native code, which checks its format and saves it in this device’s credential manager. Lisani keeps the key out of browser storage and makes no request to OpenAI to test it.

If a key is already saved, **Continue** loads it without displaying it. To use a different key, choose **Replace** and enter it in the masked system prompt.

After setup, open **Settings → Providers** to turn **Use OpenAI** back on, add a missing key or choose a [Conversation model](#choose-what-to-share). Open the **Conversation** tab to set the voice, speaking speed, difficulty and turn-taking.

Choose **Today** in the sidebar. Check your draft before choosing **Start rehearsing**. Starting sends your scene to OpenAI and can incur charges before you speak.

To hear a voice before starting, choose **Test voice** in **Settings → Conversation**. **Cancel** closes the prompt. Choose **Run paid test** to hear your partner ask about a fictional appointment. Your microphone stays off. If you choose **Stop test**, a request already sent can still cost money.

**Settings** saves your defaults. In a prepared scene, open **OpenAI settings → Voice and practice** to adjust the controls. Choose **Done** to return to the scene. Your choices become the defaults when you choose **Start conversation**.

## Choose what to share

When you finish setup, Lisani saves your name and gender choice in [`profile.json`](engineering.md#local-files) on this device. **Start call** sends a fixed introductory scene to OpenAI. Your profile stays local. Share only what you’re comfortable sending in your answers.

- **GPT-Realtime 2.1 mini** (the default) and **GPT-Realtime 2.1** receive your scene and submitted recordings. Choose the language and voice under **Settings → Conversation**. Lisani [disables automatic turn detection](https://developers.openai.com/api/docs/guides/realtime-conversations#disable-vad) so you can [pause before finishing](research.md#why-the-speaker-ends-the-turn).
- **GPT-6 Luna** receives your scene, approved transcript and recent dialogue. Audio stays on this computer. Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching).

For [feedback](#change-or-stop-a-conversation), GPT-6 Luna also receives the full approved dialogue. It requires on-device English speech recognition. If prompted, choose **Allow English speech recognition**. If recognition is unavailable, you can select a Realtime model. Lisani never switches models automatically.

With GPT-6 Luna, listen back on **Check your words**. Choose **Send transcript** to submit the words or **Discard recording** to try again. An installed English voice can read the reply aloud. See [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) for retention details.

## Change or remove a key

Open **Settings → Providers**. Choose **Manage** beside **Key saved** or, if **Use OpenAI** is off, choose **Saved keys**. After setup, **Add key** and **Replace** open a masked system prompt. On Windows, paste the key into the Password field. **Cancel** keeps the current key. **Remove → Remove key** removes the OpenAI key from Lisani on this device. To revoke it everywhere, visit [OpenAI project keys](https://platform.openai.com/api-keys).

Turning off **Use OpenAI** or quitting leaves your key in place. If the operating system blocks access, allow access when prompted and choose **Try again**.

Lisani remembers that you finished setup even if you remove your key. To reconnect, add a key in **Settings → Providers**.

### Keys from earlier versions

If you previously selected Gemini or OpenRouter, add or reuse an OpenAI key during setup and choose **Continue**. Lisani no longer accesses the other keys. To remove an old key, quit Lisani and delete only its entry in your system’s credential manager.

- In macOS Keychain Access or Windows Credential Manager, look for `app.lisani.desktop.gemini` or `app.lisani.desktop.openrouter`.
- In your Linux keyring, look for `Lisani · Gemini` or `Lisani · OpenRouter`.

## Change or stop a conversation

Between turns, select the **OpenAI settings** gear beside the microphone. Choose a model, adjust **Voice and practice** or open **Review scene**. You can rewrite a personal rehearsal in the same text box. The introductory call and other prepared scenes have fixed topics. **Cancel** keeps the current conversation. **Start conversation** closes it and sends the scene again without the previous dialogue. The new opening reply can cost money. Your last six answers remain available for review until you leave practice.

**Stop reply** ends the conversation and returns to setup. If you recorded an answer, choose **Review my answers** to listen back. After a failed request, **Back to setup** lets you start again. Lisani never repeats a failed paid request automatically.

**End conversation** or **Esc** between turns automatically [requests feedback](product.md#feedback-and-progress) after a completed exchange with this partner. This final request is billed separately. Ending offline or interrupting a reply skips it. GPT-6 Luna receives the scene and the full dialogue again, including all approved answers. Longer conversations can cost more. Realtime uses the existing voice session. Lisani sends no new recording, local measurements or private notes for feedback.

If the complete dialogue exceeds the [review limits](conversation-review.md#preserve-the-complete-exchange), Lisani keeps the local measurements and skips the assessment. [Choose what to keep](product.md#choose-what-to-keep) when you finish.

## Check costs

[Usage](product.md#usage) shows estimates for completed replies on this device. Lisani uses the token counts returned with each reply and stores the estimate at that time. Cached input and audio are already included in token totals. If only some replies have estimates, the total says **partial** and cost averages are unavailable. Earlier practices without usage records don’t appear.

Choose **OpenAI usage** on that page to check your OpenAI account. When OpenAI is enabled and Lisani can access the key, **Settings → Providers → View usage** opens the same page. An interrupted or failed request can still incur a charge. Check model access, billing and usage limits before retrying.

Check the rates for your selected model. [Previous turns, cached inputs, text and reasoning](https://developers.openai.com/api/docs/guides/voice-latency-cost) can change the total.
