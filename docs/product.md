# Rehearse a conversation

## Change the app language

Choose **English** or **العربية** at the top of any setup screen. The language buttons are on the right in English and on the left in Arabic. After setup, open **Settings → General → App language**. To switch back from Arabic, open **الإعدادات**, select **عام**, then choose **English** under **لغة التطبيق**.

Lisani remembers your choice on this device. Arabic moves the sidebar to the right and uses digits 0–9. The app and tray menus change language too. You can switch languages without losing a draft or changing a saved note.

To practise in English, Arabic, French or Spanish, use **Settings → Conversation → Partner language**. Your choice of app language leaves this setting unchanged.

## First launch

First launch requires an [OpenAI API key](voice-providers.md) and microphone access. If you’re upgrading from a version that let you skip setup, complete these steps once. You can use a key already saved on this device.

1. On **Welcome to Lisani**, choose **Get started**. Under **Name**, enter what you’d like Lisani to call you and choose **Continue**.
2. On **Set up OpenAI**, choose **Get an API key** if you need to create one. Paste it into the masked **OpenAI API key** field and choose **Continue** to [save it on this device](voice-providers.md). If Lisani finds a saved key, choose **Continue** and allow access if prompted.
3. On **What would you like to practise?**, check your microphone. You can write a short answer here or leave it blank.
   - On Mac, choose **Allow microphone** if asked, then select your input. This grants permission without recording. If access was denied, choose **Open System Settings**, allow Lisani and return.
   - On Windows and Linux, select your input and choose **Check microphone**. Lisani briefly opens the input without saving or sending audio.
4. Choose **Finish setup**. Your answer appears on **Today** as an editable draft. Setup makes no paid request. Your profile stays on this device.

On the microphone or key screen, **Back** or **Esc** returns to the previous step. Later launches open **Today**. Drafts disappear when you reload or close Lisani.

## Start an AI conversation

On **Today**, describe the conversation under **What do you want to say?** You can include who you’re speaking to and what you want in one sentence, like “I need to ask my manager for one more day.” **Enter** adds a line. Leave out names, keys and anything you don’t want to send.

