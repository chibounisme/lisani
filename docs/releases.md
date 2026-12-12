# Releasing Lisani

Cut a release when someone has a reason to install it. A fixed data-loss bug warrants a patch. A spelling change in this guide can wait. Keep a release about one outcome when possible.

## Choose the version

Use [semantic versioning](https://semver.org/). Read the [commit subjects](../CONTRIBUTING.md#write-a-commit) since the last tag and inspect the changes they describe. Choose the largest required bump. A patch fixes behavior without changing how people practise or what they keep. A minor release adds a capability. Before 1.0, a change that breaks compatibility also needs a minor release and a migration plan. After 1.0, use a major release for incompatible changes.

Never reuse a published version. A release that needs to be withdrawn gets a higher replacement version. Keep the previous installer available and check that the replacement opens existing history.

## Prepare a candidate

1. Review the change since the last tag. Run `npm version patch --no-git-tag-version` or choose `minor` or `major`. Check the package versions, lockfiles and README badge in the diff.
2. Replace the [release notes](release-notes.md) with a short description for the person installing this version. Lead with the action they can take. Mention any changes to stored data, access, models, costs or compatibility. Include recovery instructions if the upgrade can affect existing data.
3. Run `npm run test:model` if this checkout has no speech test fixture. Commit the reviewed files. From a clean checkout, run `npm run release:local`. This runs the local checks and security scans, builds the Mac app and verifies an extracted copy of the ZIP.
4. Find the ZIP, checksum and notes in `releases/`. Check the checksum from that directory with `shasum -a 256 -c *.sha256`. Keep local packages off the public update feed.

## Decide whether to ship

Use a spare Mac account. Install the exact candidate and exercise these cases with a real microphone.

- Disconnect the network before first launch. Record, pause for fifteen seconds, finish and replay. Deny permission and complete a typed session. Disconnect a headset mid-answer.
- Reconnect for a model download. Cancel once and retry. Disconnect again. Check that transcription works after quitting and reopening the app.
- Save one summary and one recording. Install over the previous release. Replay the recording and delete it. Confirm the summary survives. Clear history and restart.
- Complete a practice using the keyboard and [VoiceOver](https://support.apple.com/guide/voiceover/welcome/mac). Check larger text, reduced motion, light and dark appearance at the minimum window size.

Hold the release if any gate fails, a microphone stays active after a turn, a recording goes missing or unexpected traffic leaves the Mac. Record the device, observed results and any remaining limitations in the release review.

## Public distribution

The local package uses an ad hoc signature. Public distribution also needs an approved project license, third-party notices, a Developer ID, [notarization and a stapled ticket](https://v2.tauri.app/distribute/sign/macos/), a public release location and a protected [updater signing key](https://v2.tauri.app/plugin/updater/). Keep the private key and its backup outside the checkout. Never expose signing credentials to a pull request.

For a public candidate, configure the Tauri build with `plugins.updater.pubkey` set to the public key contents and `bundle.createUpdaterArtifacts` set to `true`. The signing environment supplies `TAURI_SIGNING_PRIVATE_KEY` and its password. Verify the signed app with `codesign --verify --deep --strict`, `xcrun stapler validate` and `spctl --assess --type execute`.

Place `Lisani.app.tar.gz`, its `.sig` and `notes.md` together. Run `node scripts/release-manifest.mjs <directory> <version>`. Test the update from a previous signed build on a disposable installation. Verify history and the model stay intact. Confirm that a damaged archive and a mismatched version are refused.

Publish only after review. Attach the verified install ZIP, checksum, update archive, signature and `latest.json` to the same draft GitHub release tagged `v<version>`. Check every asset before marking it stable. Only stable, signed releases belong on the update channel. No script in this repository publishes a release.
