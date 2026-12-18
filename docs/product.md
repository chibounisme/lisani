# Rehearse a conversation

## Change the app language

Choose **English** or **العربية** at the top of any setup screen. The language buttons are on the right in English and on the left in Arabic. After setup, open **Settings → General → App language**. To switch back from Arabic, open **الإعدادات**, select **عام**, then choose **English** under **لغة التطبيق**.

Lisani remembers your choice on this device. Arabic moves the sidebar to the right and uses digits 0–9. The app and tray menus change language too. You can switch languages without losing a draft or changing a saved note.

To practise speaking a different language, use **Settings → Conversation → Partner language** with a voice model. Your choice of app language leaves this setting unchanged. Live captions and on-device transcription still require English.

## Your first call

First launch requires an [OpenAI API key](voice-providers.md) and microphone access. If you’re upgrading from a version that let you skip setup, complete these steps once. You can use a key already saved on this device.

1. On **Welcome to Lisani**, choose **Get started**. Under **Name**, enter what you’d like Lisani to call you. Pick an option under **Gender**, such as **Prefer not to say**, then choose **Continue**.
2. On **Set up OpenAI**, choose **Get an API key** if you need to create one. Paste it into the masked **OpenAI API key** field and choose **Continue** to [save it on this device](voice-providers.md). If Lisani finds a saved key, choose **Continue** and allow access if prompted.
3. On **Your first call**, check your microphone.
   - On Mac, choose **Allow microphone** if asked, then select your input. This grants permission without recording. If access was denied, choose **Open System Settings**, allow Lisani and return.
   - On Windows and Linux, select your input and choose **Check microphone**. Lisani briefly opens the input during setup and again before the call. Neither check saves or sends audio.
4. Once your microphone is ready, choose **Finish setup** to open **Today** without a paid request, or go online and choose **Start call**. Starting the call checks the input again and sends the introductory scene to OpenAI. Charges can begin before you speak.

On the microphone or key screen, **Back** or **Esc** returns to the previous step. The introductory call is available only during setup. Later launches open **Today**.

