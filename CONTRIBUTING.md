# Contributing to Lisani

## Start the app

Install the native tools for [macOS](docs/platforms/macos.md), [Windows](docs/platforms/windows.md) or [Ubuntu](docs/platforms/linux.md). Use the [project’s Node version](.nvmrc) and [Rustup](https://rustup.rs/). Cargo picks up the [Rust toolchain](rust-toolchain.toml) in this directory. On Windows, use Git Bash with the settings in the Windows guide.

```sh
npm ci --ignore-scripts
npm run tauri dev
```

The first build fetches native dependencies. Choose **Finish setup → Start practice → Continue without recording** for a typed answer. No model or key is required. For a voice check, use [the setup steps](docs/product.md). Running `npm run dev` alone starts the browser preview without the native bridge.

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
| Test a rule or prompt | `npm test` |
| Test native code | `npm run test:rust` |
| Exercise screens with simulated audio in WebKit and Chromium | `npm run e2e` |
| Check the code, docs, tests, hook, provider and update signatures | `npm run check` |
| Exercise the native window with a silent clip and no model | `npm run test:window` |
| Run the [desktop CI job](docs/testing.md#run-the-desktop-job) locally, including package inspection | `npm run ci` |
| Fetch a separate model for development tests | `npm run test:model` |
| Test speech recognition with a local synthetic voice in addition to the code, browsers and window | `npm run verify` |
| Measure latency with a synthetic 30-second recording | `npm run test:speech -- --timing --release` |
| Refresh security advisories and scan Git history for secrets | `npm run security` |

Run `npm run test:model` once before `npm run verify`. The fixture lives under `.local/models`. Deleting it leaves the model in Settings alone. See the platform guide for the voice the test uses. The provider test uses a local stand-in and costs nothing.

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

In the [pull request](.github/pull_request_template.md), describe what the reviewer should try and what you observed. Name the OS, processor architecture and input you tested. Say which steps used simulated audio. Include a small screenshot for a visual change. Use fictional material and omit keys, private transcripts and recordings.

Choose a [regression test](docs/testing.md). Run `npm run ci` from a clean commit. For speech changes, include `npm run verify`. Check both the successful path and a refusal, cancellation or recovery. For interface changes, check [text direction and regional formatting](docs/engineering.md#language-and-direction). A reviewer should be able to [follow the change](https://docs.github.com/en/pull-requests/concepts/helping-others-review-your-changes) from the control to the native boundary.

## When a change warrants a release

A user-visible fix, a new practice capability or a security fix can justify a release. Documentation, refactoring and test changes alone don’t require one. Follow the [version rules, checks and packaging steps](docs/releases.md). Put the reason a speaker would update in the [release notes](docs/release-notes.md).

## Optional transcription

Most speakers can [enter a key from Settings](docs/openai.md). To test transcription through a separate process, leave the in-app key unset and run `npm run provider` from a trusted checkout. The helper prompts for your own OpenAI API key with typing hidden, or reads `OPENAI_API_KEY` from its environment. Use a restricted project key. Avoid putting a key in a command, file, issue or screenshot.

Turn on **Settings → Coaching → Use OpenAI**. After a recording choose **Compare with OpenAI → Other options → Use local helper**. Check the audio and estimated charge. **Send this recording** sends just that take through the helper. Keep the original wording or use the second transcript. A failed request may still incur a charge. Check your account before retrying.

Press Control-C to stop the helper. The app can still record and replay offline. [API key safety](https://help.openai.com/en/articles/5112595-best-practices-for-api-key-safety) · [Data controls](https://developers.openai.com/api/docs/guides/your-data).
