# Lisani · First desktop version

**Design brief, 12 December 2026.** The experience below describes the intended release. Exercise wording and performance targets still need testing.

## Who it helps

You know why a decision matters. How do you explain it when someone is waiting? Lisani gives you a place to practise finding the words, explaining a decision, handling a follow-up and speaking with expression.

Success can mean joining a conversation, getting a point across or feeling more at ease. Track these separately. A difficult speaking moment can belong to a successful conversation. Lisani offers practice and reflection. It makes no diagnostic or treatment claims. [Evidence behind these choices](research.md#what-the-evidence-supports)

## One session

1. **Start.** Today offers one practice session in a single click, with no intake quiz. An optional warm-up or short technique introduces one idea. A typical session takes 5–10 minutes. There is no time limit.
2. **Think.** Read or hear the situation. Ask for a cue such as “What matters most to your listener?” when needed. Leave the first answer to the speaker.
3. **Speak.** Start the microphone deliberately. Keep the prompt, capture status and **Done speaking** visible. A button or keyboard command ends the turn. Even 15 seconds of silence leaves it open. Keep timers and corrections off the speaking screen.
4. **Respond.** Hear one follow-up and answer in your own time. Scripted mode uses a written question. Adaptive mode responds to something in the answer. Both work offline. **Misheard me** lets you correct the text and get a revised question or switch to a prepared one.
5. **Review.** Replay the relevant moment. See one specific suggestion first, with more detail available. Correct or dismiss it. If the evidence is weak, offer a listening question instead.
6. **Try again or finish.** Compare the same moment in two takes. Keep the attempt you choose, discard both or finish with only a local progress summary. An optional real-world challenge and private reflection connect practice to daily life.

### A worked example

**Prompt** · “Can we ship today?”

**Speaker** · “I’d wait until Tuesday … sorry, Thursday. Two customers still can’t check out.”

**Adaptive follow-up** · “What would you need to see at checkout before you’d ship?”

**Review** · Replay “Tuesday … sorry, Thursday” with surrounding words. Ask “Could a listener tell which day you meant? Try putting the emphasis on Thursday.” Preserve the repair in replay. Use Thursday as the intended date. If recognition missed the correction, retire any advice based on Tuesday.

**Transfer** · In a different situation, ask a listener to repeat the decision and its reason. A more polished second take alone only demonstrates improvement on that prompt.

## Practice library

Daily practice combines a short technique and an exercise. Free practice lets the speaker choose any exercise. Rehearsal accepts a situation, audience and goal in the speaker’s own words. Offer spoken or text prompts, a choice of partner tone and a controllable level of challenge. A harder version can change the audience or add a constraint. Keep the speaker in control of when to move on.

These are draft exercises. Each has a prepared follow-up that also works when adaptive analysis is unavailable. The last column is a question for review, including self-review where the recording cannot settle it.

| Skill | Opening prompt | Follow-up | Listen for |
| --- | --- | --- | --- |
| Think on the spot | Which ordinary tool would you miss tomorrow? | When did you last need it? | Does a concrete example explain the choice? |
| Tell a story | Describe a plan that went wrong. | What changed your mind? | Can a listener identify the turning point? |
| Find another word | Describe a charger without naming it. | How is it different from a battery? | Could someone identify it from the description? |
| Defend a technical choice | A shortcut saves a day but adds maintenance. What would you do? | What would reverse that decision? | Is the trade-off explicit? |
| Explain delegated work | A tool proposed a fix. How would you check it? | What could still go wrong? | Can a peer repeat the check and the risk? |
| Change audience | Explain a service outage to another engineer. | Now update a customer. | Did the customer hear the impact and next step? |
| Make a phone call | Call to move an appointment. | Only tomorrow morning is free. What works? | Is there a clear request or alternative? |
| Disagree politely | A friend changes your plans at the last minute. Respond. | They can only meet tonight. | Did you express your own preference? |
| Summarize an exchange | The train is late, the café closed and a friend is waiting. Send a voice update. | Where should they meet you? | Is the action easy to find? |
| Shift emphasis | Ask for the revised quote by Friday. | First clarify which quote, then when. | Which word stands out in each take? |
| Group ideas | Explain a familiar route in three stages. | Repeat for someone taking notes. | Do pauses help separate the stages? |
| Finish audibly | Give a short update ending with a deadline. | Give it again from the same mic position. | Can a listener hear the final words in both takes? |

## Feedback and progress

| Layer | What the speaker can inspect | When to hold back |
| --- | --- | --- |
| Recording | Estimated speech spans and gaps, relative level changes, pitch movement and pace. Show units and allow replay. | Missing frames, noise, microphone movement or poor alignment can invalidate a comparison. |
| Spoken English | Exact words behind a grammar, vocabulary, organization or reasoning suggestion. Label stylistic alternatives. | Respect names, dialect, conversational fragments, deliberate repetition and completed self-corrections. |
| Personal experience | Optional comfort, effort, participation and **I felt stuck here** notes. | Only the speaker can report these. A pause cannot establish a block or anxiety. |

Run audio measurements independently of the language of the prompt. Validate them across languages and recording conditions. English is the first supported language for transcription, grammar and adaptive questions. Keep replay and reliable signal measurements available for mixed-language speech. Withhold unsupported language judgments.

Each automated observation needs an exact phrase or time range, a source, an explanation and a way to challenge it. Recompute affected suggestions after a correction. Keep the original audio and timing unchanged. Keep unverified detectors out of the coaching screen. [Evaluation plan](research.md#what-lisani-could-build-and-how-to-check-it)

Progress compares similar exercises against the speaker’s own earlier attempts. Show how much evidence is available. Separate delivery and pace, clarity and organization, vocabulary and grammar, expression, spontaneous reasoning and self-reported comfort. Ask about participation outside the app. Skip a trend when there are too few comparable examples. Avoid a total score, streak penalties, accent targets and leaderboards.

## Desktop experience

**Today** offers the next practice. **Practice** holds exercises and rehearsal. **Progress** shows personal changes. **Settings** covers voice, accessibility, storage, optional models and providers.

### First screen design to try

Use a narrow, collapsible sidebar and a single reading column. Let typography and spacing separate the question from the controls. Reserve the accent color for the next action. Keep a clear text label for the microphone state.

| Moment | What stays in view | What must still work |
| --- | --- | --- |
| Ready | One situation, the listener and **Start speaking** | Read the question before granting mic access. Change the exercise or ask for a cue. |
| Speaking | Stable prompt, quiet level meter, **Recording** and **Done speaking** | Think in silence. Reach the finish control without a mouse. No layout shifts or focus changes. |
| Waiting | **Microphone off**, replay and a short progress message | Replay immediately or choose a prepared follow-up while local analysis runs. |
| Review | One passage with play control, one suggestion, **Try again** and **Finish** | Open **See details**, correct the transcript, compare attempts or dismiss the advice. |
| Interrupted | A plain explanation and a recovery action | Retry on another input or continue with a written prompt. Flag incomplete audio. |

Let a keyboard or screen reader user complete the same session without interpreting a waveform or color. Keep the mic off while the partner is speaking. If the speaker chooses a prepared question while analysis runs, keep that question in place when results arrive.

macOS and Windows are both required. Keep the layout and language consistent while using each system’s menus, window controls, fonts and shortcuts. Support light and dark appearance, text scaling, contrast and reduced motion. [Platform and speed checks](engineering.md#desktop-experience-and-performance)

## Privacy and distribution

- Install the complete free core once. Practice requires no account, subscription, internet, separate runtime setup or background service. Keep updates and optional model downloads user-controlled. No telemetry.
- Save minimal progress measures locally by default, with a way to disable history. Ask before keeping audio, transcripts or free text. Let the speaker delete saved items individually or clear history. When the recording is gone, never imply that a past suggestion can still be replayed.
- Optional external review, including OpenAI, must show the exact selection, destination and estimated cost before each send. Use the speaker’s own authorized access. Local failure never triggers an upload. [Access, cost and retention options](research.md#optional-openai-analysis)
- Keep personal sessions out of training data. Review the license for each model, voice, dependency and dataset before distribution. The public release license remains open.
