# Use your own OpenAI key

Turn on **Settings → Coaching → Use OpenAI** for coaching or a second transcript. [Conversation partners](voice-providers.md#try-openai) have a separate setting. OpenAI conversations, coaching and transcription share one key. Adding a key sends nothing to OpenAI.

1. Create a [project key](https://platform.openai.com/api-keys) for your own use. Restrict it to the requests you need. Keep it out of recordings, prompts, screenshots and source files. See [OpenAI’s key safety guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
2. Choose **Add key** and paste your project key in the prompt. On Windows, use the **Password** field and leave **OpenAI** as the username. Choose **Save key** on Mac or Linux, or **OK** on Windows. **Key saved** means Lisani can use it again on this device.
3. **Check access → Check model** is optional. It sends your key and the selected model name for a [metadata lookup](https://developers.openai.com/api/reference/resources/models/methods/retrieve/). It sends no practice material and requests no generation. Success leaves billing and request access untested. A restricted key may still work after a failed lookup. [Reading model details and making model requests have separate permissions](https://developers.openai.com/api/docs/guides/rbac).

## Choose what to send

For English answers with an OpenAI partner, turn on **English transcripts** and review the preview for each request. **Cancel** keeps your work on this device. Once you send, **Stop waiting** closes the preview and ignores the reply. OpenAI may still charge for the request. The same action is unavailable until the request ends.

### Coaching

After an English answer, choose **Ask OpenAI…** to review the task and your words. Choose **Clarity**, **Wording and grammar** or **Choose for me**. For a recording you can add the take length, estimated speech time and the start and end of the longest measured pause. Selecting **Include timing** on a take with a pause unlocks **Pacing**. **Send this text** sends the displayed material with coaching instructions. The recording stays here.

[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) lists US$0.10 per million input tokens and US$0.50 per million output tokens at standard rates. The estimate approximates input size and includes the limit of 448 output tokens. Actual charges vary.

A suggestion includes a sentence from your answer and one thing to try aloud. The checks can reject a shortened quote such as “I can” for “I can’t publish.” They can miss a change in meaning. **Dismiss** removes the suggestion. Editing the answer clears it. Each request needs a fresh preview.

### A second transcript

Turn on **Use OpenAI** in Settings. **Compare with OpenAI** lets you replay one take. If you haven’t added a key, choose **Add key** or **Other options → Use local helper** with the [helper running](../CONTRIBUTING.md#optional-transcription).

**Send this recording** sends one WAV to [GPT-Transcribe](https://developers.openai.com/api/docs/models/gpt-transcribe) at US$0.0045 per minute. **Use this transcript** replaces the words and clears the phrase markers. **Keep original** changes nothing.

[OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) list no default abuse log or application state retention for file transcription. For text, Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching). OpenAI may keep text in abuse monitoring logs for up to 30 days by default. Exceptions apply.

## Change or remove a key

Open **Settings → Providers** and choose **Saved keys**. If you see **Key saved** next to your partner, choose **Manage** instead. The list opens below the button and keeps the key values hidden. Switching partners, turning off coaching or quitting keeps your keys on this device.

![Saved keys with Replace and Remove buttons for OpenAI, Google Gemini and OpenRouter](assets/saved-keys.png)

- **Replace** opens a blank prompt for a new key. **Cancel** keeps the current one.
- **Remove** shows a confirmation in the list. **Remove key** removes that provider’s key from Lisani on this device. Other providers keep their keys. To revoke the key everywhere, visit the provider’s website.

If Lisani can’t access a saved key, allow access when prompted and choose **Try again**.

If a request fails, [check project access, billing and request limits](https://developers.openai.com/api/docs/guides/error-codes). A timeout may still incur a charge. Lisani never retries automatically. Check [API usage](https://platform.openai.com/usage) before trying again.
