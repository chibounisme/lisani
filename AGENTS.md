# Working on Lisani

Start with the setup for [macOS](docs/platforms/macos.md), [Windows](docs/platforms/windows.md) or [Ubuntu](docs/platforms/linux.md). Use the local [desktop job](docs/testing.md#run-the-desktop-job). Keep hosted jobs disabled for private repositories. Release files stay local until the maintainer requests publication.

## Pick the change

Read the [practice guide](docs/product.md) for speaker controls and privacy defaults. For capture, storage or packaging, read [engineering](docs/engineering.md). Use [research](docs/research.md) to check the reasoning behind a claim. Check the original source before changing it.

Work on one observable outcome per change. Name a case where it should work and one where it should stop. For a bug, reproduce it first. Preserve unrelated work. When changing a speech marker, a transcript rule, advice or a follow-up, use the [feedback review](.agents/skills/lisani-review-feedback/SKILL.md).

## Work in parallel

Use **Local** in T3. Start and resume threads in the existing checkout. Never create or restore a branch or worktree automatically. Create one only when the user explicitly requests it for implementation.

1. Check `git worktree list` before editing. Use the current branch unless the user specifies another. Base a requested `work/<topic>` branch on the latest `origin/main`. For dependent work, agree on a base commit with its owner. Keep edits, tests and staging in the assigned checkout. Preserve other threads’ changes.
2. Tell active peers which branch, files and tests you own. Agree on who edits overlapping sections and in what order changes land. Continue independent work while waiting. Run [Playwright in parallel](docs/testing.md#run-playwright-in-parallel) with a separate output directory per task. Each run gets its own port automatically.
3. After the change lands, stop your processes and send the merged commit to dependents. Settle the thread once reviews, checks and handoffs are complete.

In T3, use `cd "$T3CODE_PROJECT_ROOT" && node scripts/finish-worktree.mjs` as the project’s **On settle** action. Outside T3, run `node scripts/finish-worktree.mjs <worktree-path>` from the primary checkout for your own finished worktree. [Cleanup](scripts/finish-worktree.mjs) removes a clean, unlocked worktree and its local `work/` or `t3/` branch once all commits have reached main. Verify with `git worktree list` and `git branch --list`. Report what remains and why. Never force removal or delete remote branches.

## Code layout

- Keep each feature’s components, state and unit tests together in `src/<feature>`. Move controls into `src/ui` when two features share them. Keep styles in `src/styles`.
- Name components `AnswerReview.tsx`, hooks `useAnswers.ts`, modules `feedback.ts` and tests `feedback.test.ts`. Use `tests/*.spec.ts` for cross-screen journeys. Use lowercase words separated by hyphens for scripts and CSS.
- In `src-tauri/src`, use Rust module names like `history/records.rs`. Keep file access, permissions, recording and network policy native. Register a command in `build.rs`, `main.rs` and the capability for the one window that needs it. Keep the [secondary windows](src-tauri/src/secondary.rs) isolated. Test both allowed and refused input.
- Split at a change in responsibility. The local check caps source and test files at 250 lines. Extract the smallest coherent unit and give it a name the caller understands. Keep related validation, errors and tests intact.
- Run `npm run format` before staging. Install the repository hooks with `npm run hooks`. They check the staged snapshot and [commit subject](CONTRIBUTING.md#write-a-commit) without rewriting files. Fix the cause of a failure before committing.

## Design and test the change

- For UI changes, follow [DESIGN.md](DESIGN.md).
- Put state where the decision happens. Derive a value from existing state when possible. For mutually exclusive phases, use a single [state or reducer](https://react.dev/learn/choosing-the-state-structure). Keep speech rules deterministic and separate from rendering and storage.
- Keep a resource and its cleanup together. Test a late result after a cancel, a different take, a reload or a window close. Exercise native permissions in the real window. A browser fixture bypasses the access rules. For speech, run both the silent and synthetic [window checks](docs/testing.md#know-what-ran). Keep provider tests local and use fictional credentials.
- Follow [language and direction](docs/engineering.md#language-and-direction). Preserve stable identifiers. Check the smallest window with larger text, mixed scripts, mirrored navigation and long labels. Keep dates and numbers in data independent of the display format.
- Keep platform differences at the host boundary. Read [desktop configuration](docs/engineering.md#desktop-configuration) before changing an installer, menu, shortcut, path or permission. Prefer shared controls and system window decorations. Preserve Control and Command behavior for each host.
- Use the [test guide](docs/testing.md) to choose the smallest regression case. Check the actual workflow too when it crosses a screen, device, process or permission boundary.

## Write for the next reader

- Start with the task. Use the exact button label, command or filename. Show the result the reader can check.
- Cut praise, project slogans, filler and claims that could describe any app. Replace "improved reliability" with the failure that now passes.
- Describe the behavior in the checkout. Omit dates, progress reports, planning recaps and predictions. Git records the changes. Keep one set of release notes and replace it for the next version.
- Keep a fact in one place and link to it. Distinguish live drafts, completed recordings, speaker corrections and listener reports. Cite a study beside the claim it supports. State which part of an example is measured and which part is a speaker’s judgment.
- Prefer a familiar name and a short function over a new layer. Keep one path for a behavior. Remove dead options, duplicate fallbacks and wrappers that only rename a call.
- Comment on a constraint the code cannot express. Explain safety at native calls. Preserve validation at trust boundaries. Fix the cause of a type error or failed check instead of adding a cast, blanket catch or suppression.
- Read the diff once for behavior and once for wording. Remove narrative comments, tool credits and session logs. Keep authorship out of branch names, commit trailers and pull request copy. Preserve required license notices.

## Keep the guides usable

Put the first practice in [the practice guide](docs/product.md), shared build commands in [Contributing](CONTRIBUTING.md), and platform tools and troubleshooting in the relevant platform guide. Follow one path from a fresh checkout. Keep an example of the expected result beside any command with a surprising outcome. When CI or the release process changes, update the [workflow checks](docs/testing.md#change-the-workflow) or [release guide](docs/releases.md) with it.

## Before handoff

Use the [contributor checks](CONTRIBUTING.md). Exercise the actual entry point and its cancel or failure path. Report OS, architecture and whether each result came from a real device, a virtual display, a cross-build or simulated input. Identify any checks you could not run. Use fictional prompts in tests and screenshots. Keep personal recordings, transcript text and credentials out of logs and commits.