The introductory call asks you to introduce yourself and say why you want to use Lisani. Select the microphone to **Start speaking**. Try “Hi, I’m Mira. I want to practise speaking up in meetings.” Your profile stays on this device. Share only what you’re comfortable [sending to OpenAI](voice-providers.md#choose-what-to-share). Press **Esc** to discard your take or select the square to [finish your turn](#answer-in-your-own-time).

After the reply, select the phone icon to **End conversation**. If you’re online, this requests [paid feedback](#feedback-and-progress). Choose **Play answer** beside the waveform to listen back. [Choose what to keep](#choose-what-to-keep) when you finish.

## Start an AI conversation

On **Today**, describe the conversation under **What do you want to say?** You can include who you’re speaking to and what you want in one sentence, like “I need to ask my manager for one more day.” **Enter** adds a line. Leave out names, keys and anything you don’t want to send.

To change the model, open **Settings → Providers** from the sidebar. Choose **Today** to return to your draft.

![Today shows one text box with an example request and a Start rehearsing button.](assets/today.jpg)

Starting a conversation sends the scene to OpenAI and can cost money.

- For your own scene, choose **Start rehearsing**.
- For a prepared scene, open **Practice** and choose **Practice call**, **Job interview** or **Say no to a friend**. You can also open **Practice call** from Today. Check the listener and goal, then choose **Start conversation**.

If **Start rehearsing** opens **Providers**, [connect OpenAI](voice-providers.md). Use the back button or press **Esc** to return to **Today** without sending your draft. When you’re ready, choose **Start rehearsing** again.

If **Set up your microphone** appears, allow access and select a connected input. If the list is empty, connect a microphone and choose **Check again**. Choose **Done** to return to your scene, then start again. **Cancel** returns without starting the conversation.

In **Settings → General → Theme**, choose **System**, **Light** or **Dark**. The background waves pause while you type and stay still when you turn on reduced motion.

## Answer in your own time

Select the microphone at the bottom of the call to **Start speaking**. The bars below the question show the microphone signal. Select the microphone name to change inputs before or during your answer. The change lasts until you leave practice. Set your usual input in **Settings → General → Microphone**.

- With **Take your time**, select the stop square before the two-minute limit. If time runs out, Lisani discards the take without sending it.
- For [Realtime models](voice-providers.md#choose-what-to-share), the square means **Send reply**. Lisani checks the audio before sending it. For GPT-6 Luna, it means **Review transcript**. Listen back and check the words before choosing **Send transcript**. If the words are wrong, choose **Discard recording** and speak again.
- Press **Esc** while recording to discard the current take. In **Take your time** or **Natural conversation**, press Command Return on Mac or Ctrl Enter on Windows and Linux to start or finish a turn.
- If the microphone is unavailable, check the selected input and microphone permissions, then choose **Start speaking** again. You can also end the conversation.
- If you see **Reconnect to reply**, reconnect before starting your turn. Lisani won’t send an answer automatically when you reconnect.

Set **Turn-taking** in **Settings → Conversation**. With **Hold to talk**, hold the shortcut to speak and release it to finish. **Natural conversation** finishes after the silence you set in **Wait after speech**. If you choose **Keep talking** or open the microphone picker while recording, select the stop square to finish that turn.

## Feedback and progress

Between turns, select the phone icon (**End conversation**) or press **Esc**. After a completed exchange with this partner, Lisani automatically [requests feedback](voice-providers.md#change-or-stop-a-conversation) if you’re online. This is a paid request. **Stop waiting** or **Esc** opens local review without waiting for the assessment. The request may still cost money.

Turning off **Show review when I finish** in **Settings → Conversation** opens **Finish practice** first. It still requests feedback. Choose **Back to review** to read it.

**AI assessment** gives separate judgments for **Message clarity**, **Relevance** and **Goal achieved**. Look for a reason and the answers behind each judgment, then **Try this next**. The [same rubric](conversation-review.md#use-the-same-questions-in-every-scene) applies in every scene. A topic like “A meeting with my manager” gives the partner a starting point. Without a specific outcome to check, **Goal achieved** should show **Insufficient evidence**. If the partner loses part of the conversation, you still get local review.

Open **Conversation benchmark** for the totals across all your completed answers with this partner. A new partner starts a separate conversation. Compare speech time, pauses and, when available, English pace and changes in pitch and volume at the ends of your answers. Rates exclude silence before the first and after the last detected speech in each answer. The counts beside ending estimates show how many answers could be measured. A pause can be deliberate. [These measurements](conversation-review.md#measure-delivery-on-the-device) cannot diagnose stuttering or identify mispronounced words.

Save a summary, then repeat the scene. **Previous** shows the last conversation with the same scene, language, model, difficulty, turn-taking mode and benchmark version. For a personal rehearsal, check **Same task and goal** only if the earlier attempt matches.

**Review** keeps the last six recordings for replay. Select an answer to see the partner’s question and the scene or goal you used for that answer. Open **Timing and delivery** to hear a gap or an ending and compare the individual recording with a saved answer. This comparison uses the full recording, including quiet time, and matches the scene, language and first answer or follow-up.

If your computer supports on-device English speech recognition, turn on **Settings → General → Live captions** for English conversations. With **Show review when I finish** on, Lisani can transcribe completed answers as you go. Choose **Hide live transcript** beside the signal to hide draft words for one turn. [GPT-6 Luna](voice-providers.md#choose-what-to-share) always needs your approval of the words before sending.

An approved English transcript keeps its phrase markers and any pace estimate even with captions off. In Review, choose **Edit transcript**, change the words and choose **Use correction**. This clears the phrase markers for that answer and removes the AI assessment for that conversation. Your recording and the answer already sent stay the same.

### Choose what to keep

In **Review**, choose **Finish**.

1. Check **Save a summary on this device**. If you recorded several answers, choose one under **Answer to keep**. The summary includes its timing. For a completed exchange, it also includes conversation totals, model, difficulty, turn-taking mode and any AI ratings. It leaves out the dialogue, AI reasons and suggestion.
2. **Keep this recording** and **Keep answer text** are off by default. Each applies only to the selected answer. The text option appears only when there’s a transcript.
3. Under **Your ratings and note**, you can rate how clearly you made your point, how easily you found the words and how comfortable you felt. Each rating and the private note are optional.
4. Choose **Save and finish**. When **Saved to Progress** appears, choose **View** to open Progress.

![Saved to Progress with a View button](assets/save-notice.png)

To leave without saving, clear **Save a summary on this device** and choose **Finish without saving**. **Settings → General → Offer to save a summary** controls whether the box starts checked.

**Back to review** returns to the answer you were reviewing and drops unsaved choices. To discard the session from Review, choose **End practice → Discard session**. **Continue** keeps your answers open.

Open a practice in **Progress** to revisit it. **Back to Progress** or **Esc** returns to your place in the list. Choose **Delete → Delete practice** to remove one entry or **Clear history → Delete all practices** to remove them all.

Open **Conversation benchmark** to compare whole conversations or **Measurements** to compare individual answers. Older summaries stay readable. Only summaries with conversation totals enter the whole-conversation comparison. **Your rehearsal** groups personal scenes together. Your scene stays out of history, so the topics may differ. [Local storage](engineering.md#local-files) and OpenAI retention are separate.

## Usage

Choose **Usage** in the sidebar or press Command 4 on Mac or Ctrl 4 on Windows and Linux. Set **Date range**. If you’ve used more than one model, you can also **Filter by model**. The **By model** table appears when the results include multiple models. Select **Estimated cost**, **Sessions**, **Replies** or **Tokens** to change the chart. Point to a bar or use the arrow keys to read its value.

Open **Activity and token details** for averages, recorded answer time and a breakdown by reply type. Under **By session**, expand a row to see each reply. Lisani groups replies by the local date of the first completed reply. Changing partners starts another session. Each completed voice test also counts as a session.

[Usage statistics](voice-providers.md#check-costs) stay on this device even when you choose **Finish without saving**. They exclude keys, scenes, recordings and text. **Clear usage → Delete usage** removes every date and model, including any hidden by filters. Saved practices in Progress stay in place.

## Quick breath

After [initial setup](#your-first-call), select the wind icon at the top right of **Today** or **Practice**. In Arabic it’s at the top left. Hover over the icon or tab to it to see **Quick breath**. The guide fills the main window and works offline with the microphone off.

You can also choose “Quick Breath” from Lisani’s menu bar icon on Mac, the notification area on Windows or the tray on Linux. This brings Lisani forward and opens the same guide. During a practice, the shortcut brings your conversation back into view without interrupting a recording.

1. Choose a **Rhythm** and **Duration**, then select **Start**. A ring forms around the four-second countdown in the center. Use the × in the corner or press **Esc** to cancel.
2. Your one or five minutes begin on **Breathe in**. The ring opens into a wave and the clock and controls appear. Follow the rising wave as you breathe in and the falling wave as you breathe out. With reduced motion, the wave stays still. Follow the words and numbers.
3. **Pause** freezes the wave and both clocks. **Resume** continues where you left off. If there’s too little time for another full breath, the guide says **At your own pace**.

Select the red square (**Stop**) or press **Esc** to leave. Before you start or after the timer ends, use the close button (**Done**) or **Esc**. You’ll return to your previous page with your draft intact.
