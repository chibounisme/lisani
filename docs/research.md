# What can you hear in an answer?

Suppose a teammate says, “Tuesday, sorry, Thursday.” A transcript that keeps only Thursday gets the decision right. It also loses the moment the speaker might want to hear again. Lisani keeps playback independent of the wording used for the next question.

## Why the speaker ends the turn

A gap might be time spent weighing two options. In [Talk Buddy](https://github.com/michael-borck/talk-buddy), the [hands-free setting](https://github.com/michael-borck/talk-buddy/blob/27b53c898eab73dab8ccc171f1eb9344eeda6928/src/renderer/turn/handsFree.ts#L40-L47) can hand off after 1.4 seconds of silence. Lisani waits for **Done speaking**. Try leaving a full sentence unfinished for fifteen seconds, then finish it. Both halves should be on the same recording.

Participants in the [Conversate interview study](https://arxiv.org/pdf/2410.05570#page=14) described how follow-up questions helped them elaborate. In a [public speaking experiment](https://eprints.gla.ac.uk/253965/1/253965.pdf), personalized feedback after practice helped on some measures. These studies give us reasons to try a follow-up and save comments for review. They don’t establish that practising with Lisani changes how someone speaks at work.

Repeating a question makes it familiar. A [study of repeated narratives](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/D28EDD7E3D0FA15630165538D706E80F/S0272263121000358a.pdf) found mixed changes in fluency and limited transfer to a different task. A useful check outside the app is to ask a colleague what decision they heard and why.

## What an exercise can test

A caller says “Thursday at three.” Did the listener hear the right day? In [recorded conversations across twelve languages](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0136100), listeners asked for repetition, asked specific questions and proposed interpretations. The [practice call](../src/drills/calls.ts) uses a readback so the speaker can catch the wrong time. The written partner can only follow the choices in the scene.

For **Present and take questions**, ask a listener to name the recommendation and the evidence for it. A [controlled study of presentation feedback](https://bera-journals.onlinelibrary.wiley.com/doi/abs/10.1111/bjet.12987) found that gains differed by skill. A single score could hide whether someone explained the chart or answered the objection.

For **Change emphasis**, the listener identifies the detail that changed. In a small [study of contrastive stress](https://files.eric.ed.gov/fulltext/EJ1174193.pdf#page=14), listeners’ ratings of ease of understanding and fluency differed. Lisani doesn’t infer comprehension from pitch. **Give directions** asks the listener to pick a door. **Switch audiences** changes what the listener already knows, a distinction explored in a [study of shared descriptions](https://web.stanford.edu/~clark/1990s/Wilkes-Gibbs.Clark.92.pdf).

### Breathing and phrasing

**Quick breath** offers a quiet interval. The [NHS exercise](https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/) describes gentle breathing without forcing a breath. The [Cambridge relaxation guide](https://www.cuh.nhs.uk/patient-information/leaflet-9-relaxation-and-mindfulness-scripts/) includes attending to the shoulders and hands. Lisani offers one or five minutes, with optional spoken cues and three to five seconds in each direction. These are adjustable cues. Neither guide establishes a best speaking rhythm or preparation time for a call.

[Measurements of breathing during reading and spontaneous speech](https://pubmed.ncbi.nlm.nih.gov/20588052/) show differences in where people inhale. In **Pace a sentence**, place your own marks and try a request without them. In **Read a verse**, try a voice message afterwards. [Comparisons with airflow measurements](https://pubmed.ncbi.nlm.nih.gov/22362007/) show why a pause alone can’t identify an inhalation. The app never labels a gap as a missed breath.

## What the microphone measures

[Delivery analysis](../src-tauri/src/delivery.rs) uses sound alone. A prompt can be in English and the answer in another language. Background noise, a second speaker and automatic microphone gain can all change the result.

| Measure | How Lisani gets it | What to listen for |
| --- | --- | --- |
| Speech and gaps | The [WebRTC detector](https://webrtc.googlesource.com/src/+/refs/heads/main/common_audio/vad/vad_core.c) classifies 20 ms frames. A gap needs at least 400 ms between detected speech. | A quiet word may sound like a gap to the detector. Replay includes a little audio on either side. |
| Pitch range | A periodicity estimate on voiced samples gives the middle 80% of the estimates. | A second voice, a hum or music can supply a stronger pitch than the speaker. Check against [Praat’s pitch display](https://praat.org/manual/Pitch.html). |
| Ending level | Lisani compares the average power in the final 600 ms of detected speech with earlier speech in that take. | Turning away from the mic can make the last words quieter. Without [microphone calibration](https://praat.org/manual/sound_pressure_calibration.html), comparing volumes across devices is unreliable. |
| Overall pace | Count the words in the English transcript and divide by the whole recording time. | Thinking time counts. Ten words in ten seconds gives 60 words per minute, even if five seconds were silent. |

The [live bars](../src-tauri/src/capture/spectrum.rs) show the current sound in fixed frequency bands. The two sides mirror each other. A bar can respond to a fan or a tap on the desk.

**Speech detected** needs three voiced frames in the last 200 ms. A draft or completed recording needs at least one such interval and 240 ms of detected speech in total. This keeps a series of spaced clicks from adding up to a spoken answer. Background voices and some noises can still pass. Lisani uses a [moving window](https://github.com/wiseman/py-webrtcvad/blob/master/example.py) with its own thresholds. Only the transcript shows which words the recognizer heard. A [study of live caption stability](https://research.google/pubs/modeling-and-improving-text-stability-in-live-captions/) found that changing text made reading harder. Lisani marks words that may change, lets you hide them and transcribes the completed recording again.

During a reading, Lisani [matches](../src/drills/alignment.ts) the draft to words in the passage. It allows a restart and needs several matching words to jump a long way ahead. [Research on reading tutors](https://www.cs.cmu.edu/~listen/pdfs/tracking-paper.pdf) compares ways to handle jumps. Lisani’s own rules are tested with [short examples](../src/drills/alignment.test.ts). They measure coverage alone. “We can’t go” and “We can go” differ, but “We can **not** go” can still cover every word in “We can go.” [Whisper can also add words](https://github.com/openai/whisper/blob/main/model-card.md#performance-and-limitations). Check the audio before drawing a conclusion.

The 400 ms gap rule sets a minimum for replay markers. It says nothing about how long a pause should be. [Speaking rates vary across languages](https://www.isca-archive.org/speechprosody_2004/pellegrino04_speechprosody.pdf). An alternative for comparing pace within one language is to estimate syllables using [Tempo](https://github.com/hugoquene/tempo). Its intensity peaks can miss unstressed syllables.

## Wording and grammar

“Thursday, after the fix” is a natural [short answer](https://www.cambridge.org/core/books/abs/grammar-for-english-language-teachers/ellipsis-and-substitution/5C3339217F5527DE02FB806083E9FCF9) to “When should we ship?” A written grammar checker can flag it as incomplete. Recognition adds another source of error. In [Knill et al., Table 3](https://www.isca-archive.org/slate_2023/knill23_slate.pdf#page=4), the proportion of sentences that differed from a reference correction rose from 43.4% with manual text to 76.8% after automatic recognition and speech cleanup. Exact matching can also reject a perfectly good alternative.

**Edit transcript** lets the speaker correct a transcript before requesting coaching. Editing clears phrase timestamps and any suggestion about the old words. The [Council of Europe’s speaking categories](https://www.coe.int/en/web/common-european-framework-reference-languages/table-3-cefr-3.3-common-reference-levels-qualitative-aspects-of-spoken-language-use) and [phonology guidance](https://www.coe.int/en/web/common-european-framework-reference-languages/phonological-competence) help distinguish intelligibility, vocabulary and interaction when writing exercises.

[Follow-ups](../src/practice/followUp.ts) match [phrases](../src/practice/listenerCues.ts) from the answer to written questions. The tone setting changes the wording of the question. For “I can’t do Monday. I can do Friday.” the prompt quotes Friday. For “Monday or Friday?” it uses the prepared question. These rules can miss an offer. **Edit transcript** lets the speaker change the text.

English edits and word counts are withheld when the transcript includes letters from another script. This check can’t tell English from other languages written in the Latin alphabet. Choose **Any language** when practising in another language.

[Optional OpenAI coaching](openai.md) uses the displayed task, answer and any approved timing. [Structured output](https://developers.openai.com/api/docs/guides/structured-outputs/) constrains the reply format. Lisani checks the quoted sentence and whether the requested focus permits the suggestion. A quote can be accurate yet misleading. For “I can publish it. No, I can’t publish it”, withhold advice to lead with the earlier promise. [Native](../src-tauri/src/openai/tests/boundary.rs) and [interface](../src/openai/client.test.ts) tests cover that pair. New wording can still fool both checks.

## Other open-source tools

| Project | What to look at |
| --- | --- |
| [PODIUM](https://github.com/yohaann196/podium) | An impromptu speaking prompt works without a microphone. |
| [Le Pupitre](https://github.com/esandorfi/lepupitre) | Its [privacy guide](https://github.com/esandorfi/lepupitre/blob/main/PRIVACY.md) describes what happens to a recorded practice. |
| [SpeechImprover](https://github.com/adervec/SpeechImprover) | [Attempt comparison](https://github.com/adervec/SpeechImprover/blob/main/speechimprover/src/views/Compare.jsx#L84-L109) and the [privacy implications of browser transcription](https://github.com/adervec/SpeechImprover/blob/main/PRIVACY.md). |
| [YourSpeakReps](https://github.com/iamrishavraj1/yourspeakreps) | Follow-ups for interviews. Read the [word matching code](https://github.com/iamrishavraj1/yourspeakreps/blob/main/src/yourspeakreps/session.py#L22-L30) and try “I like that idea” before treating “like” as a filler. |
| [Mimora](https://github.com/vikonix/Mimora) | Reference playback for imitating a phrase. An unscripted reply has no single correct reading. |

## What to compare before changing a model

Lisani runs [Whisper base.en](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.en.bin) through [whisper.cpp](https://github.com/ggml-org/whisper.cpp). The [model license](https://github.com/openai/whisper#license) permits redistribution. Download the 148 MB model in Settings. The app bundle contains no model files.

| Question | Candidate | A useful comparison |
| --- | --- | --- |
| Do quiet words go missing? | [Silero VAD](https://github.com/snakers4/silero-vad/blob/v6.2.3/src/silero_vad/utils_vad.py#L272-L297) with its [2.22 MB ONNX model](https://github.com/snakers4/silero-vad/blob/v6.2.3/src/silero_vad/data/silero_vad.onnx) | Count clipped starts and false gaps in the same rooms as the WebRTC test. |
| Does a transcript preserve a change of mind? | [Cohere Transcribe 2 Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) | Compare clean and verbatim output on dates, negation and repeated words. |
| Can a listener find a phrase faster? | [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) or [Qwen3 ForcedAligner](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B) | Compare replay start times with a human annotation. An aligner needs the correct words first. |
| Can a smaller download keep the same accuracy? | [Handy’s transcribe.cpp](https://github.com/handy-computer/transcribe.cpp) | Compare its [quantized English variants](https://github.com/handy-computer/transcribe.cpp/blob/main/docs/models/whisper.md) with the same recordings and hardware. |
| Does a follow-up still make sense after a correction? | [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) or [llama.cpp](https://github.com/ggml-org/llama.cpp) with [Qwen2.5 1.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) | Compare with the prepared question. Ask reviewers which question fits “ship” and which fits “don’t ship”. |

### How to test a change

Start with two examples that differ in one detail. For a repeated phrase, contrast deliberate emphasis with a correction. Mark the relevant audio before looking at the program’s output. Have two listeners check the intended meaning independently. Retain the disagreement when they can’t tell.

Report false markers per minute, missed examples, timing error and how often the software withheld feedback. Separate results by recording conditions and language. Measure time to first replay independently of time to a transcript. A change that improves aggregate word accuracy can still lose the word “don’t”.

Use synthetic material in the repository. For outside evaluation, check the [AMI corpus license](https://groups.inf.ed.ac.uk/ami/corpus/license.shtml) and [Speak & Improve terms](https://researchdatasets.cambridge.org/datasets/speak-and-improve-corpus-2025) first. Permission to study a recording can differ from permission to publish it.

## Optional OpenAI analysis

**Compare with OpenAI** requests a second transcript of one recording. The [native client](../src-tauri/src/openai/network.rs) or the explicitly selected [local helper](../scripts/provider.mjs) sends the WAV and model name to [GPT-Transcribe](https://developers.openai.com/api/docs/guides/speech-to-text). The preview uses [the published per-minute rate](https://developers.openai.com/api/docs/models/gpt-transcribe). Review [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) before sending sensitive material. [Key handling and setup](openai.md).
