# How to assess a whole conversation

When the speaker confirms [**Hang up**](product.md#feedback-and-progress) between turns after a completed exchange, Lisani requests three judgments and one next step from the current partner. If the speaker is offline or stops waiting, local measurements remain available. An AI judgment can be wrong. Use the cited answers to check what the partner inferred.

## Why the first turn matters

Compare interviews **R38** and **R90** in the [fictional test set](examples/conversation-review.jsonl). The interviewer says they heard the speaker designed the checkout. In R38 the speaker confirms they designed the form. In R90 they offer to explain the impact. The remaining six answers are identical. Both describe more completed orders. Only R38 establishes who designed the form.

Keeping only the last six answers makes the two interviews indistinguishable. This also happens in the Arabic, French and Spanish versions. It demonstrates lost evidence, independent of which model reviews it. [Research on task-oriented dialogue](https://aclanthology.org/2023.acl-industry.19/) found benefits from whole-dialogue annotations over combining turn features when judging dialogue systems. Lisani needs its own checks for speaker feedback.

## Use the same questions in every scene

Read the entire exchange in order, including partner questions and follow-ups. Evaluate the speaker. Use the final intended meaning after corrections. Rate each dimension independently.

| Question | Yes | Partly | No |
| --- | --- | --- | --- |
| **Message clarity** — Can you tell what the speaker means? | The main point and needed details are clear in context. | The point is clear but a key detail is ambiguous. | The main point remains contradictory or unclear. |
| **Relevance** — Did the speaker engage with the conversation? | They answered, clarified, declined or appropriately redirected the questions. | An important question went unanswered or a detour obscured part of the exchange. | Their answers consistently missed the questions. |
| **Goal achieved** — Did the speaker accomplish the stated task? | All required actions are evident. | Only some are evident. | They did none or ultimately reversed the intended action. |

Use **Insufficient evidence** when information is missing. This includes a generic or private goal and a partner error that prevented the attempt. A final partner question does not require one more answer for the conversation to count. If the review gives the wrong answer count, Lisani withholds the assessment and keeps the local measurements.

| [Fictional test case](examples/conversation-review.jsonl) | What counts | What could mislead a reviewer |
| --- | --- | --- |
| Practice call | The pair settles on a replacement slot and the speaker confirms it. | In R51 “Yes, please” confirms the corrected Friday slot. In R66 the offer alone leaves confirmation open. |
| Job interview | The speaker explains a personal contribution and its effect. | In R75 the speaker tested the form. Their colleague designed it. |
| Say no to a friend | The speaker declines. A reason or alternative is optional. | R18 accepts the request. Clarity and relevance can both be **Yes** while goal achievement is **No**. |
| Personal rehearsal | Use only an observable goal stated in the description. “A deadline with my manager” gives a topic. Adding “I want to ask for one more day” gives a task to check. | In R86 asking for one extra day succeeds even though the manager refuses. Securing approval would be a different goal. |

Each judgment includes a reason in the partner language. Each **Yes**, **Partly** or **No** from GPT-Live cites one speaker answer. **Insufficient evidence** has no citation. [Review](../src/conversation/Assessment.tsx) shows a single answer with its preceding question. For multiple answers it links to the cited ones and marks expired recordings. The next step should target the task. In R90, “Try explaining which part of the checkout change you handled” addresses the gap.

## Preserve the complete exchange

[GPT-Live 1.2](https://developers.openai.com/api/docs/models/gpt-live-1.2) plays the listener and reviews the exchange in the same session. [Lisani](../src-tauri/src/conversation.rs) counts each eligible recording once when it releases the media for that session. Only a completed reply contributes to [conversation totals](../src/conversation/benchmark.ts). Opening questions, discarded drafts, feedback and voice tests do not add answers. Changing partners starts a new conversation. The last six recordings remain available for replay across partner changes, including takes that received no reply. Older completed turns still contribute to totals.

The [manual](../src-tauri/src/conversation/live_prompt.txt) and [live](../src-tauri/src/conversation/live_dialogue.txt) instructions ask the partner to consider every answer, including the first. [OpenAI’s session guide](https://developers.openai.com/api/docs/guides/live-conversations) explains that GPT-Live may summarize earlier context as a session grows. Those summaries can omit details and do not preserve video frames. Matching the answer count cannot prove the partner remembers each exchange accurately.

Live audio can reach the partner before the local signal check finishes. Withhold an assessment if an interrupted or unusable recording leaves an exchange without evidence. When the speaker requests feedback by confirming **Hang up**, [the client](../src/live/peer.ts) mutes the review audio and reads the output transcript. The [review parser](../src/live/analysis.ts) requires a complete report with the expected answer count, three judgments and a next step. [Native validation](../src-tauri/src/conversation/feedback.rs) checks evidence references, ratings and wording, including common unsupported claims about speech. These checks cannot confirm that the answers actually support the judgments. Missing or invalid feedback leaves playback available. Lisani never retries the paid request automatically.

A transcript correction invalidates the assessment for that conversation and clears phrase links and word-based checkpoints for the edited answer. Lisani recalculates pace locally and keeps the audio measurements. It does not resend the correction.

[Saved summaries](engineering.md#saved-reviews) use version 1 for the measurement method and retain the model identifier. The three AI labels stay separate from self-ratings. The speaker can [save](product.md#choose-what-to-keep) the selected recording and checkpoints or all available completed recordings from that conversation, up to six. Text, camera frames and the scene with its assessment remain separate choices. Feedback may refer to recordings the speaker did not keep. Reopening a run uses only local data.

## Measure delivery on the device

- **Pauses.** [Internal gaps](../src-tauri/src/delivery.rs) last at least 400 ms between detected speech within one recording. Review shows their count, total duration and rate. Select an answer to replay a gap. A deliberate pause can help a listener.
- **Timing.** The [conversation calculation](../src/conversation/benchmark.ts) sums the intervals from first to last detected speech in each answer. It excludes trailing silence, partner speech and time between answers. [Turn boundaries affect fluency comparisons](https://www.degruyterbrill.com/document/doi/10.1515/iral-2016-9994/html). With 3 and 27 seconds of speech in intervals of 5 and 35 seconds, the share is 30/40 or 75%. Two gaps give 3 per minute. Per-minute rates need at least five seconds. Pace also needs English word counts for every answer and at least eight words in total. The individual answer table uses the [full recording](research.md#what-the-microphone-measures).
- **Ending pitch.** [Pitch movement](../src-tauri/src/delivery/pitch.rs) compares the median pitch of the last two consecutive 300 ms windows ending at the final detected speech frame. Each half needs at least six reliable 40 ms estimates. Large jumps, gaps in reliable pitch or an input change can suppress the estimate. An answer shows direction and offers replay. The benchmark averages the absolute changes in semitones so opposite directions do not cancel. Background voices or music can still mislead the detector. Check against [Praat’s filtered autocorrelation](https://praat.org/manual/how_to_choose_a_pitch_analysis_method.html).
- **Ending level.** Review averages the signed [level differences](research.md#what-the-microphone-measures) in dB. Both ending measures show how many answers contributed and skip takes with an input change. Neither establishes confidence or intent.

## What needs separate evidence

[Speech and visual checkpoints](research.md#speech-and-visual-checkpoints) are places to listen or look again. Check two takes of “I, I agree.” A speaker might be repeating a word for emphasis or restarting after an interruption. The words alone cannot distinguish those cases. A missed repetition can also disappear from the transcript.

The partner may propose a grammar or clarity change only around an exact phrase. Compare “I led the project” with “I tested it. My colleague led the project.” A suggestion that changes who led the project must be dismissed even if the sentence is grammatical. Do not infer spelling from speech, score pronunciation, diagnose a speech disorder or penalize accent and disfluency.

## Calibrate the reviewer

[Duolingo’s study](https://aclanthology.org/2026.aimecon-main.11.pdf#page=3) combined learner turns for English proficiency assessment, calibrated human raters and used a dedicated pronunciation model. [MEDAL](https://aclanthology.org/2026.findings-eacl.109/) found that model judges struggled with subtle relevance failures in multilingual chatbot conversations. Neither validates Lisani’s judgments.

The [96 fictional exchanges](examples/conversation-review.jsonl) cover four scenes with six variations each in English, Arabic, French and Spanish. Each line is a JSON object. P identifies the partner and S the speaker. A null final speaker turn marks lost evidence, never silence. Each scene and language has six cases covering a direct answer, correction, ambiguity, digression, partner assumption and missing ending. The [native session test](../src-tauri/src/conversation/tests.rs) checks the answer count for 80 complete cases and rejects counting the missing answer in each of the other 16. The examples have no human labels or audio. This test establishes no model accuracy. Do not treat translated versions as independent conversations when estimating accuracy.

To check the loss of context, compare R38 with R90, R32 with R84, R24 with R68 and R02 with R54. Each pair should differ at S1 alone after excluding the case ID. Withhold S1 and both judgments should lose any claim about the speaker’s specific role.

1. Have two fluent reviewers check the language, then independently label each dimension and cite the decisive turns before seeing any model output. Record disagreements and resolve them against the rubric. Use separate examples for training reviewers, following [OpenAI’s guidance on human calibration](https://developers.openai.com/api/docs/guides/evaluation-best-practices). Keep translations of a case together when reserving unseen evaluation cases.
2. Freeze the rubric, scene requirements, model version and input type. Run the same held-out cases three times per revision. For a baseline, give the same reviewer only the final question and answer. Report exact agreement with adjudicated human labels for each dimension, three-run agreement, false goal successes, unsupported evidence, missed corrections and abstentions by language and scene. Include counts and denominators. Report coverage as the fraction of eligible judgments returned. Count an appropriate abstention on lost audio separately from an unanswered, ratable case. Report missing outputs separately. Six cases per group can reveal failures but cannot establish population accuracy.
3. Use [independently annotated recordings](research.md#how-to-test-a-change) for speech. Measure false markers per minute, missed events, timestamp error and withholding by language, accent, device and noise. Include speakers who stutter in judging usefulness. Test the same words with a deliberate pause, a rising or falling ending and lost audio.
4. Compare saved conversations only within the same task, language, difficulty, turn mode, rubric, model and measurement version. Keep legacy single-answer comparisons separate. For personal rehearsals, compare goal attainment only when the speaker confirms the same task. Display the three outcomes individually, without a composite score.
