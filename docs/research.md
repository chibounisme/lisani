# Lisani · Research for the first desktop version

12 December 2026 · Research notes. The comparisons below use published studies, source code, documentation and model cards. No product, model or recording was tested. See the [product brief](product.md) for intended behavior and [engineering](engineering.md) for stack decisions.

**Recommendation for discussion.** Build the practice experience, the link between evidence and advice, and the speaker’s control over personal data. Borrow speech models first. Start a new model only when a repeatable error matters to speakers and there is suitable training data.

[Practice](#what-a-session-could-feel-like) · [Existing tools](#existing-open-source-tools) · [Audio measurements](#measuring-the-recording-without-a-transcript) · [Speech models](#local-speech-models-worth-comparing) · [Grammar](#grammar-and-expression-in-spoken-english) · [Adaptive questions](#how-adaptive-practice-could-stay-offline) · [Cloud options](#optional-openai-analysis) · [Validation](#what-lisani-could-build-and-how-to-check-it)

## What a session could feel like

Imagine a teammate asks, “Should we ship today?” You say, “I’d wait until Tuesday … sorry, Thursday. Two customers still can’t check out.”

1. **Think and speak.** The question stays visible. You can ask for a cue, take your time and choose **Done speaking**. Silence never ends the turn. The speaker gets the first attempt.
2. **Respond.** A scripted follow-up might ask “What would change your mind?” An adaptive one could ask “What would you have to see at checkout before you’d ship?” A **Misheard me** action lets you correct the text or switch to a prepared question.
3. **Review one moment.** Replay the date correction in context. The speaker fixed the date. Preserve both dates for replay and use Thursday when interpreting the answer. If the audio is unclear, ask for confirmation or skip the suggestion.
4. **Try one change.** “Does Thursday stand out when you listen back? Try emphasizing the new date.” Hear both takes side by side. Keep the detailed observations available. A second attempt is optional.

Use that flow for four kinds of practice. These are original examples, ready to try aloud without an app.

| Practice | First prompt | A possible follow-up or retry |
| --- | --- | --- |
| Thinking on the spot | What ordinary tool would you miss tomorrow? | What did you last use it for? |
| Technical discussion | A change saves a day now but complicates maintenance. What do you recommend? | Explain the cost to someone who doesn’t write code. |
| Everyday conversation | A friend changes plans at the last minute. Suggest a different arrangement. | They can only meet tonight. What would work for both of you? |
| Pace and expression | Ask someone to send the revised quote by Friday. | Say it once to clarify **which quote** and again to clarify **when**. Which word stands out? |

## What the evidence supports

- Ask the speaker whether the listener understood the message and how it felt to speak. Let the speaker decide when to finish.
- **Keep coaching out of the way.** People in the [Conversate interview study](https://arxiv.org/pdf/2410.05570#page=14) described contextual questions as helpful for elaborating. [A public speaking experiment](https://eprints.gla.ac.uk/253965/1/253965.pdf) found benefits on some measures from personalized feedback after practice. These studies support trying the design. They do not establish that one follow-up, a particular model or this sequence improves daily conversations.
- **Test a new situation.** [A study of repeated English narratives](https://www.cambridge.org/core/services/aop-cambridge-core/content/view/D28EDD7E3D0FA15630165538D706E80F/S0272263121000358a.pdf) found mixed effects on different fluency measures and limited effects on a new task a week later. Check whether someone can use the skill on a fresh question and in a real interaction. A polished second take only tells us about that take.

## Existing open-source tools

The licenses below cover the projects’ code. Some options require model downloads, outside services or separately licensed resources.

| Project | What to try or study | Design implication |
| --- | --- | --- |
| [PODIUM](https://github.com/yohaann196/podium) · MIT | Untimed impromptu speaking in a single HTML file | An exercise can work before microphone access. |
| [Le Pupitre](https://github.com/esandorfi/lepupitre) · Apache 2.0 | Mac and Windows recording, optional Whisper and [local history](https://github.com/esandorfi/lepupitre/blob/main/PRIVACY.md) | Separate replay from the decision to keep a recording. |
| [SpeechImprover](https://github.com/adervec/SpeechImprover) · MIT | [Compare attempts](https://github.com/adervec/SpeechImprover/blob/main/speechimprover/src/views/Compare.jsx#L84-L109) in a browser | Its [privacy notes](https://github.com/adervec/SpeechImprover/blob/main/PRIVACY.md) explain how browser transcription can send audio away even when storage is local. |
| [Talk Buddy](https://github.com/michael-borck/talk-buddy) · MIT | Desktop role-play with local models or hosted providers | [Hands-free mode](https://github.com/michael-borck/talk-buddy/blob/27b53c898eab73dab8ccc171f1eb9344eeda6928/src/renderer/turn/handsFree.ts#L40-L47) can hand off after 1.4 seconds of silence. Keep explicit turn control. |
| [YourSpeakReps](https://github.com/iamrishavraj1/yourspeakreps) · Apache 2.0 | Local English interviews using Ollama and faster-whisper | Inspect its follow-ups. [Literal filler matching](https://github.com/iamrishavraj1/yourspeakreps/blob/main/src/yourspeakreps/session.py#L22-L30) can misread “I like that idea.” |
| [Mimora](https://github.com/vikonix/Mimora) · MIT | Offline English and Spanish phrase imitation with reference playback | Useful for future pronunciation drills. Spontaneous answers have no reference script. |

## Measuring the recording without a transcript

Start with an English prompt such as “Explain a decision you made today.” Let the speaker replay two takes and compare where they paused. These measurements can run offline without knowing the language. Check accuracy in each language before comparing results.

**Recording quality.** Simple signal processing can flag [possible clipping](https://manual.audacityteam.org/man/find_clipping.html) when consecutive samples hit the recording limit. Compare the [average signal level (RMS)](https://manual.audacityteam.org/man/contrast.html) during speech with a short sample of room noise. Keep level comparisons within a take. Measuring actual sound pressure requires [microphone calibration](https://praat.org/manual/sound_pressure_calibration.html).

**Timing.** Start with [WebRTC voice activity detection](https://github.com/wiseman/py-webrtcvad#how-to-use-it). Its [statistical detector](https://webrtc.googlesource.com/src/+/refs/heads/main/common_audio/vad/vad_core.c) marks whether each 10, 20 or 30 ms frame contains speech. The [C code uses BSD terms and the Python wrapper uses MIT](https://github.com/wiseman/py-webrtcvad/blob/master/LICENSE). Show estimated speaking time and gaps between speech segments. A gap alone cannot distinguish a deliberate pause from a block or missed quiet speech.

If WebRTC misses quiet starts, try [Silero VAD](https://github.com/snakers4/silero-vad/blob/v6.2.3/src/silero_vad/utils_vad.py#L272-L297). It estimates speech probabilities and turns them into timestamps. Its [2.22 MB ONNX model](https://github.com/snakers4/silero-vad/blob/v6.2.3/src/silero_vad/data/silero_vad.onnx) needs a runtime. The [code](https://github.com/snakers4/silero-vad/blob/v6.2.3/LICENSE) and [v6.2.3 ONNX weights](https://github.com/snakers4/silero-vad/discussions/817) are both MIT licensed. Compare missed starts and false gaps against recordings marked by hand in quiet and noisy rooms.

**Pace and pitch.** Use [Praat](https://praat.org/manual/Acknowledgments.html) (GPL v3 or later) as a reference for [pitch](https://praat.org/manual/Pitch.html) and [intensity](https://praat.org/manual/Intensity.html). Hugo Quené’s [Tempo script](https://github.com/hugoquene/tempo) (GPL v3) estimates syllables per second from intensity peaks. Dividing by total time includes pauses. Dividing by estimated speaking time excludes them. Neither calculation gives words per minute.

For pitch during voiced speech, try [WORLD’s Harvest](https://github.com/mmorise/World/blob/master/src/world/harvest.h) ([BSD](https://github.com/mmorise/World/blob/master/LICENSE.txt)). [SwiftF0](https://github.com/lars76/swift-f0) adds confidence estimates but can follow background music. Its [code is MIT licensed](https://github.com/lars76/swift-f0/blob/main/LICENSE). Verify weight terms before bundling.

Leave [openSMILE](https://github.com/audeering/opensmile/blob/master/LICENSE) out of the default distribution. Its research license restricts commercial use even for free products.

**A practical distinction.** In a minute containing 180 syllables and 15 seconds of internal gaps, overall pace is 3 syllables per second. The estimate during speech alone is 4. A speaker could leave more room between ideas while articulating just as quickly. Treat each as an estimate, compare similar situations and give the speaker the choice to listen. [Cross-language rate research](https://www.isca-archive.org/speechprosody_2004/pellegrino04_speechprosody.pdf) supports studying acoustic estimates over whole excerpts. It supplies no universal target.

## Local speech models worth comparing

The recording is the source for playback. Keep a time-aligned account of what was heard, including self-corrections, separate from the wording the speaker meant. A corrected transcript should update the follow-up and grammar feedback without rewriting the audio or changing measured gaps.

| Candidate | What it adds | Important limit |
| --- | --- | --- |
| [Cohere Transcribe 2 Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) · Apache 2.0 weights and [Transformers](https://github.com/huggingface/transformers) runtime | First comparison for completed answers. Verbatim and clean modes, word times and alignment of supplied text. The [model repository](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano/tree/main) is about 933 MB. | No native streaming. Supports 14 languages including English, Arabic and French. Word timing was evaluated only in English, French and Dutch. Local latency and Tunisian Arabic remain open questions. |
| [Whisper base.en](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-base.en.bin) and [whisper.cpp](https://github.com/ggml-org/whisper.cpp) · [MIT weights](https://github.com/openai/whisper#license) and MIT runtime | A smaller English baseline at 148 MB. CPU and Apple Silicon support. | Check intended wording separately from preservation of repeated sounds. |
| [Moonshine English streaming](https://github.com/moonshine-ai/moonshine) · MIT code and English models | Investigate if fast partial text becomes useful. | Interim text can change. Some older non-English models have different terms. |
| [Parakeet TDT 0.6B v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3) · CC BY 4.0 weights | Another transcription baseline with character, word and segment timestamps. | Check runtime, attribution, local speed and handling of restarts independently. |
| [Qwen3 ForcedAligner](https://huggingface.co/Qwen/Qwen3-ForcedAligner-0.6B) · Apache 2.0 weights and [code](https://github.com/QwenLM/Qwen3-ASR) | Find the time of a supplied phrase in up to five minutes of speech. Useful for reading practice or corrected text. | An aligner doesn’t recover words missing from its input. Verify the alignment before attaching advice. |

**Why compare models on the same recordings?** On [Nyra’s English benchmark](https://github.com/nyrahealth/nyra_verbatim_speech_benchmark), a prerelease Nano scored 87.0 on repeated-word F1, versus 6.4 for Whisper Large v3 on a 0–100 scale. F1 combines precision and recall. The [English set](https://huggingface.co/datasets/nyralabs/disfluency_speech_english) has one speaker identifier. Compare models on held-out speakers before using repetition counts.

## Grammar and expression in spoken English

Use the [Council of Europe’s speaking categories](https://www.coe.int/en/web/common-european-framework-reference-languages/table-3-cefr-3.3-common-reference-levels-qualitative-aspects-of-spoken-language-use) to distinguish language range, accuracy, fluency, interaction and coherence. Its [phonology guidance](https://www.coe.int/en/web/common-european-framework-reference-languages/phonological-competence) prioritizes intelligibility over accent imitation. These categories can guide prompts. Assigning a proficiency level would require separate validation.

**A correction needs evidence.** If asked when to release, “Thursday, after the fix” is a natural [short answer](https://www.cambridge.org/core/books/abs/grammar-for-english-language-teachers/ellipsis-and-substitution/5C3339217F5527DE02FB806083E9FCF9). Preserve intentional fragments, dialect, technical names and the speaker’s final choice after a restart. A formal alternative is a style suggestion. For a possible error, offer the exact words, replay, a way to correct the transcript and a short explanation. Discard advice tied to text the speaker changes.

Two findings argue for restraint.

- In [Knill et al., Table 3](https://www.isca-archive.org/slate_2023/knill23_slate.pdf#page=4), sentence mismatch against a reference correction rose from 43.4% with manual input to 76.8% with automatic recognition and disfluency processing. Exact match also rejects valid alternative wordings.
- In the [2025 Speak & Improve Challenge, Table 5](https://www.isca-archive.org/slate_2025/qian25_slate.pdf#page=4), the sole open-track grammar feedback entry matched reference edits with 39.6% precision and 30.4% recall. This is one system on one task. It illustrates why a persuasive explanation needs checking.

Compare a small set of spoken-English rules against [Harper](https://github.com/Automattic/harper) (Apache 2.0) or [LanguageTool core](https://github.com/languagetool-org/languagetool) (LGPL 2.1 or later). Both start from written text. Suppress spelling, punctuation and capitalization advice on machine transcripts. [ERRANT](https://github.com/chrisjbryant/errant) can categorize differences between an original and a human correction during evaluation.

## How adaptive practice could stay offline

**Scripted practice** uses locally bundled questions. **Adaptive practice** uses a local transcript to choose a question for the specific answer. Test these approaches against each other before choosing a runtime.

1. Start with a few reviewed follow-ups per situation and explicit rules. An answer that gives a recommendation but no reason can prompt “What makes you lean that way?”
2. Compare that with [MiniLM](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) matching answers to example replies. Its [quantized ONNX files](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2/tree/main/onnx) are about 23 MB each. Select only reviewed questions. Check “ship” versus “don’t ship” and fall back to a neutral question when the match is weak.
3. Compare generating one question locally with [llama.cpp](https://github.com/ggml-org/llama.cpp) and [Qwen2.5 1.5B Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) (Apache 2.0, [1.12 GB for Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/blob/main/qwen2.5-1.5b-instruct-q4_k_m.gguf)). Keep it only if listeners judge it more relevant and it preserves meaning. Download size excludes runtime memory and temporary storage.

[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) is an offline runtime to investigate for supported speech models and voice activity detection. Verify support for each exact model before choosing it. A single turn needs a question, an answer and a bounded reply. No autonomous agent needs access to the microphone, storage or network.

### Offline packaging and voice options

Keep capture and playback on the device. Let analysis read the completed take and return timed observations. Grammar and follow-ups can use the transcript independently. If a model is missing or fails, replay and scripted practice remain available. Keep any cloud request separate from that path.

**A smaller offline installation.** [Handy’s transcribe.cpp](https://github.com/handy-computer/transcribe.cpp) is a community C++ runtime with Rust and Swift bindings. Its compressed Q8_0 models enable a comparison without a separate Python installation. [Whisper base.en and small.en](https://github.com/handy-computer/transcribe.cpp/blob/main/docs/models/whisper.md) are 85 MB and 270 MB with segment timing. [Cohere Transcribe 2 Nano](https://github.com/handy-computer/transcribe.cpp/blob/main/docs/models/cohere-transcribe-2.0-nano.md) is 528 MB with word timing and verbatim mode. These are alternative model files, excluding application and runtime size. Check [word alignment errors](https://github.com/handy-computer/transcribe.cpp/blob/main/docs/models/cohere-v2.md) against marked recordings before trusting highlight positions.

**A voice for the practice partner.** [Web Speech voices](https://webaudio.github.io/web-speech-api/#tts-section) may be local or remote. Verify a local voice is available, or include one with the app. [KittenTTS Nano and voice files](https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8/tree/main) total 27.7 MB before runtime and pronunciation resources. Its [preview web library](https://github.com/KittenML/KittenTTS-web) defaults to online resources and analytics. Bundle its dependencies, disable analytics and check [pronunciation data terms](https://raw.githubusercontent.com/espeak-ng/espeak-ng/59eb19938f12e30881c81d86ce4a7de25414c9f4/dictsource/en_rules) before considering distribution.

**Two different privacy checks.** On a clean, disconnected computer, install and finish the first spoken session without a model download. On a connected computer, verify that local mode opens no outbound connections. Include setup, first voice playback and error recovery. [Tauri can bundle resources](https://v2.tauri.app/develop/resources/) and its [Windows offline installer](https://v2.tauri.app/distribute/windows-installer/#offline-installer) adds around 127 MB to include the web runtime.

**What fits in the default download?** A 528 MB transcript model, a 23 MB question matcher, 27.7 MB of voice files and a 127 MB Windows runtime total roughly 706 MB before the app, inference libraries, pronunciation resources and installer overhead. This is a sizing exercise using published file sizes. Compatibility, redistribution rights, packaged size and speed still need verification. The 1.12 GB generative model alone exceeds the [proposed installer budget](engineering.md#desktop-experience-and-performance). Test it as an optional download.

## Optional OpenAI analysis

Keep local practice functional without a network, sign-in or paid key. A possible optional action is **Review this clip with OpenAI**. Preview exactly which words or audio would leave the device, show an estimated cost and ask before sending. A failed local analysis must never switch to cloud automatically.

| Option | What leaves the device | What it can add |
| --- | --- | --- |
| Text review | Only the chosen, editable passage and necessary context | A second opinion on wording, logic or a follow-up. [Sign in with ChatGPT](https://developers.openai.com/siwc/quickstart) supports eligible open-source app use. [Its preview](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) excludes audio and transcription. |
| [GPT-Transcribe](https://developers.openai.com/api/docs/guides/speech-to-text) | Selected audio | An alternative transcript, with hints for technical terms. [At $0.0045 per minute](https://developers.openai.com/api/docs/models/gpt-transcribe), five minutes cost $0.0225 for transcription alone. |
| [GPT-6.3 Astra audio input](https://developers.openai.com/api/docs/guides/audio-understanding) | Selected audio and a specific question | A model can listen to delivery directly. Five minutes at 1,200 billed tokens per minute and [$8 per million](https://developers.openai.com/api/docs/pricing) cost $0.048 for audio input. Prompt and output tokens cost extra. Verify comments against replay. |

Prices are estimates at the review date. [OpenAI’s data controls](https://developers.openai.com/api/docs/guides/your-data) list no abuse-monitoring or application-state retention for file transcription. Responses have different defaults, including up to 30 days of ordinary abuse monitoring, subject to exceptions. Disabling response storage does not eliminate that monitoring. API training is opt-in.

For a user’s own paid API access, investigate a local service controlled by that user that holds the credential and talks directly to OpenAI. Keep keys out of the interface code, shared binaries, logs and project servers. This is a design proposal subject to [API key guidance](https://developers.openai.com/api/reference/overview/) and [the restriction on transferring keys](https://openai.com/policies/services-agreement/). A ChatGPT session token should never be pasted into Lisani.

## What Lisani could build and how to check it

**Show the evidence behind each suggestion.** Each observation should have a time range or exact phrase, its source, a way to check it and a reason to suppress it. Distinguish “the recording got quieter”, “you might want to emphasize the deadline” and “I felt stuck”. Only the speaker can supply the last one. If the recording is too noisy to interpret, offer a microphone check and skip delivery advice.

**Look for patterns within comparable situations.** For example, a speaker may notice that they often trail off when naming a deadline in work updates. Let them replay the relevant endings and decide whether the pattern matters. Exclude takes with a moving microphone or unreliable levels. Show how many comparable takes were available. A single recording can only suggest what to listen for next time.

**Keep the interface quiet.** Show the situation, one prompt, recording state and a keyboard-accessible finish control. On review, lead with a replay and one optional exercise. Put the transcript, measurements and alternatives behind **See details**. Provide [keyboard control](https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html), [text equivalents](https://www.w3.org/WAI/WCAG22/Understanding/audio-only-and-video-only-prerecorded.html) and [control over timing](https://www.w3.org/WAI/WCAG22/Understanding/timing-adjustable.html). Never require someone to interpret a waveform or color alone.

**Test competing approaches on the same examples.** Start with short, consented answers and two independent reviewers. Include varied accents, quiet voices, headsets, laptop mics, noise, code-switching, long thoughts, deliberate emphasis, changed dates and negation. Hold back entire speakers and situations for the final comparison. Keep a record of disagreements. A small pilot can expose failures without proving general accuracy.

| Question | Check before relying on the result |
| --- | --- |
| Can someone hear the exact moment? | Compare boundaries with human annotations. Report timing error, missed starts and false markers per minute. Confirm that even a long pause leaves the turn open. |
| Did the system preserve meaning? | Measure word errors and separately check names, numbers, negation, repetitions and repairs. Score the verbatim and intended transcripts against different references. |
| Is the advice justified? | For each kind of suggestion count valid flags, missed examples, false flags and abstentions. Compare automatic and corrected transcripts. An invented quote invalidates that suggestion. |
| Does a follow-up make sense? | Blind reviewers to which approach produced it. Ask whether it responds to the speaker’s point, invents a premise or supplies the answer. Compare with a prepared question. |
| Is it repeatable? | Repeat identical inputs after each change. Keep the audio methods, rules, prompt and model versions identifiable. Check for contradictory advice. [Structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) constrain format. [Human evaluation](https://developers.openai.com/api/docs/guides/evaluation-best-practices) checks the content. |
| Does practice transfer? | Ask a listener who has not seen the prompt to restate the decision and reason. Try a different prompt later. Separately ask the speaker about ease and taking part in a real interaction. |
| Is it private and usable? | Try a disconnected computer, denied microphone, interrupted input, absent model, correction, discard and restart. Check local files, logs, outgoing traffic and deletion. Measure time to feedback and peak memory on intended hardware. |

**A first original detector.** Compare a simple rule for a repeated phrase against a small classifier that uses adjacent audio, words and timing. Include rhetorical repetition, quoted speech, repairs and recognition errors as counterexamples. Merge overlapping predictions. Keep the feature optional until it improves on the rule for new speakers. Show what changed across comparable sessions only when a speaker chooses to keep a history.

**Data rights matter.** The [AMI meetings](https://groups.inf.ed.ac.uk/ami/corpus/license.shtml) have CC BY 4.0 licensing and [timed transcripts](https://groups.inf.ed.ac.uk/ami/corpus/transcription.shtml). [Speak & Improve](https://researchdatasets.cambridge.org/datasets/speak-and-improve-corpus-2025) requires permission to release derived artifacts. Verify software, model and data terms separately. Keep personal practice recordings out of training and public test fixtures.
