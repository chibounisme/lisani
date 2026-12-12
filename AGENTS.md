# Working on Lisani

Lisani is an offline speaking practice app. Develop, test and package locally on macOS. Keep Windows CI deferred. Do not spend on hosted builds or model calls.

## Choose the context for the task

- Scope, exercises, UI or privacy defaults → [product brief](docs/product.md).
- Desktop architecture, audio capture, storage, packaging or performance → [engineering](docs/engineering.md).
- Scientific claims, model comparisons, licenses or provider behavior → [research](docs/research.md). Recheck volatile claims against primary sources before relying on them.
- Changes to speech markers, coaching language, transcript interpretation or adaptive questions → use [lisani-review-feedback](.agents/skills/lisani-review-feedback/SKILL.md).
- Choosing the next task or handing work over → [contributing](CONTRIBUTING.md).

## Work one change at a time

1. Identify the requested outcome, one failure case and the boundary of this change. A roadmap entry alone does not authorize the next task.
2. Keep real recordings, transcripts, credentials and identifying details out of fixtures, logs, screenshots and commits. Use fictional examples.
3. Update the document that owns a changed decision. Keep proposed methods and measured results separate.
4. Check the changed behavior or document. For prose, check links, claims and consistency, then run `git diff --check` and `git diff --cached --check`. Inspect new files too.
5. Report the result, what you checked on macOS and what remains uncertain. Review the diff against the product brief before pushing.
