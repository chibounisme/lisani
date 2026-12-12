---
name: lisani-review-feedback
description: Review a proposed Lisani speech marker, coaching suggestion, transcript correction or adaptive follow-up for evidence and possible misinterpretation. Use for changes to what Lisani says about an answer, including model or rule changes that affect feedback.
---

# Review speech feedback

Use the [practice guide](../../../docs/product.md#feedback-and-progress) for intended behavior. For a detector or model change, use the [evaluation plan](../../../docs/research.md#how-to-test-a-change).

1. Identify the exact claim and its source. Separate a measured signal, a transcript, an interpretation and a speaker’s own report. Require a playable range for a sound claim or exact words for a language claim. A transcript alone cannot prove emphasis, timing or effort.
2. Find the strongest ordinary explanation that would make the claim wrong. Try a deliberate pause, corrected date, negation, rhetorical repetition, dialect, quiet speech or lost frames as appropriate. Check that the follow-up preserves the speaker’s final meaning and leaves the answer to them.
3. Specify the smallest pair of examples that should produce different outcomes. Include the case where Lisani should stay silent, ask a neutral question or fall back to a prepared prompt. If the speaker edits the text, identify which results expire and which audio evidence stays valid.
4. For changed analysis, compare the same permitted examples before and after. Identify rule or model revisions, false positives, misses and abstentions. Try an installation completing during the next answer. Check that a correction invalidates a simulated reply and that a new take clears the previous listener’s words. Run the same quoted-text cases in the renderer and the native response parser. Report unrun checks explicitly. Use synthetic examples in the repository. Keep personal material local and out of reports.

Return the strongest finding first with its evidence, the harmful or misleading behavior, a proposed correction and a regression case. If no issue is found, name what was checked and the biggest remaining uncertainty. A review alone authorizes no model download, external send or edit.
