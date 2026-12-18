# Working on Lisani

## Before editing

- Run `git worktree list` and `git status --short --branch`. Use the existing checkout and current branch. Preserve unrelated work. Create or restore a branch or worktree only on explicit user request for implementation. Base a requested `work/<topic>` branch on the latest `origin/main`.
- Agree with active peers on the branch, files, tests, landing order and any base commit you share. Keep edits, tests and staging in the assigned checkout. Use [separate Playwright output directories](docs/testing.md#run-playwright-in-parallel). Each run gets a port automatically.
- Name one observable outcome and a case where it should stop. Reproduce a bug before fixing it. Check the [guide for that task](CONTRIBUTING.md#keep-documentation-in-sync) against the code before editing.
- Use fictional prompts, credentials and local provider fixtures. Keep personal recordings, transcript text and keys out of screenshots, logs and commits. Keep hosted jobs disabled for private repositories. Keep release files local until the maintainer requests publication.

## Choose the guide

| When changing | Read and check |
| --- | --- |
| Setup or a build | [Start the app](CONTRIBUTING.md#start-the-app) and follow the guide for your host. |
| A screen or shortcut | [Design](DESIGN.md), [language and direction](docs/engineering.md#language-and-direction) and the [practice guide](docs/product.md). Check the smallest window, larger text, mixed scripts, mirrored navigation and long labels. Preserve stable IDs and store dates and numbers independently of display format. |
| Capture, files or provider requests | [Recording](docs/engineering.md#follow-a-recording), [native boundaries](docs/engineering.md#boundaries) and [what leaves the device](docs/voice-providers.md#choose-what-to-share). Keep file access, permissions, recording and network policy native. |
| A marker, transcript rule, coaching suggestion, follow-up or assessment | Use the [feedback review skill](.agents/skills/lisani-review-feedback/SKILL.md). Verify the [evidence](docs/research.md) at the original source before changing a claim. |
| An installer, menu, shortcut, path or permission | Read [desktop configuration](docs/engineering.md#desktop-configuration). Keep host differences at the boundary. Prefer shared controls and system decorations. Preserve each host’s Control and Command behavior. |
| CI or packaging | Check the [workflow](docs/testing.md#change-the-workflow) or [release guide](docs/releases.md) against the scripts. |

## Code layout

Follow the [file layout and naming rules](CONTRIBUTING.md#code-layout). Split at a change in responsibility. The [local check](scripts/conventions.mjs) caps source and test files at 250 lines.

- Put state where the decision happens. Derive values where possible. Use a single [state or reducer](https://react.dev/learn/choosing-the-state-structure) for mutually exclusive phases. Keep speech rules deterministic and separate from rendering and storage.
- Keep a resource and its cleanup together. Test late results after cancellation, another take, reload or window close. For a native command, update [build.rs](src-tauri/build.rs), [main.rs](src-tauri/src/main.rs) and the [main window’s capability](src-tauri/capabilities/main.json). Test access and refusal in the native window and [verify denial](tests/native-access.mjs) in the [smoke test’s untrusted webview](src-tauri/src/smoke.rs). Browser fixtures bypass permissions.
- Prefer one short path per behavior. Remove dead options and redundant wrappers. Explain constraints and safety at native calls. Preserve validation at trust boundaries. Fix the cause of an error instead of adding a cast, blanket catch or suppression.

## Before handoff

1. Follow [Keep documentation in sync](CONTRIBUTING.md#keep-documentation-in-sync) on every change. Check the README, affected guides, agent instructions, skills and any other harness files against the diff. Update affected guidance in the same change. Run `npm run check:docs`. Report what you checked, including why unchanged guidance still applies.
2. Run the [smallest regression case](docs/testing.md#pick-a-test) and exercise the actual entry point and its cancel or failure path. For documentation, follow the changed instructions and inspect the rendered result. For speech changes run `npm run verify`, including the silent and synthetic [window checks](docs/testing.md#know-what-ran). Use [local desktop CI](docs/testing.md#run-the-desktop-job) from a clean commit. Leave shared work intact if the checkout is dirty.
3. Read the diff once for behavior and once for wording. Follow the [contributor checks](CONTRIBUTING.md#set-up-the-checks) and install hooks with `npm run hooks`. Before staging, coordinate with peers because `npm run format` rewrites files across the checkout. Run it and review the diff again. Follow [commit conventions](CONTRIBUTING.md#write-a-commit) and preserve license notices.
4. Report the OS, architecture and observed results. Distinguish physical devices, virtual displays, cross-builds and simulated input. Identify skipped or blocked checks.

## Finish parallel work

Use **Local** in T3. Stop your processes after landing, send the merged commit to dependents and settle after reviews, checks and handoffs. Set **On settle** to `cd "$T3CODE_PROJECT_ROOT" && node scripts/finish-worktree.mjs`.

Outside T3, only for your own finished linked worktree, run `node scripts/finish-worktree.mjs <worktree-path>` from the primary checkout. [Cleanup](scripts/finish-worktree.mjs) removes a clean, unlocked worktree and its local `work/` or `t3/` branch once all commits reach main. Verify with `git worktree list` and `git branch --list`. Report what remains and why. Never force removal or delete remote branches.
