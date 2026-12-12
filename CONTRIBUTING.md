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

The hook uses this checkout’s Git configuration. It checks staged files for formatting, naming, size, documentation links, credentials and private files. Unstaged edits stay untouched. If you use another hooks directory, call [the hook](.githooks/pre-commit) from your existing pre-commit script.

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

## Send a pull request

Start with the smallest action someone can repeat. For a bug, make it fail in a test. Keep the fix and that test together. Put unrelated cleanup and dependency upgrades in separate changes.

Follow the [file layout](AGENTS.md#code-layout). If a practice suggestion changes, include an example where the suggestion should disappear. Check [the evidence](docs/research.md#how-to-test-a-change) before changing a speech threshold.

In the [pull request](.github/pull_request_template.md), describe what the reviewer should try and what you observed. Name the Mac and input you tested. Say which steps used simulated audio. Include a small screenshot for a visual change. Use fictional material and omit keys, private transcripts and recordings.

Run `npm run verify` locally. Check both the successful path and a refusal, cancellation or recovery. A reviewer should be able to [follow the change](https://docs.github.com/en/pull-requests/concepts/helping-others-review-your-changes) from the control to the native boundary. Keep hosted jobs off.

## When a change warrants a release

A user-visible fix, a new practice capability or a security fix can justify a release. Documentation, refactoring and test changes alone don’t require one. Follow the [version rules, checks and packaging steps](docs/releases.md). Put the reason a speaker would update in the [release notes](docs/release-notes.md).

## Optional transcription

Run `npm run provider` from a trusted checkout. The helper prompts for your own OpenAI API key with typing hidden, or reads `OPENAI_API_KEY` from its environment. Use a restricted project key. Avoid putting a key in a command, file, issue or screenshot.

In **Settings**, turn on **Offer OpenAI transcription**. After a recording, **Compare with OpenAI** shows the audio and estimated charge. **Send this recording** sends just that take through the helper. Keep the original wording or use the second transcript. A failed request may still incur a charge. Check your account before retrying.

Press Control-C to stop the helper. The app can still record and replay offline. [API key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) · [Data controls](https://developers.openai.com/api/docs/guides/your-data).
