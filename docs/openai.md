# Use your own OpenAI key

In **Settings**, turn on **Offer OpenAI transcription and coaching**. Leave it off for offline practice. Adding a key sends nothing to OpenAI.

1. Create a [project key](https://platform.openai.com/api-keys) for your own use. Restrict it to the requests you need. Keep it out of recordings, prompts, screenshots and source files. See [OpenAI’s key safety guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
2. Choose **Use key until I quit**. Enter the project key in the native masked prompt. On Windows, put it in **Password** and leave **OpenAI** as the username. Lisani never needs your Windows password. The setup screen passes only your storage choice to the native app. Use a trusted build on a trusted device.
3. **Check model** is optional. It sends your key and the selected model name for a [metadata lookup](https://developers.openai.com/api/reference/resources/models/methods/retrieve/). It sends no practice material and requests no generation. Success leaves billing and request access untested. A restricted key may still work after a failed lookup. [Reading model details and making model requests have separate permissions](https://developers.openai.com/api/docs/guides/rbac).

## Choose what to send

With **Speaking language** set to **English**, review the preview and estimated charge for each request. **Cancel** keeps your work on this device. Once you send, **Stop waiting** closes the preview and ignores the reply. OpenAI may still charge for the request. The same action is unavailable until the request ends.

- **Compare with OpenAI** lets you replay one take. **Send this recording** sends its WAV to [GPT-Transcribe](https://developers.openai.com/api/docs/models/gpt-transcribe) at US$0.0045 per minute. With no active key, this option uses the [local transcription helper](../CONTRIBUTING.md#optional-transcription). **Use this transcript** replaces the words and removes phrase markers. **Keep original** changes nothing.
- **Ask OpenAI for a suggestion** needs an active key in Lisani. **Send this text** sends the displayed task and answer with coaching instructions. [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) costs US$0.10 per million input tokens and US$0.50 per million output tokens at standard rates. The estimate approximates input size and includes the full 256-token output allowance. Actual charges vary.

Lisani looks for a whole sentence of up to 120 characters after the last correction it recognizes. For example, it rejects “I can” from “I can’t publish.” It can suggest moving a later sentence to the start. It withholds suggestions for some contradictions, such as “I can publish” followed by “I can’t publish.” Sentence boundaries and corrections can be ambiguous. **That’s not what I meant** dismisses the idea locally. Correcting the words clears it. Asking again requires another preview.

[OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) list no default abuse log or application state retention for file transcription. For text, Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching). OpenAI may keep text in abuse monitoring logs for up to 30 days by default. Exceptions apply.

## Change or remove a key

**Replace key** changes the active key. **Forget key**, switching off the feature, reloading the window or quitting clears the key from memory. If clearing fails, the switch stays on and the controls stay available so you can try again.

On macOS, **Remember in macOS Keychain** saves the key separately. Choose **Use saved key** after a restart, **Stop using key** to unload it, or **Remove saved key** to delete the Keychain entry. Revoke a compromised key at OpenAI.

If a request fails, [check project access, billing and request limits](https://developers.openai.com/api/docs/guides/error-codes). A timeout may still incur a charge. Lisani never retries automatically. Check [API usage](https://platform.openai.com/usage) before trying again.
