# How to assess a whole conversation

After a completed exchange, [**End conversation**](product.md#feedback-and-progress) between turns automatically requests three judgments and one next step from the current partner. If the speaker is offline or stops waiting, local measurements remain available. An AI judgment can be wrong. Use the cited answers to check what the partner inferred.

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

Use **Insufficient evidence** when information is missing. This includes a generic or private goal and a partner error that prevented the attempt. A final partner question does not require one more answer for the conversation to count. If Lisani cannot verify coverage, it withholds the entire assessment and keeps the local measurements.

| [Scene](../src/conversation/scenes.ts) | What counts | What could mislead a reviewer |
| --- | --- | --- |
| Practice call | The pair settles on a replacement slot and the speaker confirms it. | In R51 “Yes, please” confirms the corrected Friday slot. In R66 the offer alone leaves confirmation open. |
| Job interview | The speaker explains a personal contribution and its effect. | In R75 the speaker tested the form. Their colleague designed it. |
| Say no to a friend | The speaker declines. A reason or alternative is optional. | R18 accepts the request. Clarity and relevance can both be **Yes** while goal achievement is **No**. |
| Personal rehearsal | Use the speaker’s explicit goal. | In R86 asking for one extra day succeeds even though the manager refuses. Securing approval would be a different goal. |

Each judgment includes a reason in the partner language. A **Yes**, **Partly** or **No** requires one to three speaker answer numbers. [Review](../src/conversation/Assessment.tsx) shows a single answer with its preceding question. For multiple answers it links to the cited ones and marks expired recordings. The next step should target the task. In R90, “Try explaining which part of the checkout change you handled” addresses the gap.

## Preserve the complete exchange

[Native code](../src-tauri/src/conversation.rs) counts a speaker answer once, when the partner’s reply succeeds. The opening question and last partner reply provide context. Drafts, cancelled or failed turns, feedback and voice tests do not enter the count. Changing partners starts a new conversation. [Replay](../src/conversation/benchmark.ts) retains six recordings across partner changes, including takes that received no reply. Older completed turns still contribute to totals.

| Route | How the partner gets the exchange | When review stops |
| --- | --- | --- |
| [English text partner](../src-tauri/src/conversation/text.rs) | Ordinary turns use up to six recent pairs and 10,240 bytes. A separate [in-memory copy](../src-tauri/src/conversation/text/archive.rs) holds the opening, approved words and replies in order. The final feedback request resends this complete dialogue with the scene. Audio stays local. | Above 256 answers or 65,536 UTF-8 bytes including the opening, Lisani clears the copy and declines the full review. |
| [Realtime voice partner](../src-tauri/src/conversation/realtime.rs) | Reviews the existing session. Lisani verifies that truncation is disabled and requires distinct receipts for the opening and each recording. No new recording goes to the partner. | Missing receipts, deleted or truncated items and context errors stop the request. [OpenAI documents](https://developers.openai.com/api/reference/resources/realtime/subresources/sessions/methods/create) the context limit with truncation disabled. |

Both routes use the [same rubric](../src-tauri/src/conversation/feedback/prompt.rs). The text model uses [Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs). The [native parser](../src-tauri/src/conversation/feedback.rs) checks the declared language, answer count, labels, short explanations, evidence numbers and one next step on both routes. It rejects out-of-range references and filters common unsupported delivery claims. A valid format cannot confirm that cited answers support a claim. Lisani never retries the paid request automatically.

A transcript correction clears the assessment for the entire conversation and the edited answer’s phrase markers. Lisani recalculates pace locally and keeps the audio measurements. It does not resend the correction. [Saved summaries](engineering.md#local-files) use version 1 for this rubric and measurement method. The three AI labels stay separate from self-ratings. The speaker can also choose one answer’s recording or text.

## Measure delivery on the device

- **Pauses.** [Internal gaps](../src-tauri/src/delivery.rs) last at least 400 ms between detected speech within one recording. Review shows their count, total duration and rate. Select an answer to replay a gap. A deliberate pause can help a listener.
- **Timing.** The [conversation calculation](../src/conversation/benchmark.ts) sums the intervals from first to last detected speech in each answer. It excludes [automatic end waits](../src/ui/turn.ts), partner speech and time between answers. [Turn boundaries affect fluency comparisons](https://www.degruyterbrill.com/document/doi/10.1515/iral-2016-9994/html). With 3 and 27 seconds of speech in intervals of 5 and 35 seconds, the share is 30/40 or 75%. Two gaps give 3 per minute. Per-minute rates need at least five seconds. Pace also needs English word counts for every answer and at least eight words in total. The individual answer table uses the [full recording](research.md#what-the-microphone-measures).
- **Ending pitch.** [Pitch movement](../src-tauri/src/delivery/pitch.rs) compares the median pitch of the last two consecutive 300 ms windows ending at the final detected speech frame. Each half needs at least six reliable 40 ms estimates. Large jumps, gaps in reliable pitch or an input change can suppress the estimate. An answer shows direction and offers replay. The benchmark averages the absolute changes in semitones so opposite directions do not cancel. Background voices or music can still mislead the detector. Check against [Praat’s filtered autocorrelation](https://praat.org/manual/how_to_choose_a_pitch_analysis_method.html).
- **Ending level.** Review averages the signed [level differences](research.md#what-the-microphone-measures) in dB. Both ending measures show how many answers contributed and skip takes with an input change. Neither establishes confidence or intent.

## What needs separate evidence

Lisani does not score pronunciation, flag disfluencies or infer a speech disorder. The following checks would be needed before adding those kinds of playback markers.

- **Pronunciation.** Start with a phrase the speaker wants to practise. Confirm intended words, use a tool such as [Montreal Forced Aligner](https://montreal-forced-aligner.readthedocs.io/en/latest/user_guide/index.html) to locate them in the recording and test a separate locale-specific speech scorer against what independent listeners actually heard. Show a possible word to replay only when evidence is strong. A transcript mismatch alone is inconclusive. [The Council of Europe](https://www.coe.int/en/web/common-european-framework-reference-languages/phonological-competence) separates articulation and prosody and prioritizes intelligibility. [Azure Speech](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment) offers scripted and spontaneous assessment, with prosody limited to US English. Its [Arabic pronunciation options](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/language-support?tabs=pronunciation-assessment#pronunciation-assessment) cover Egypt and Saudi Arabia. Do not silently substitute one for another dialect. Using this service would require consent to send audio to another provider and incur a separate cost.
- **Repetitions, restarts and prolonged sounds.** Offer optional replay markers. Test intentional emphasis, self-correction and repeated syllables separately. [Recognition can omit repetitions](https://machinelearning.apple.com/research/speech-recognition). In [SEP-28k](https://arxiv.org/pdf/2102.12394#page=3), listeners agreed more often on word repetitions than on blocks or prolonged sounds. Start with speaker-marked moments. Test a dedicated audio event detector against independent timestamps before suggesting any automatically. A pause alone cannot establish a block. [ASHA](https://www.asha.org/practice-portal/clinical-topics/fluency-disorders/) describes assessment across settings and languages. Avoid a stuttering diagnosis or severity score. Never deduct points for accent or disfluency.

## Calibrate the reviewer

[Duolingo’s study](https://aclanthology.org/2026.aimecon-main.11.pdf#page=3) combined learner turns for English proficiency assessment, calibrated human raters and used a dedicated pronunciation model. [MEDAL](https://aclanthology.org/2026.findings-eacl.109/) found that model judges struggled with subtle relevance failures in multilingual chatbot conversations. Neither validates Lisani’s judgments.

The [96 fictional exchanges](examples/conversation-review.jsonl) cover four scenes with six variations each in English, Arabic, French and Spanish. Each line is a JSON object. P identifies the partner and S the speaker. A null final speaker turn marks lost evidence, never silence. Each scene and language has six cases covering a direct answer, correction, ambiguity, digression, partner assumption and missing ending. The [archive regression test](../src-tauri/src/conversation/text/tests/archive.rs) checks ordered coverage for 80 complete cases and rejects counting the missing answer in each of the other 16. The examples have no human labels or audio. This test establishes no model accuracy. Do not treat translated versions as independent conversations when estimating accuracy.

To check the loss of context, compare R38 with R90, R32 with R84, R24 with R68 and R02 with R54. Each pair should differ at S1 alone after excluding the case ID. Withhold S1 and both judgments should lose any claim about the speaker’s specific role. Only English currently uses the text route.

1. Have two fluent reviewers check the language, then independently label each dimension and cite the decisive turns before seeing any model output. Record disagreements and resolve them against the rubric. Use separate examples for training reviewers, following [OpenAI’s guidance on human calibration](https://developers.openai.com/api/docs/guides/evaluation-best-practices). Keep translations of a case together when reserving unseen evaluation cases.
2. Freeze the rubric, scene requirements, model version and input type. Run the same held-out cases three times per revision. For a baseline, give the same reviewer only the final question and answer. Report exact agreement with adjudicated human labels for each dimension, three-run agreement, false goal successes, unsupported evidence, missed corrections and abstentions by language, scene and route. Include counts and denominators. Report coverage as the fraction of eligible judgments returned. Count an appropriate abstention on lost audio separately from an unanswered, ratable case. Report missing outputs separately. Six cases per group can reveal failures but cannot establish population accuracy.
3. Use [independently annotated recordings](research.md#how-to-test-a-change) for speech. Measure false markers per minute, missed events, timestamp error and withholding by language, accent, device and noise. Include speakers who stutter in judging usefulness. Test the same words with a deliberate pause, a rising or falling ending and lost audio.
4. Compare saved conversations only within the same task, language, difficulty, turn mode, rubric, model and measurement version. Keep legacy single-answer comparisons separate. For personal rehearsals, compare goal attainment only when the speaker confirms the same task. Display the three outcomes individually, without a composite score.
