# Contributing to Lisani

## Run it on a Mac

Use an Apple silicon Mac with Xcode Command Line Tools, [Rustup](https://rustup.rs/), CMake and the Node version in [.nvmrc](.nvmrc). Rustup reads [rust-toolchain.toml](rust-toolchain.toml) when you run Cargo in this checkout.

```sh
nvm install
npm ci --ignore-scripts
cargo fetch --target aarch64-apple-darwin --locked --manifest-path src-tauri/Cargo.toml
npm run tauri dev
```

Choose **Start practice**. If you want automatic transcripts, choose **Settings → Download English** before practising. The app builds without model files.

## Set up the checks

Install [Gitleaks](https://github.com/gitleaks/gitleaks) and [cargo-audit](https://github.com/rustsec/rustsec/tree/main/cargo-audit). With Homebrew and Cargo, run the following from the repository root.

```sh
brew install cmake gitleaks
cargo install --locked cargo-audit
npx playwright install webkit chromium
npm run hooks
```

The installer sets `core.hooksPath` for this checkout. [Pre-commit](.githooks/pre-commit) checks the staged snapshot for formatting, naming, size, documentation links, credentials and private files. It leaves unstaged edits alone. [Commit-msg](.githooks/commit-msg) checks the subject. If you already use hooks, call each Lisani hook with `"$@"` from the matching script in your hooks directory.

| Task | Command |
| --- | --- |
| Format TypeScript, CSS and Rust | `npm run format` |
| Test a rule or prompt | `npm test` |
| Test native code | `npm run test:rust` |
| Exercise screens with simulated audio in WebKit and Chromium | `npm run e2e` |
| Check the code, docs, tests, hook, provider and update signatures | `npm run check` |
| Fetch a separate model for development tests | `npm run test:model` |
| Run all local checks, including a synthetic Mac voice and a real desktop window | `npm run verify` |
| Refresh security advisories and scan Git history for secrets | `npm run security` |

Run `npm run test:model` once before `npm run verify`. The fixture lives under `.local/models`. Deleting it leaves the model in Settings alone. Tests use the Samantha system voice. The provider test uses a local stand-in and costs nothing.

## Write a commit

Use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/). Keep a behavior change and its regression test together. A separate refactor should leave the tests passing before you start changing behavior.

```text
fix(audio): stop replay before recording
feat(practice): let the speaker change the follow-up
test(history): reopen saved recordings after a restart
```

Use a short scope when it helps locate the change. Use `!` for an incompatible change and explain migration in the body. Put the reason for a tradeoff in the body when the diff cannot explain it. Keep merge and local autosquash messages intact.

## Send a pull request

Start with the smallest action someone can repeat. For a bug, make it fail in a test. Keep the fix and that test together. Put unrelated cleanup and dependency upgrades in separate changes.

Follow the [file layout](AGENTS.md#code-layout). If a practice suggestion changes, include an example where the suggestion should disappear. Check [the evidence](docs/research.md#how-to-test-a-change) before changing a speech threshold.

In the [pull request](.github/pull_request_template.md), describe what the reviewer should try and what you observed. Name the Mac and input you tested. Say which steps used simulated audio. Include a small screenshot for a visual change. Use fictional material and omit keys, private transcripts and recordings.

Choose a [regression test](docs/testing.md) and run `npm run verify` locally. Check both the successful path and a refusal, cancellation or recovery. For interface changes, check [text direction and regional formatting](docs/engineering.md#language-and-direction). A reviewer should be able to [follow the change](https://docs.github.com/en/pull-requests/concepts/helping-others-review-your-changes) from the control to the native boundary. Keep hosted jobs off.

## When a change warrants a release

A user-visible fix, a new practice capability or a security fix can justify a release. Documentation, refactoring and test changes alone don’t require one. Follow the [version rules, checks and packaging steps](docs/releases.md). Put the reason a speaker would update in the [release notes](docs/release-notes.md).

## Optional transcription

Run `npm run provider` from a trusted checkout. The helper prompts for your own OpenAI API key with typing hidden, or reads `OPENAI_API_KEY` from its environment. Use a restricted project key. Avoid putting a key in a command, file, issue or screenshot.

In **Settings**, turn on **Offer OpenAI transcription**. After a recording, **Compare with OpenAI** shows the audio and estimated charge. **Send this recording** sends just that take through the helper. Keep the original wording or use the second transcript. A failed request may still incur a charge. Check your account before retrying.

Press Control-C to stop the helper. The app can still record and replay offline. [API key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) · [Data controls](https://developers.openai.com/api/docs/guides/your-data).
