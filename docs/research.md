# What can you hear in an answer?

Suppose a teammate says, “Tuesday, sorry, Thursday.” A transcript that keeps only Thursday gets the decision right. It also loses the moment the speaker might want to hear again. Lisani keeps playback independent of the wording used for the next question.

## How a turn ends

A gap might be time spent weighing two options. In [Natural conversation](product.md#natural-conversation), GPT-Live decides when to reply. The [instructions](../src-tauri/src/conversation/live_dialogue.txt) ask it to allow pauses, repetitions and restarts. It can still interrupt. For a speaker who wants to decide when to finish, choose **Take your time**. Leave a sentence unfinished for fifteen seconds, then finish it and select **Send reply**. Both halves should be on the same recording.

Participants in the [Conversate interview study](https://arxiv.org/pdf/2410.05570#page=14) described how follow-up questions helped them elaborate. In a [public speaking experiment](https://eprints.gla.ac.uk/253965/1/253965.pdf), personalized feedback after practice helped on some measures. These studies give us reasons to try a follow-up and save comments for review. They don’t establish that practising with Lisani changes how someone speaks at work.

Repeating a question makes it familiar. A [study of repeated narratives](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/D28EDD7E3D0FA15630165538D706E80F/S0272263121000358a.pdf) found mixed changes in fluency and limited transfer to a different task. A useful check outside the app is to ask a colleague what decision they heard and why.

## What an exercise can test

A caller says “Thursday at three.” Did the listener hear the right day? In [recorded conversations across twelve languages](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0136100), listeners asked for repetition, asked specific questions and proposed interpretations. In a [rehearsal](product.md#start-an-ai-conversation) about moving an appointment, ask the partner to repeat the agreed time. A generated reply cannot establish what a human listener would have heard.

After rehearsing a job interview, ask a listener what the speaker did and what changed. After practising a refusal with a friend, ask whether the speaker agreed to help. A [controlled study of presentation feedback](https://bera-journals.onlinelibrary.wiley.com/doi/abs/10.1111/bjet.12987) found that gains differed by skill. A single score could hide whether someone explained the chart or answered the objection.

Listeners can disagree about how easy a speaker is to understand. In a small [study of contrastive stress](https://files.eric.ed.gov/fulltext/EJ1174193.pdf#page=14), listeners’ ratings of ease of understanding and fluency differed. Lisani doesn’t infer comprehension from pitch.

### Breathing and phrasing

**Quick breath** offers a quiet interval. The [NHS exercise](https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/) describes gentle breathing without forcing a breath. The [Cambridge relaxation guide](https://www.cuh.nhs.uk/patient-information/leaflet-9-relaxation-and-mindfulness-scripts/) includes attending to the shoulders and hands. In [Quick breath](product.md#quick-breath), you choose three, four or five seconds for each inhale and exhale. Neither guide establishes a best speaking rhythm or preparation time for a call.

[Measurements of breathing during reading and spontaneous speech](https://pubmed.ncbi.nlm.nih.gov/20588052/) show differences in where people inhale.

## What the microphone measures

[Delivery analysis](../src-tauri/src/delivery.rs) uses sound alone. A prompt can be in English and the answer in another language. Background noise, a second speaker and automatic microphone gain can all change the result.

| Measure | How Lisani gets it | What to listen for |
| --- | --- | --- |
| Speech and gaps | The [WebRTC detector](https://webrtc.googlesource.com/src/+/refs/heads/main/common_audio/vad/vad_core.c) classifies 20 ms frames. A gap needs at least 400 ms between detected speech. | A quiet word may sound like a gap to the detector. Replay includes a little audio on either side. |
| Speech share | Divide detected speech time by the full answer recording. | Starting early or leaving the microphone on after the last word lowers this percentage. |
| Gaps per minute | Divide the internal gap count by the recording length in minutes. | One deliberate pause in a ten-second answer gives six gaps per minute. Listen to the actual gap. |
| Pitch range (internal only) | A periodicity estimate on voiced samples gives the middle 80% of the estimates. | A second voice, a hum or music can supply a stronger pitch than the speaker. Check against [Praat’s pitch display](https://praat.org/manual/Pitch.html). |
| Ending level | Lisani compares the average power in the final 600 ms of detected speech with earlier speech in that take. | Turning away from the mic can make the last words quieter. Without [microphone calibration](https://praat.org/manual/sound_pressure_calibration.html), comparing volumes across devices is unreliable. |
| Overall pace | Count words in the English transcript and divide by the recording length in minutes. | Thinking time counts. Ten words in ten seconds gives 60 words per minute, even if five seconds were silent. |

The [live bars](../src-tauri/src/capture/spectrum.rs) show the current sound in fixed frequency bands. The two sides mirror each other. A bar can respond to a fan or a tap on the desk.

The speech detector needs three voiced frames in the last 200 ms. A completed recording needs at least one such interval and 240 ms of detected speech in total. This keeps a series of spaced clicks from adding up to a spoken answer. Background voices and some noises can still pass. Lisani uses a [moving window](https://github.com/wiseman/py-webrtcvad/blob/master/example.py) with its own thresholds. These checks determine whether the recording can support review. In manual modes the partner receives a checked recording. In Natural conversation the partner hears audio as it streams. [GPT-Live 1.2](https://developers.openai.com/api/docs/models/gpt-live-1.2) is the only AI model in this path. Lisani uses the same session for the next question, transcript, optional visual input and final assessment.

The 400 ms gap rule sets a minimum for gap markers. It says nothing about how long a pause should be. [Speaking rates vary across languages](https://www.isca-archive.org/speechprosody_2004/pellegrino04_speechprosody.pdf). An alternative for comparing pace within one language is to estimate syllables using [Tempo](https://github.com/hugoquene/tempo). Its intensity peaks can miss unstressed syllables.

## Speech and visual checkpoints

[OpenAI’s transcript events](https://developers.openai.com/api/docs/guides/live-conversations) give fragments with start and end times on the session timeline. [Lisani](../src/live/checkpoints.ts) translates those times to the recording, groups nearby fragments and clips them to the answer. A checkpoint points to a phrase or measured gap. Its start time is approximate. The model can omit a repetition, merge several sounds into a word or return no usable timing.

| Suggested moment | What supports replay | A reason to withhold or dismiss it |
| --- | --- | --- |
| Repeated sound, filler, restart, prolonged sound or pace | A model observation points to words in one timed phrase. Local checks also match short repeats and a few filler spellings in the GPT-Live transcript. | A quote occurs twice, “very, very” adds emphasis or a change of date is deliberate. |
| Pause | Local speech detection identifies a gap inside the answer. | A quieter word falls below the detector’s threshold. |
| Possible speech block | GPT-Live reports an interrupted attempt and identifies words that follow. One measured gap ends near the start of the matching phrase. | Silence alone, two nearby gaps, missing words or a deliberate pause. |
| Repeated lip movement | GPT-Live reports visible movement while speaking a matching phrase. At least three frames cover part of that phrase. No gap is required. | Ordinary articulation, a second person in frame or a moment when the mouth is obscured. |
| Possible block with visible movement | In addition to the audio evidence, the model reports repeated attempts to start. The gap contains at least three camera frames with at most 400 ms between adjacent samples. | Looking away, a still face, sparse frames or mouth movement without an audible interruption. |
| Grammar or clarity | An exact quote in one timed phrase and a distinct alternative. | The transcript misheard a word, the alternative changes intent or the original is natural in the speaker’s dialect. |

The [review prompt](../src-tauri/src/conversation/live_prompt.txt) asks for up to six observations across the conversation. Lisani combines eligible observations with local replay cues, retaining up to 12 checkpoints per answer. A numerical limit, a matching quote and a sequence of frames are checks on available evidence. They cannot verify what someone experienced. Visual review does not classify emotion, identity, health, personality or the quality of a facial expression.

[Apple’s study of recognition for people who stutter](https://machinelearning.apple.com/research/speech-recognition) shows how disfluencies can affect recognition. In [SEP-28k](https://arxiv.org/pdf/2102.12394#page=3), agreement among listeners was higher for word repetitions than for blocks or prolonged sounds. [ASHA](https://www.asha.org/practice-portal/clinical-topics/fluency-disorders/) describes assessment with self-report and samples across tasks and situations. These sources support treating suggested moments as prompts for speaker review. They provide no accuracy estimate for Lisani. A checkpoint count cannot diagnose stuttering or measure severity.

## Compare answers across conversations

The [conversation benchmark](conversation-review.md) includes all completed exchanges with one partner. It sums the time from first to last detected speech within each answer before calculating rates. The [shared tests](../src/conversation/benchmark.test.ts) check this calculation in every scene and language. The fictional interview pair R38 and R90 differs only in the first answer, which matters even after the recording expires.

The table above describes **Timing and delivery** for one recorded answer. Its denominator includes the entire recording. Partner speech, network delay and time between turns fall outside both calculations. The [shared calculation](../src/practice/feedback.ts) withholds both per-minute rates below five seconds and pace below eight words. These are display cutoffs. Even above them, one gap or recognition error can change a short answer’s rate substantially.

[Morrison and Tavakoli](https://onlinelibrary.wiley.com/doi/10.1111/modl.12883) found that task effects on rate and pausing varied by language group. [Tavakoli’s dialogue study](https://www.degruyterbrill.com/document/doi/10.1515/iral-2016-9994/html) shows how counting time between speakers can change fluency comparisons. Lisani [matches saved answers](../src/progress/history.ts) by exercise, partner language and first answer or follow-up. This leaves differences in question, difficulty, microphone and turn-taking mode. Keep those conditions similar when repeating a scene. A personal rehearsal may have a different goal each time.

The Council of Europe [distinguishes fluency, interaction and coherence](https://www.coe.int/en/web/common-european-framework-reference-languages/table-3-cefr-3.3-common-reference-levels-qualitative-aspects-of-spoken-language-use). A higher speech share cannot show that a listener understood the decision. Keep the speaker’s ratings of clarity, word finding and comfort separate from measurements and listener reports. A skipped rating supplies no evidence.

Run `npm test -- src/practice/benchmark.test.ts` to check the [same fictional answer](../src/practice/benchmark.test.ts) in every scene, language and turn type. A ten-second recording with 7.5 seconds of detected speech and one gap must give 75% and six gaps per minute. Doubling all three quantities must leave both rates unchanged. This tests arithmetic and eligibility. Use [annotated audio](#how-to-test-a-change) to assess the detector.

## Wording and grammar

“Thursday, after the fix” is a natural [short answer](https://www.cambridge.org/core/books/abs/grammar-for-english-language-teachers/ellipsis-and-substitution/5C3339217F5527DE02FB806083E9FCF9) to “When should we ship?” A written grammar checker can flag it as incomplete. Recognition adds another source of error. In [Knill et al., Table 3](https://www.isca-archive.org/slate_2023/knill23_slate.pdf#page=4), the proportion of sentences that differed from a reference correction rose from 43.4% with manual text to 76.8% after automatic recognition and speech cleanup. Exact matching can also reject a perfectly good alternative.

[Grammar suggestions](../src/live/analysis.ts) include the original wording and one possible replacement. Check both against the audio. “Their” and “there” can sound the same. A transcription system’s spelling gives no evidence about how the speaker would write a word.

**Edit transcript** lets the speaker correct a transcript in Review. Editing clears phrase timestamps and suggestions tied to the original wording for that answer and invalidates the conversation assessment. The [Council of Europe’s speaking categories](https://www.coe.int/en/web/common-european-framework-reference-languages/table-3-cefr-3.3-common-reference-levels-qualitative-aspects-of-spoken-language-use) and [phonology guidance](https://www.coe.int/en/web/common-european-framework-reference-languages/phonological-competence) help distinguish intelligibility, vocabulary and interaction when writing exercises.

The English pace estimate is withheld when the transcript includes letters from another script. This check can’t tell English from other languages written in the Latin alphabet. For other languages, select the appropriate partner language before the conversation.

[Partner feedback](../src-tauri/src/conversation/feedback.rs) uses [three judgments](conversation-review.md#use-the-same-questions-in-every-scene) and one action tied to the speaker’s goal. Lisani checks the format and filters quotes, scores and common claims about delivery. These checks cannot ensure that the model preserves a change of mind. Compare “I can publish it” with “I can publish it. No, I can’t publish it.” A suggestion to promise publication conflicts with the second answer.

### Evaluate the partner’s suggestion

Following [OpenAI’s evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices), compare prompt or model revisions on the same fictional exchanges. Keep the goal, earlier turns, language and difficulty fixed. Change only the final detail in each pair.

| Fictional test situation | First ending | Changed ending | Check the suggestion against |
| --- | --- | --- | --- |
| Practice call | “Thursday at ten.” | “Thursday at ten, sorry, Friday at two.” | The final day and time |
| Job interview | “I led the project.” | “I led the tests. My colleague led the project.” | The speaker’s actual contribution |
| Say no to a friend | “I can help Saturday.” | “I can’t help Saturday.” | The refusal, without inventing another offer |
| Your rehearsal | “Friday is confirmed.” | “I need approval for Friday.” | The difference between a plan and a commitment |

Have two reviewers independently mark whether each suggestion preserves final meaning, addresses the stated goal, offers one concrete action and avoids unsupported claims about delivery or comprehension. Record pass, fail or unclear for each criterion. Report counts per scene and language, reviewer disagreements and missing or rejected suggestions separately. Repeat each case equally across revisions. A format check alone cannot establish any of these judgments.

## Other open-source tools

| Project | What to look at |
| --- | --- |
| [PODIUM](https://github.com/yohaann196/podium) | An impromptu speaking prompt works without a microphone. |
| [Le Pupitre](https://github.com/esandorfi/lepupitre) | Its [privacy guide](https://github.com/esandorfi/lepupitre/blob/main/PRIVACY.md) describes what happens to a recorded practice. |
| [SpeechImprover](https://github.com/adervec/SpeechImprover) | [Attempt comparison](https://github.com/adervec/SpeechImprover/blob/main/speechimprover/src/views/Compare.jsx#L84-L109) and the [privacy implications of browser transcription](https://github.com/adervec/SpeechImprover/blob/main/PRIVACY.md). |
| [YourSpeakReps](https://github.com/iamrishavraj1/yourspeakreps) | Follow-ups for interviews. Read the [word matching code](https://github.com/iamrishavraj1/yourspeakreps/blob/main/src/yourspeakreps/session.py#L22-L30) and try “I like that idea” before treating “like” as a filler. |
| [Mimora](https://github.com/vikonix/Mimora) | Reference playback for imitating a phrase. An unscripted reply has no single correct reading. |

## What to compare before changing a model

Compare revisions of the [manual](../src-tauri/src/conversation/live_prompt.txt) and [live](../src-tauri/src/conversation/live_dialogue.txt) instructions, transcript grouping and replay rules on the same permitted material. Keep the app’s model fixed. Record the app revision, device, turn-taking mode, partner language, recording conditions, camera choice, missing outputs and any discarded checkpoints. Repeat a case with a quiet ending, a negation, a deliberately repeated word or an obscured face. Compare each outcome separately.

### How to test a change

Start with two examples that differ in one detail. For a repeated phrase, contrast deliberate emphasis with a correction. Mark the relevant audio before looking at the program’s output. Have two listeners check the intended meaning independently. Retain the disagreement when they can’t tell.

Report suggested moments per minute and how many matched independently marked events. Include false markers per minute, missed examples, start and end timing error and how often the software withheld feedback. Report the number of examples behind each result. Separate results by language, recording conditions, event type and camera availability. Ask speakers who stutter whether the marked range captures what they wanted to review. A user dismissal may express preference or disagreement. Measure it separately from detection errors. Measure time to first replay independently of time to a transcript. A change that improves aggregate word accuracy can still lose the word “don’t”.

Use synthetic material in the repository. For outside evaluation, check the [AMI corpus license](https://groups.inf.ed.ac.uk/ami/corpus/license.shtml) and [Speak & Improve terms](https://researchdatasets.cambridge.org/datasets/speak-and-improve-corpus-2025) first. Permission to study a recording can differ from permission to publish it.
