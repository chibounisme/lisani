# Set up OpenAI for conversations

[First launch](product.md) requires an OpenAI project key and microphone access. Setup makes no request to OpenAI. Conversations require an internet connection. [API billing is separate from ChatGPT](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).

If you need a key, choose **Get an API key** to open [OpenAI project keys](https://platform.openai.com/api-keys). Create a secret key for your project and copy it into the masked **OpenAI API key** field in Lisani.

During setup, the main window briefly holds the first key you enter. **Continue** clears the field and sends the key to Lisani’s native code, which checks its format and saves it in this device’s credential manager. Lisani keeps the key out of browser storage and makes no request to OpenAI to test it.

If a key is already saved, **Continue** loads it without displaying it. To use a different key, choose **Replace** and enter it in the masked system prompt.

The last step asks **What would you like to practise?** You can describe a conversation or leave the box empty. Complete the microphone check and choose **Finish setup**. Your draft appears on **Today**. It stays in memory until you use it or close the app.

After setup, open **Settings → Providers** to turn **Use OpenAI** back on or add a missing key. Open the **Conversation** tab to set the voice, speaking speed, difficulty and turn-taking.

On **Today**, describe your situation and choose **Review scene**. In **Conversation partner**, enter one name or role, such as “my team lead”. You can mention other people in the situation. Lisani checks the fields on this device. You play yourself and the model plays the person you chose.

Check both fields before choosing **Start conversation**. This sends the situation and partner to OpenAI and can incur charges before you speak. With **Natural conversation**, the microphone starts streaming after the first question. Leave out private details you don’t want to share.

If you see **Live audio is unavailable**, the system webview lacks a required audio or connection feature. Lisani stops before contacting OpenAI. Select the red phone and confirm **Hang up** to return to your scene. Check for system updates before trying again.

To hear a voice before starting, choose **Test voice** in **Settings → Conversation**. **Cancel** closes the prompt. **Run paid test** requests a short greeting without your draft. Your microphone stays off. If you choose **Stop test**, a request already sent can still cost money.

## Choose what to share

When you finish setup, Lisani saves only your name in [`profile.json`](engineering.md#local-files) on this device. Lisani leaves your profile out of the scene. Share only what you’re comfortable sending in the two scene fields and your answers.

Lisani uses [GPT-Live 1.2](https://developers.openai.com/api/docs/models/gpt-live-1.2) for the conversation, transcript and review. There is no fallback model or separate speech recognizer. The native app uses your key to create a [WebRTC session](https://developers.openai.com/api/docs/guides/voice-webrtc?api=live). It sends the connection offer, practice instructions, voice settings and the scene to OpenAI.

Choose **Settings → Conversation → Turn-taking** before the call. The mode determines when OpenAI receives your microphone audio and any camera frames.

- **Natural conversation** is the default for new profiles. After the first question, audio streams whenever the microphone is unmuted. This can include background sounds. GPT-Live decides when to reply. **Mute microphone** or **Esc** stops capture. Muting, discarding a local take or hanging up can’t recall anything already sent.
- **Take your time** and **Hold to talk** keep each take on your device until you [finish the turn](product.md#manual-replies). Press **Esc** while recording to discard it. Lisani checks the completed take locally and sends it only if it passes. Sending takes about the length of the recording.

The camera starts off for every conversation. On supported Macs, choose **Turn on camera** and allow access if prompted. In **Natural conversation**, frames stream with your audio. In a manual mode, they accompany the recording you send. Anyone or anything in view can appear in those frames. Choose **Turn off camera** to stop sharing them. Windows and Linux support audio only.

Lisani checks the signal before using an answer for replay, saving or feedback. In **Natural conversation**, this check happens after streaming has begun. Your partner may have heard an answer even if it fails the check and you can’t replay it.

The app sets `store` to `false` and uses client delegation without requesting another AI model. Check [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) for provider retention. Saving or deleting a practice in Lisani controls the local copy.

## Change or remove a key

Open **Settings → Providers**. Choose **Manage** beside **Key saved** or, if **Use OpenAI** is off, choose **Saved keys**. After setup, **Add key** and **Replace** open a masked system prompt. On Windows, paste the key into the Password field. **Cancel** keeps the current key. **Remove → Remove key** removes the OpenAI key from Lisani on this device. To revoke it everywhere, visit [OpenAI project keys](https://platform.openai.com/api-keys).

Turning off **Use OpenAI** or quitting leaves your key in place. If the operating system blocks access, allow access when prompted and choose **Try again**.

Lisani remembers that you finished setup even if you remove your key. To reconnect, add a key in **Settings → Providers**.

### Keys from earlier versions

If you previously selected Gemini or OpenRouter, add or reuse an OpenAI key during setup and choose **Continue**. Lisani no longer accesses the other keys. To remove an old key, quit Lisani and delete only its entry in your system’s credential manager.

- In macOS Keychain Access or Windows Credential Manager, look for `app.lisani.desktop.gemini` or `app.lisani.desktop.openrouter`.
- In your Linux keyring, look for `Lisani · Gemini` or `Lisani · OpenRouter`.

## Change or stop a conversation

Select **OpenAI settings** in the call. Opening settings stops live capture. Adjust **Voice and practice** or open **Review scene** to edit the situation and partner. **Cancel** keeps the current conversation. **Start conversation** closes it and sends the new scene without the previous dialogue. The camera starts off again. The new opening reply can cost money. Your last six answers remain available for review until you leave practice.

An idle connection closes after three minutes between turns. Active recording pauses that timer. Time spent connected while muted or deciding whether to [hang up](product.md#feedback-and-progress) still counts toward [costs](#check-costs).

If you interrupt a reply, Lisani skips feedback. If you confirm **Hang up** between turns after a completed exchange, Lisani asks GPT-Live for a private review when you’re online. The same paid session continues while you wait. **Stop waiting** opens local review without waiting for feedback. Lisani sends no new recording, private notes or local measurements for the review.

After a failed request, confirm **Hang up** to return to your scene. Lisani never repeats a failed paid request automatically.

The review can describe possible repetitions, prolonged sounds, restarts, blocks, pace, wording and grammar. A possible visual block needs both audible and visible evidence. These checkpoints can be missing, mistimed or wrong. Listen to the original answer before acting on a suggestion. Spoken audio cannot establish spelling. Lisani checks review coverage for up to 100 answers. You can keep practising beyond that point. If feedback cannot be validated, local measurements remain available. See [how the review works](conversation-review.md).

[Choose what to keep](product.md#choose-what-to-keep) when you finish. Saving a summary keeps available AI ratings. **Keep the scene, partner and feedback** also saves the situation, partner, answer number, explanations, answer references and suggestion. Recording, text and camera frames have separate controls. By default, keeping a recording saves the selected answer. You can include the other available answers from that conversation, up to six in total. The same text and camera choices apply to all included answers. Keeping the recording and original text allows phrase replay when timings are available. Review the recording and camera choices before saving sensitive material.

If you keep the scene, the partner’s name or role appears in **Progress**. Open the saved practice to see its [details](engineering.md#saved-reviews) without another OpenAI request.

## Check costs

[Usage](product.md#usage) estimates GPT-Live costs from elapsed session time on this device. Conversations and voice tests each start a paid session. [GPT-Live 1.2 pricing](https://developers.openai.com/api/docs/models/gpt-live-1.2) is $0.05 per active minute for audio and $0.07 per minute while sharing video. One minute with 30 seconds of video is about $0.06. Waiting, recording, sending your answer and receiving feedback can all count toward active time.

[WebRTC initialization](https://developers.openai.com/api/docs/guides/voice-latency-cost?api=live) charges 15 seconds of voice up front and credits that time toward the running session. Lisani records the initial estimate after a successful connection offer, then updates that row on session close. An interruption can leave only the initial estimate. Network delays, partial video and failed requests can also make estimated and billed amounts differ.

Earlier token-based estimates remain available. **Partial** means some records lack estimates. Cost averages are unavailable for those results. Earlier practices without usage records don’t appear.

Choose **OpenAI usage** on that page to check your OpenAI account. When OpenAI is enabled and Lisani can access the key, **Settings → Providers → View usage** opens the same page. An interrupted or failed request can still incur a charge. Check model access, billing and usage limits before retrying.
