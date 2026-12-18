---
name: lisani-review-feedback
description: Review changes to Lisani speech markers, transcript corrections, coaching, follow-ups or whole-conversation assessments. Use for changes to rules, prompts or models that affect what Lisani tells a speaker.
---

# Review speech feedback

Use the [speaker’s controls](../../../docs/product.md#feedback-and-progress) to reproduce the claim. A review alone authorizes no edit, model download or external request. Use fictional examples in the repository. Keep personal material out of reports.

1. Identify the exact claim and its source. Separate measurements, transcript text, interpretation and the speaker’s own report. Require a playable range for a sound claim or exact words for a language claim. A transcript alone cannot prove emphasis, timing or effort.
2. Find an ordinary explanation that could make the claim wrong. Try a deliberate pause, a corrected date, negation, rhetorical repetition, dialect, quiet speech or lost frames. Check that the follow-up preserves the speaker’s final meaning and leaves the answer to them.
3. Give two examples that differ in one detail. Include when to withhold a suggestion, ask a neutral question or use **Insufficient evidence**. Compare the same permitted examples before and after the change.

## Choose the regression case

- **Speech or transcript rules.** Follow the [evaluation plan](../../../docs/research.md#how-to-test-a-change). Identify the rule or model revision, false positives, misses and abstentions. Deliver a [late transcript](../../../tests/recover.spec.ts) after a correction and a [late caption](../../../tests/live.spec.ts) during a new take. Neither may replace the speaker’s current words.
- **Live follow-up.** Compare “Tuesday works” with “Tuesday works. Actually, I can’t do Tuesday. Can we do Thursday?” The [partner](../../../src-tauri/src/conversation/setup.rs) should follow the correction and ask at most one question. The [local text test](../../../src-tauri/src/conversation/text/tests.rs) checks which words are sent. It cannot establish how a live model will answer.
- **Final assessment.** Check the [whole conversation](../../../docs/conversation-review.md#use-the-same-questions-in-every-scene), including the first answer. Compare the [paired cases](../../../docs/conversation-review.md#calibrate-the-reviewer). Compare a topic like “a deadline” with the explicit goal “ask for one more day”. A topic alone calls for **Insufficient evidence**. Asking can succeed even if the listener refuses. [Lost dialogue coverage](../../../docs/conversation-review.md#preserve-the-complete-exchange) must stop the assessment and preserve local measurements. Check that the [native parser](../../../src-tauri/src/conversation/feedback/tests.rs) rejects quoted advice and questions. Simulate a failed or stopped request and verify that [Review](../../../tests/feedback.spec.ts) still offers replay without retrying.
- **Corrections.** Check that a [speaker edit](../../../tests/conversationBenchmark.spec.ts) clears the whole assessment and the edited answer’s [phrase markers](../../../src/practice/Transcript.tsx). Check that [replay and duration](../../../tests/review.spec.ts) remain available. The correction stays local.

Lead with the strongest finding, its evidence, how it could mislead the speaker, a proposed correction and a regression case. If no issue is found, state what you checked and the largest remaining uncertainty. Report skipped checks. For implementation, [update the affected guidance](../../../CONTRIBUTING.md#keep-documentation-in-sync) with the change.
