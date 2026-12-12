# Contributing to Lisani

We are designing the first version. You can review an exercise, challenge a research claim or improve a decision without installing a toolchain. There is no build or app test command yet.

## Next task · Try one exchange on paper

Use the [shipping decision](docs/product.md#a-worked-example). A listener reads the prompt and waits through a deliberate 15-second pause. The speaker signals when they are done. Compare the prepared question “What would change your mind?” with the answer-specific question in the example.

Check whether the listener can repeat the decision and reason, whether the follow-up fits the corrected date, and whether the speaker knows what to try next. Ask separately how it felt to finish the thought. Keep the notes anonymous. No recording is needed.

Finish with one observation, one proposed edit if needed and the next unanswered question. This is a rehearsal of the design. It cannot establish clinical benefit or model accuracy.

## Keep changes small

1. **Name the outcome.** Write one sentence from the speaker’s perspective. Add one way the experience could fail and what this change leaves alone.
2. **Check the evidence.** For a claim, link the original source beside it and state the limit. For a behavior change, show an example that fails today and a nearby case that should still work. Use fictional data.
3. **Change one thing.** Keep a pull request focused on one reviewable result, including its checks and documentation. Separate an unrelated refactor, dependency update or model swap. [How to make reviews easier](https://docs.github.com/en/pull-requests/concepts/helping-others-review-your-changes)
4. **Verify and hand over.** Use the [pull request template](.github/pull_request_template.md) to record the result and remaining risk. Use synthetic content in screenshots. Never post private audio, transcripts, keys or identifying logs.

For documentation, follow changed links and check that proposed work is still labeled. Review `git status --short`, `git diff --check` and `git diff --cached --check`. Untracked files need a separate read. Add verified setup and test commands here when the first runnable change lands.

## Proposed order once development starts

Each row is a milestone that can take several small changes. Start with the smallest complete behavior a person can try.

| Outcome | What demonstrates it |
| --- | --- |
| Record and replay one answer | One prompt, start, a long pause, manual finish, replay and discard work offline on Mac and Windows. A denied mic leaves a useful way back. No history or models yet. |
| Practise a complete scripted exchange | One spoken question and follow-up, a text option, a listening cue and an optional second take work by keyboard. |
| Inspect one delivery observation | A real gap can be replayed. Missing audio is identified as an interruption. Quiet speech is checked. |
| Answer a relevant local follow-up | Correct a misheard word and receive a question that respects the correction. Fall back to a prepared question with no upload. |
| Get useful detailed coaching | Compare automatic and corrected text. Test the [feedback criteria](docs/product.md#feedback-and-progress) before enabling each kind of advice. |
| Build practice over time | Expand the library one situation at a time. Verify local history controls, deletion and a fresh prompt that tests the same skill. |
| Offer optional external review | Show the exact data, cost and destination. Verify cancel, failure and a working offline session with no key. |

Run [desktop checks](docs/engineering.md#check-each-change-and-release) as the relevant behaviors appear. Before publication, choose the project license, check redistributable assets and notices, provide a private security reporting route and test signed installs on both platforms.

## Maintain the docs and skills

- Put intended behavior in the [product brief](docs/product.md), implementation decisions in [engineering](docs/engineering.md) and dated comparisons in [research](docs/research.md). Keep instructions close to the task, following [Diátaxis](https://diataxis.fr/). Link to a decision from other pages.
- For a [significant decision](https://adr.github.io/), record the date, choice, reason, cost and evidence that would make us revisit it. Keep it beside the affected guidance. Label open proposals. Preserve superseded reasoning when it still explains a constraint.
- Keep [AGENTS.md](AGENTS.md) as the short starting point. Add [local instructions](https://learn.chatgpt.com/docs/agent-configuration/agents-md) only when a directory needs different rules. Anyone can follow the same process without an assistant.
- Add a [repository skill](https://learn.chatgpt.com/docs/build-skills) for a repeated task that requires project judgment. Follow the [skill format](https://agentskills.io/specification), give it a precise trigger and try a realistic example and an unrelated request. Keep personal plugins and account settings outside the repository.

For a coaching review, read the [feedback checklist](.agents/skills/lisani-review-feedback/SKILL.md) or invoke `$lisani-review-feedback`. Try “Friday … actually, we can’t launch until Monday” with five seconds of missing audio. The question should respect Monday as the earliest date. Missing frames cannot support a claim about anxiety or a recommendation to speak faster. A change to window padding needs no speech review.
