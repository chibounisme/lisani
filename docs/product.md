# Rehearse a conversation

## Try a sample call

The sample call is a real OpenAI conversation. You’ll need an internet connection, an OpenAI API key and a microphone. Choose **Skip to Today** at any step. To return later, open **Settings → General → Sample call and setup**.

1. On **Set up OpenAI**, open **I need an API key** for help creating one. Choose **Add key** and paste your key into the system prompt. Once the key is saved, choose **Use OpenAI**.
2. On **Set up your microphone**, select a connected input and check access. Choose **Done** when ready.
   - On Mac, choose **Allow microphone** if asked. This grants permission without recording. If access was denied, choose **Open System Settings**, allow Lisani and return.
   - On Windows and Linux, choose **Check microphone**. Lisani briefly opens the input locally without saving or sending audio.
3. Finish the sentence “I want to **move an appointment** so that I can **fit it around work**.” Scroll over either highlighted phrase or select it and use the arrow keys. The second phrase offers goals for the situation you chose.
4. Choose **Start sample call** to send the scene to OpenAI. API charges can begin here. When your partner replies, choose **Start speaking** to [answer in your own time](#answer-in-your-own-time).

## Start an AI conversation

On **Today**, write one sentence about the situation, such as “I need to ask my manager for more time.” **Enter** adds a line. Open **Listener and goal** if you want to add details. Leave out names, keys and anything you don’t want to send.

Choose **Set up AI partner** or **OpenAI settings** to open **Settings → Providers**. Turn on **Use OpenAI**, [add your API key](voice-providers.md) and choose a model. Select the **Conversation** tab to change your partner’s voice or speaking speed. **Back to Today** or **Esc** returns to your draft without sending it.

Choose **Start rehearsing** for your own scene. For a ready-made AI conversation, open **Practice** and choose **Practice call**, **Job interview** or **Say no to a friend**. Check the listener and goal, then choose **Start conversation**. You can also start **Practice call** from Today.

To change the model for a prepared scene, open **OpenAI settings** and choose **Done** to return. Your choice becomes the default when you start.

If microphone setup appears, check access and select a connected input. Choose **Done** to return to your scene. Start again to send the scene to OpenAI. This may cost money.

In **Settings → General → Theme**, choose **System**, **Light** or **Dark**. The background waves pause while you type and stay still when you turn on reduced motion.

## Answer in your own time

Every answer starts with your voice. Choose **Start speaking** and answer aloud. The bars show the microphone signal. Select the microphone name to change inputs before or during your answer. The change applies to this conversation. Set your usual input in **Settings → General**.

![A sample conversation with Done speaking, the input selector, signal and live words](assets/recorder.jpg)

- With **Take your time**, pause within the two-minute turn limit. Choose **Done speaking** to finish. Realtime models receive the recording. With GPT-6 Luna, listen back and check the words before choosing **Send transcript**. If the words are wrong, choose **Discard recording** and speak again.
- Press **Esc** while recording to discard the current take. To start or finish from the keyboard, press Command Return on Mac or Ctrl Enter on Windows and Linux.
- If the microphone is unavailable, check the selected input and microphone permissions, then choose **Start speaking** again. You can also end the conversation.

Set **Turn-taking** in **Settings → Conversation**. **Hold to talk** finishes when you release the shortcut. **Natural conversation** finishes after the selected silence. Use **Keep talking** for more time. Changing the microphone during a turn puts you back in control of when it ends.

## Feedback and progress

Choose **End conversation** for local review without another request. After your first completed exchange, **End with feedback** asks the same partner to assess the whole conversation in [one extra paid reply](voice-providers.md#change-or-stop-a-conversation). **Stop waiting** goes straight to Review. The request may still cost money.

**AI assessment** gives separate judgments for **Message clarity**, **Relevance** and **Goal achieved**. Look for a reason and the answers behind each judgment, then **Try this next**. The [same rubric](conversation-review.md#use-the-same-questions-in-every-scene) applies in every scene. If you leave your goal blank, **Goal achieved** shows **Insufficient evidence**. If the partner loses part of the conversation, you still get local review.

Open **Conversation benchmark** for the totals across all your completed answers with this partner. A new partner starts a separate conversation. Compare speech time, pauses and, when available, English pace and changes in pitch and volume at the ends of your answers. Rates exclude silence before the first and after the last detected speech in each answer. The counts beside ending estimates show how many answers could be measured. A pause can be deliberate. [These measurements](conversation-review.md#measure-delivery-on-the-device) cannot diagnose stuttering or identify mispronounced words.

Save a summary, then repeat the scene. **Previous** shows the last conversation with the same scene, language, model, difficulty, turn-taking mode and benchmark version. For a personal rehearsal, check **Same task and goal** only if the earlier attempt matches.

**Review** keeps the last six recordings for replay. Select an answer to see the partner’s question. Open **Timing and delivery** to hear a gap or an ending and compare the individual recording with a saved answer. This comparison uses the full recording, including quiet time, and matches the scene, language and first answer or follow-up.

If your computer supports on-device English speech recognition, **Settings → General → Live captions** controls live words and local transcripts for Realtime models. With automatic review on, Lisani can transcribe each completed answer as you go. Conversation pace needs words for every answer. You can hide live words beside the signal for one turn. [GPT-6 Luna](voice-providers.md#choose-what-to-share) always needs your approval of the words before sending.

An approved English transcript keeps its phrase markers and pace estimate even with captions off. **Edit transcript** changes the words in Review, clears the phrase markers for that answer and removes feedback for that conversation. Your recording and the answer already sent stay the same.

### Choose what to keep

Choose **Finish** to pick what to save. Pick a completed answer to save its timing along with the conversation totals, partner settings and any AI labels. The summary leaves out the dialogue, AI reasons and suggestion. Under **Your ratings and note**, you can rate how clearly you made your point, how easily you found the words and how comfortable you felt. You can skip any rating. Recording, text and a private note are optional. **Back to review** returns to the same answer and drops the unsaved choices.

Choose **Save and finish** to keep one answer. To leave without a summary, clear the save option and choose **Finish without saving**. To discard everything from Review, choose **End practice** beside **Finish**, then **Discard session**. **Continue** keeps your answers open.

![Saved to Progress with a View button](assets/save-notice.png)

Open a practice in **Progress** to revisit it. **Back to Progress** or **Esc** returns to your place in the list. Choose **Delete → Delete practice** to remove one entry or **Clear history → Delete all practices** to remove them all.

Open **Conversation benchmark** to compare whole conversations or **Measurements** to compare individual answers. Older summaries stay readable. Only summaries with conversation totals enter the whole-conversation comparison. **Your rehearsal** groups personal scenes together. The situation, listener and goal stay out of history, so the topics may differ. [Local storage](engineering.md#local-files) and OpenAI retention are separate.

## Usage

Choose **Usage** in the sidebar or press Command 4 on Mac or Ctrl 4 on Windows and Linux. Pick a date range and model. Select **Estimated cost**, **Sessions**, **Replies** or **Tokens** to change the chart. Point to a bar or use the arrow keys to read its value.

Open **Activity and token details** for averages, recorded answer time and a breakdown by reply type. Under **By session**, expand a row to see each reply. Lisani groups replies by the local date of the first completed reply. Changing partners starts another session. Each paid voice test also counts as a session.

[Usage statistics](voice-providers.md#check-costs) stay on this device even when you choose **Finish without saving**. They exclude keys, scenes, recordings and text. **Clear usage → Delete usage** removes every date and model, including any hidden by filters. Saved practices in Progress stay in place.

## Quick breath

Choose **Quick breath** from Today, Practice or the tray. Pick a **Rhythm** and **Duration**, then choose **Start**. The four-second countdown comes before your one or five minutes. The rhythm stays fixed for that session.

Follow the wave up as you breathe in and down as you breathe out. The large number counts down each cue. The clock beside **Pause** shows the time left in the session. Choose **Resume** to continue or **Done** to leave.

Quick breath works offline without a microphone, key or speech model. If you lose the connection mid-conversation, reconnect to continue. Lisani won’t send an answer automatically when you reconnect.