Lisani uses [GPT-Live 1.2](voice-providers.md#choose-what-to-share) for the partner, transcript and review. A rehearsal is between you and one other person.

![Today shows one text box and a Review scene button.](assets/today.jpg)

Choose **Review scene**. Under **Who are you speaking to?**, enter one name or role in **Conversation partner**. If the situation involves a whole team, pick one person to answer, such as “my manager”. You speak for yourself. You can still edit the description. This check runs on your device and catches common group names and lists.

Choose **Start conversation** to send the description and role to OpenAI. Charges can begin before you speak. New profiles use **Natural conversation**, which starts streaming microphone audio to OpenAI after the first question. To control when each answer goes out, choose a [manual mode](#manual-replies) before starting. Choose **End practice** to return to your draft.

If the partner is unavailable, choose **Set up AI partner** and [connect OpenAI](voice-providers.md). Return to the scene and choose **Start conversation** when ready.

If **Set up your microphone** appears, allow access and select a connected input. If the list is empty, connect a microphone and choose **Check again**. Choose **Done** to return to your scene, then start again. **Cancel** returns without starting the conversation.

In **Settings → General → Theme**, choose **System**, **Light** or **Dark**. The background waves pause while you type and stay still when you turn on reduced motion.

## Answer in your own time

In English and Arabic, the controls from left to right are **OpenAI settings**, camera (on supported Macs), microphone and **Hang up**. Choose your mode in **Settings → Conversation → Turn-taking**. The microphone shortcut is Command Return on Mac or Ctrl Enter on Windows and Linux.

### Natural conversation

Answer the first question out loud. GPT-Live listens for pauses and replies automatically. Lisani starts listening again after the reply. You don’t need to press a button or wait for a countdown.

While the microphone is on, Lisani streams audio to OpenAI as you speak. Choose **Mute microphone** or press **Esc** to stop. Choose **Unmute microphone** to resume. The microphone shortcut toggles mute. Muting can’t recall audio or camera frames already sent to OpenAI.

Lisani also stops listening when you leave the window, go offline, pick a microphone, open **OpenAI settings** or open the **Hang up** prompt. If recording stalls, fails or reaches two minutes, Lisani mutes the microphone. Check the input and connection before unmuting.

### Manual replies

- **Take your time** lets you pause as long as you need within the two-minute limit. Select the microphone to **Start speaking**. Select the paper plane (**Send reply**) to finish. You can also use the microphone shortcut for both actions. If time runs out, Lisani discards the take.
- With **Hold to talk**, hold the microphone shortcut to speak and release it to send. You can also select the microphone and then **Send reply**.

Press **Esc** while recording a manual reply to discard it without sending. When you finish a take, Lisani checks the signal on your device. If there’s enough clear speech, Lisani sends the recording to OpenAI along with any camera frames you agreed to share. Sending takes about the length of the recording. There’s no transcript approval step.

### Camera and microphone

The camera starts off for every conversation. On a supported Mac, choose **Turn on camera** and allow access if prompted. In **Natural conversation**, frames stream with your audio. Choose **Turn off camera** to return to audio alone. Keep other people and private material out of view. Changing the camera while Lisani is listening discards the unfinished local recording and starts a new one. [Saving frames](#choose-what-to-keep) is a separate choice.

Select the microphone name to change inputs for this practice. For a manual reply with the camera on, choose your input before recording. Set your usual input in **Settings → General → Microphone**. If the microphone is unavailable, check the selected input and microphone permissions.

## Feedback and progress

Select the red phone to open the **Hang up** prompt. This stops live capture. If you’re recording a manual reply, send it or press **Esc** to discard it first. Choose **Hang up** to end the call. **Cancel** or **Esc** keeps the call open. In **Natural conversation**, choose **Unmute microphone** to resume.

If you hang up before completing an answer, Lisani clears your draft and returns you to **Today**. If you interrupt a reply to your answer, you can still listen back without requesting AI feedback.

After a failed call, confirm **Hang up** to return to your scene. You can try again or choose **Review my answers** if you have recordings.

For AI feedback, wait for your partner to finish replying to your answer. Confirm **Hang up** between turns. Lisani [requests feedback](voice-providers.md#change-or-stop-a-conversation) if you’re online. This is a paid request. **Stop waiting** or **Esc** opens local review without waiting for the assessment. The request may still cost money.

Turning off **Show review when I finish** in **Settings → Conversation** opens **Finish practice** first. It still requests feedback. Choose **Back to review** to read it.

**AI assessment** gives separate judgments for **Message clarity**, **Relevance** and **Goal achieved**. Look for a reason and the answers behind each judgment, then **Try this next**. The [same rubric](conversation-review.md#use-the-same-questions-in-every-scene) applies in every scene. A topic like “A meeting with my manager” gives the partner a starting point. Without a specific outcome to check, **Goal achieved** should show **Insufficient evidence**. A longer conversation can lose earlier details. Check the cited answers yourself. If feedback fails, you can still listen back.

Open **Conversation benchmark** for the totals across all your completed answers with this partner. A new partner starts a separate conversation. Compare speech time, pauses and, when available, English pace and changes in pitch and volume at the ends of your answers. Rates exclude silence before the first and after the last detected speech in each answer. The counts beside ending estimates show how many answers could be measured. A pause can be deliberate. [These measurements](conversation-review.md#measure-delivery-on-the-device) cannot diagnose stuttering or identify mispronounced words.

Save a summary, then repeat the scene. **Previous** looks for the last saved conversation with matching language, model, difficulty, turn-taking mode and benchmark version. Your rehearsals can cover different topics. Check **Same task and goal** only if you were trying to do the same thing both times.

**Review** keeps the last six recordings for replay. Select an answer to see the partner’s question and the scene and role in use at the time. Open **Timing and delivery** to hear a gap or an ending and compare the individual recording with a saved answer. This comparison uses the full recording, including quiet time, and matches language and first answer or follow-up. The topic may differ.

Listen to a checkpoint to find the place in your recording. You might hear a repeated sound, a restart, a stretched sound or a pause. A possible block needs an audible interruption and a nearby gap. With your camera on, **Possible block with visible movement** also needs frames from that gap. **Repeated lip movement** can point to a phrase even without a pause. Choose **Keep** or **Dismiss** for a suggestion, or **Undo** to reconsider. You can also mark a moment while listening. Your decisions stay in Review until you choose what to save.

The [checkpoints are estimates](research.md#speech-and-visual-checkpoints). Lisani can miss a moment or flag an intentional repeat. A pause can give you time to think. A still face alone tells Lisani nothing about why you paused. There’s no diagnosis, severity rating or target facial expression.

**Settings → General → Show my transcript** controls whether you see your words after a reply and in Review. It leaves sharing and saving choices unchanged. When GPT-Live returns timed words, choose a phrase to hear it in context. For grammar and clarity, check the original phrase before trying a suggested alternative. A recognition error can change the meaning. Spelling in a transcript belongs to the transcription system.

Choose **Edit transcript**, change the words and choose **Use correction**. This clears phrase links and word-based suggestions for that answer and invalidates the AI assessment for the conversation. Your correction stays on this device. You can still replay the audio and check its timing.

### Choose what to keep

In **Review**, choose **Finish**.

1. Check **Save a summary on this device**. If you recorded several answers, choose one under **Answer to keep**. The summary includes its timing. For a completed exchange, it also includes conversation totals, model, difficulty, turn-taking mode and any AI ratings. It leaves out the dialogue, AI reasons and suggestion.
2. Turn on **Keep the scene, partner and feedback** to save the description, role, answer number, reasons, evidence references and next step. Feedback may include details of what you said. If there’s no assessment, **Keep the scene and partner** saves the context alone.
3. Choose **Keep this recording** for replay, speech checkpoints and your confirmations or dismissals. Choose **Keep answer text** to save the transcript. Keeping both the recording and its original text also preserves available phrase links and language suggestions. If you shared your camera, choose **Keep camera frames and visual checkpoints** after selecting the recording. Sharing frames with the partner leaves this save option off. These choices start unchecked.
4. To keep more than the selected recording, check **Keep all available recordings from this conversation**. The count shows how many completed answers you can keep, up to six. Each retains its own checkpoints. Your text and camera choices apply to all these recordings. Answers from a different partner stay out of this run.
5. Under **Your ratings and note**, you can rate how clearly you made your point, how easily you found the words and how comfortable you felt. Each rating and the private note are optional and refer to the selected answer.
6. Choose **Save and finish**. When **Saved to Progress** appears, choose **View** to open Progress.

![Saved to Progress with a View button](assets/save-notice.png)

To leave without saving, clear **Save a summary on this device** and choose **Finish without saving**. **Settings → General → Offer to save a summary** controls whether the box starts checked.

**Back to review** returns to the answer you were reviewing and drops unsaved choices. To discard the session from Review, choose **End practice → Discard session**. **Continue** keeps your answers open.

### Revisit a run

Open **Progress**. **Practice overview** counts saved practices, measured answers, recorded time and detected speech. Each conversation contributes its totals once. When data is incomplete, the overview shows how many runs contributed. A dash means there’s no measurement.

**Practice history** lists the newest entries first. Use the date, language, answer count, duration and any saved partner to find a run. Open it to see the benchmark, AI ratings when available and anything else you kept. Your own ratings appear separately. Answer numbers in saved feedback refer to the conversation. If you kept several recordings, use the answer buttons to switch between them. A link in the feedback jumps to the cited answer when available. The entire conversation appears as one run.

Choose a saved checkpoint or phrase to replay that part of the answer. If you kept camera frames, they play alongside the recording. **Replay moments** lets you hear measurable gaps and changes at the end of the recording. Reopening a run works offline. Lisani makes no new request to OpenAI.

**Back to Progress** or **Esc** returns to your place in the list. Choose **Delete → Delete practice** to remove one entry and its saved details or **Clear history → Delete all practices** to remove them all.

Open **Conversation benchmark** to compare whole conversations or **Measurements** to compare individual answers. Older summaries keep their original titles. Only summaries with conversation totals enter the whole-conversation comparison. [Local storage](engineering.md#local-files) and OpenAI retention are separate.

## Usage

Choose **Usage** in the sidebar or press Command 4 on Mac or Ctrl 4 on Windows and Linux. Set **Date range**. Select **Estimated cost**, **Sessions**, **Live time** or **Video time** to change the chart. Point to a bar or use the arrow keys to read its value. **Live time** includes waiting and pauses. **Video time** estimates how long you shared camera frames.

Open **Session activity** for cost per session, recorded answer time and the answer count. Under **By session**, expand a row to compare Live time with video and answer time. Each new conversation or paid voice test counts as a session on the local date it started.

If you have usage from earlier models, **Filter by model** narrows the results. The **By model** table appears when multiple models match. When only older entries match, the chart offers **Replies** and **Tokens** and **Activity and token details** shows earlier estimates and reported token counts.

[Usage statistics](voice-providers.md#check-costs) stay on this device even when you choose **Finish without saving**. They exclude keys, scenes, recordings and text. **Clear usage → Delete usage** removes every date and model, including any hidden by filters. Saved practices in Progress stay in place.

## Quick breath

After [initial setup](#first-launch), select the wind icon at the top right of **Today**. In Arabic it’s at the top left. Hover over the icon or tab to it to see **Quick breath**. The guide fills the main window and works offline with the microphone off.

You can also choose “Quick Breath” from Lisani’s menu bar icon on Mac, the notification area on Windows or the tray on Linux. This brings Lisani forward and opens the same guide. During a practice, the shortcut brings your conversation back into view without interrupting a recording.

1. Choose a **Rhythm** and **Duration**, then select **Start**. A ring forms around the four-second countdown and opens into a wave just before the first inhale. Use the × in the corner or press **Esc** to cancel.
2. Your one or five minutes begin when **Breathe in**, the clock and the controls appear together. Follow the rising wave as you breathe in and the falling wave as you breathe out. With reduced motion, the wave stays still. Follow the words and numbers.
3. **Pause** freezes the wave and both clocks. **Resume** continues where you left off. If there’s too little time for another full breath, the guide says **At your own pace**.

Select the red square (**Stop**) or press **Esc** to leave. Before you start or after the timer ends, use the close button (**Done**) or **Esc**. You’ll return to your previous page with your draft intact.
