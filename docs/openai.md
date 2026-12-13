# Use your own OpenAI key

Turn on **Settings → Coaching → Use OpenAI** for coaching or a second transcript. [Conversation partners](voice-providers.md#try-openai) have a separate setting. Both features can use the same OpenAI key. Adding a key sends nothing to OpenAI.

1. Create a [project key](https://platform.openai.com/api-keys) for your own use. Restrict it to the requests you need. Keep it out of recordings, prompts, screenshots and source files. See [OpenAI’s key safety guidance](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety).
2. Choose **Use key until I quit** for a session or **Save in Keychain** on Mac (**Save securely** on Windows and Linux) to reconnect on launch. Enter the project key in the system prompt. On Windows put it in **Password** and leave **OpenAI** as the username. Lisani never needs your Windows password.
3. **Check access → Check model** is optional. It sends your key and the selected model name for a [metadata lookup](https://developers.openai.com/api/reference/resources/models/methods/retrieve/). It sends no practice material and requests no generation. Success leaves billing and request access untested. A restricted key may still work after a failed lookup. [Reading model details and making model requests have separate permissions](https://developers.openai.com/api/docs/guides/rbac).

## Choose what to send

With **Speaking language** set to **English**, review the preview and estimated charge for each request. **Cancel** keeps your work on this device. Once you send, **Stop waiting** closes the preview and ignores the reply. OpenAI may still charge for the request. The same action is unavailable until the request ends.

### Coaching

After an English answer, choose **Ask OpenAI…** to review the task and your words. Choose **Clarity**, **Wording and grammar** or **Choose for me**. For a recording you can add the take length, estimated speech time and the start and end of the longest measured pause. Selecting **Include timing** on a take with a pause unlocks **Pacing**. **Send this text** sends the displayed material with coaching instructions. The recording stays here.

[GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) lists US$0.10 per million input tokens and US$0.50 per million output tokens at standard rates. The estimate approximates input size and includes the limit of 448 output tokens. Actual charges vary.

A suggestion includes a sentence from your answer and one thing to try aloud. The checks can reject a shortened quote such as “I can” for “I can’t publish.” They can miss a change in meaning. **Dismiss** removes the suggestion. Editing the answer clears it. Each request needs a fresh preview.

### A second transcript

Turn on **Use OpenAI** in Settings. **Compare with OpenAI** lets you replay one take. If you have no active key, connect one or explicitly choose **Other options → Use local helper** with the [helper running](../CONTRIBUTING.md#optional-transcription).

**Send this recording** sends one WAV to [GPT-Transcribe](https://developers.openai.com/api/docs/models/gpt-transcribe) at US$0.0045 per minute. **Use this transcript** replaces the words and clears the phrase markers. **Keep original** changes nothing.

[OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) list no default abuse log or application state retention for file transcription. For text, Lisani requests no stored response and [disables prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching). OpenAI may keep text in abuse monitoring logs for up to 30 days by default. Exceptions apply.

## Change or remove a key

**Replace key** changes the key for both features. **Forget key** clears a session key. Reloading or quitting also clears it. **Stop using key** disconnects a saved key without deleting it. Open **Saved key** to reconnect or remove it. Turning off coaching leaves the key connected if OpenAI is your conversation partner.

Saved keys use [macOS Keychain](https://developer.apple.com/documentation/security/adding-a-password-to-the-keychain), [Windows Credential Manager](https://learn.microsoft.com/windows/win32/api/wincred/ns-wincred-credentialw) or a [Secret Service keyring](https://specifications.freedesktop.org/secret-service/latest-single/) on Linux. Only native code handles the secret. If the key store is locked, unlock it or choose **Use key until I quit**.

**Remove saved key → Remove key** deletes the local entry and disconnects the active key. Revoke a compromised key at OpenAI.

If a request fails, [check project access, billing and request limits](https://developers.openai.com/api/docs/guides/error-codes). A timeout may still incur a charge. Lisani never retries automatically. Check [API usage](https://platform.openai.com/usage) before trying again.
