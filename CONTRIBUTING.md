# Contributing to Lisani

## Start the app

From the repository root, follow **Build from source** for your computer.

| Host | Native tools and shell |
| --- | --- |
| [macOS on Apple silicon](docs/platforms/macos.md#build-from-source) | Xcode Command Line Tools and a native Terminal |
| [Windows 11 x64](docs/platforms/windows.md#build-from-source) | MSVC, WebView2 and the Git Bash settings in the guide |
| [Ubuntu 24.04 x64 or ARM64](docs/platforms/linux.md#build-from-source) | WebKitGTK, ALSA and the development packages in the guide |

Use the Node version in [.nvmrc](.nvmrc) and the npm version in [package.json](package.json). Install [Rustup](https://rustup.rs/). Cargo picks up the [Rust toolchain](rust-toolchain.toml) in this directory. Check `node --version`, `npm --version` and `rustc -vV` before installing dependencies.

```sh
npm ci --ignore-scripts
npm run tauri dev
```

The first build fetches native dependencies and opens the desktop window. On **Welcome to Lisani**, choose **Get started**. Enter a fictional name, choose **Prefer not to say** and select **Continue**. If there’s no saved key, leave **OpenAI API key** blank and check that you can’t advance. Press Esc to return to the profile. To test the full flow with a fictional key and simulated input, run `npm run test:window` after [setting up the checks](#set-up-the-checks).

Read [what goes to OpenAI](docs/voice-providers.md#choose-what-to-share) before starting [your first call](docs/product.md#your-first-call). Automated checks use local fixtures and fictional credentials. `npm run dev` alone opens a Vite server for browser previews without the native bridge.

## Find the code

| Task | Start here | Check the result |
| --- | --- | --- |
| Change a screen | [App navigation](src/shell/App.tsx) and the [design system](DESIGN.md) | [Layout and accessibility](DESIGN.md#verify-a-change) |
| Follow a spoken turn | [Recorder](src/ui/Recorder.tsx) → [audio capture](docs/engineering.md#follow-a-recording) → [provider boundary](docs/engineering.md#boundaries) | [Permission and cancellation tests](docs/testing.md#pick-a-test) |
| Change a measurement or assessment | [Speech evidence](docs/research.md) and [conversation rubric](docs/conversation-review.md) | [Paired examples](docs/conversation-review.md#calibrate-the-reviewer) |
| Change saved data | [History and usage](docs/engineering.md#local-files) | [Reopen and delete a practice](tests/history.spec.ts) and [clear usage](tests/usage.spec.ts) |

## Code layout

- Keep a feature’s components, state and unit tests in `src/<feature>`. Move a control to [src/ui](src/ui) when two features share it. Keep styles in [src/styles](src/styles).
- Use names like `AnswerReview.tsx`, `useAnswers.ts`, `feedback.ts` and `feedback.test.ts`. Put cross-screen journeys in `tests/*.spec.ts`. Use lowercase words separated by hyphens for scripts and CSS.
- Use Rust module names like [history/records.rs](src-tauri/src/history/records.rs). For new commands, follow the [native permission rules](docs/engineering.md#boundaries) and test allowed and refused input.
- Split at a change in responsibility. The [convention check](scripts/conventions.mjs) enforces names and a 250-line limit for source and test files.

## Set up the checks

Install [Gitleaks](https://github.com/gitleaks/gitleaks) on your PATH or run `bash scripts/ci-tools.sh` for a [checksum-verified copy](scripts/ci-tools.sh) in `.local/bin`. The second option also installs workflow tools on Linux x64. Before running the checks on a fresh checkout, fetch the locked crates for your host.

```sh
cargo fetch --locked --manifest-path src-tauri/Cargo.toml --target "$(rustc -vV | tr -d '\r' | sed -n 's/^host: //p')"
npx --no-install playwright install webkit chromium
npm run hooks
```

On Linux, include `--with-deps` when installing the browsers. For security scans, install [cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit) with `cargo install --locked --version 0.23.0 cargo-audit`.

The hook installer sets `core.hooksPath` for this checkout. [Pre-commit](.githooks/pre-commit) checks the staged snapshot for formatting, naming, size, documentation links, credentials and private files. It leaves unstaged edits alone. [Commit-msg](.githooks/commit-msg) checks the subject. If you already use hooks, call each Lisani hook with `"$@"` from the matching script in your hooks directory. Changes to the workflow also need the [workflow checks](docs/testing.md#change-the-workflow).

| Task | Command |
| --- | --- |
| Format TypeScript, CSS and Rust | `npm run format` |
| Check documentation, instructions, skills and the checker’s regression cases | `npm run check:docs` |
| Test a rule or prompt | `npm test` |
| Test native code | `npm run test:rust` |
| Exercise screens with simulated audio in WebKit and Chromium | `npm run e2e` |
| Check the code, docs, tests, hooks, partner responses and update signatures | `npm run check` |
| Exercise the native window with a silent clip | `npm run test:window` |
| Run the [desktop CI job](docs/testing.md#run-the-desktop-job) locally from a clean commit, including package inspection | `npm run ci` |
| Test speech recognition with a local synthetic voice in addition to the code, browsers and window | `npm run verify` |
| Check installed English speech recognition with a synthetic voice | `npm run test:speech` |
| Refresh security advisories and scan Git history for secrets | `npm run security` |

See the platform guide for the system voice used by the speech checks. Partner tests use fictional keys and local replies.

## Keep documentation in sync

For every change, compare the diff with the instructions a speaker, contributor or agent would follow. Search for the old label, command, path or rule. Update the affected text, links, examples and [screenshots](docs/testing.md#refresh-the-readme-screenshot) in the same change. If the instructions still work, explain why in the handoff. Leave unrelated guides alone.

| If the change affects | Where to keep the details |
| --- | --- |
| What someone can try, what it costs or what gets shared | [README](README.md) for the first decision, [practice guide](docs/product.md) for steps and [provider guide](docs/voice-providers.md) for data and charges |
| Screens, capture, storage or speech | [Design](DESIGN.md), [engineering](docs/engineering.md), [speech evidence](docs/research.md) and [assessment](docs/conversation-review.md) |
| Tools, commands, checks or distribution | [Shared setup](#start-the-app), the relevant platform guide, [testing](docs/testing.md) and [releases](docs/releases.md) |
| What an agent should do, check or avoid | [AGENTS.md](AGENTS.md) for shared rules and when to invoke a [skill](.agents/skills). Keep task steps in its `SKILL.md`. Check any nested instructions, tool-specific rules, hooks and [PR template](.github/pull_request_template.md) that also direct the work. |

Keep each procedure in one place and use relative links. Keep any tool-specific entry point short and point it to the shared instructions.

For a [skill](https://agentskills.io/specification), match the `name` to its directory. Use up to 64 lowercase letters and digits with single hyphens between words. Give a one-line `description` of when to use it in up to 1024 characters. Link the skill from [AGENTS.md](AGENTS.md#choose-the-guide). When changing a trigger, try a task that should invoke it and one that should stop.

Run `npm run check:docs` with the project’s Node and npm versions. This works before installing app dependencies. Review the [checks and their limits](docs/testing.md#check-documentation). Follow the actual steps through a success and a refusal or cancellation. A valid link can still give the wrong advice.

### Write for the next reader

Start with the task, use the exact label or filename and show the expected result. Use fictional examples. Distinguish live words, completed recordings, speaker corrections and listener reports. Cite studies beside the claim and separate measurements from judgments.

In the README, practice guide, provider guide and release notes, reserve bold for interface wording. Write a path like **Settings → General → Microphone**. Use code formatting for commands, filenames and legacy identifiers.

Describe the current checkout. Omit slogans, dates, planning notes, tool credits and session logs. Replace generic claims with the specific failure that now passes. Keep one set of [release notes](docs/release-notes.md) for the version being prepared.

## Write a commit

Run `npm run format` before staging. Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Keep a behavior change and its regression test together. A separate refactor should leave the tests passing before you start changing behavior. Keep authorship out of branch names, commit trailers and pull request copy.

```text
fix(audio): stop replay before recording
feat(practice): let the speaker change microphones during a turn
test(history): reopen saved recordings after a restart
```

Use a short scope when it helps locate the change. Use `!` for an incompatible change and explain migration in the body. Put the reason for a tradeoff in the body when the diff cannot explain it. Keep merge and local autosquash messages intact.

## Send a pull request

Start with the smallest action someone can repeat. For a bug, make it fail in a test. Keep the fix and that test together. Put unrelated cleanup and dependency upgrades in separate changes.

Follow the [file layout](#code-layout) and [check documentation](#keep-documentation-in-sync). If a practice suggestion changes, include an example where the suggestion should disappear. Check [the evidence](docs/research.md#how-to-test-a-change) before changing a speech threshold.

In the [pull request](.github/pull_request_template.md), describe what the reviewer should try and what you observed. Name the OS, processor architecture and input you tested. Say which steps used simulated audio. Include a small screenshot for a visual change. Use fictional material and omit keys, private transcripts and recordings.

Choose a [regression test](docs/testing.md). Run `npm run ci` from a clean commit. For speech changes, include `npm run verify`. Check both the successful path and a refusal, cancellation or recovery. For interface changes, check [text direction and regional formatting](docs/engineering.md#language-and-direction). A reviewer should be able to [follow the change](https://docs.github.com/en/pull-requests/concepts/helping-others-review-your-changes) from the control to the native boundary.

## When a change warrants a release

A user-visible fix, a new practice capability or a security fix can justify a release. Documentation, refactoring and test changes alone don’t require one. Follow the [version rules, checks and packaging steps](docs/releases.md). Put the reason a speaker would update in the [release notes](docs/release-notes.md).
