# Releasing Lisani

Cut a release when someone has a reason to install it. A fixed data-loss bug warrants a patch. A spelling change in this guide can wait. Keep a release about one outcome when possible.

## Choose the version

Use [semantic versioning](https://semver.org/). Read the [commit subjects](../CONTRIBUTING.md#write-a-commit) since the last tag and inspect the changes they describe. Choose the largest required bump. A patch fixes behavior without changing how people practise or what they keep. A minor release adds a capability. Before 1.0, a change that breaks compatibility also needs a minor release and a migration plan. After 1.0, use a major release for incompatible changes.

Never reuse a published version. A release that needs to be withdrawn gets a higher replacement version. Keep the previous installer available and check that the replacement opens existing history.

## Prepare a candidate

1. Review the change since the last tag. Run `npm version patch --no-git-tag-version` or choose `minor` or `major`. Check the package versions, lockfiles and README badge in the diff.
2. Replace the [release notes](release-notes.md) with a short description for the person installing this version. Lead with the action they can take. Mention any changes to stored data, access, models, costs or compatibility. Include recovery instructions if the upgrade can affect existing data.
3. Commit the reviewed files. From a clean checkout, run `npm run release:local`. This runs the code, speech, native and security checks and verifies the extracted package. The first bundle can download Tauri packaging tools.
4. Check the installer, checksum, `revision.txt` and `notes.md` in `releases/`. Follow the package instructions for [macOS](platforms/macos.md#test-a-package), [Windows](platforms/windows.md#test-a-package) or [Ubuntu](platforms/linux.md#test-a-package). Keep local packages off the public update feed.

## Decide whether to ship

Use a spare account on each OS and architecture you intend to ship. Install the exact candidate and exercise these cases with a real microphone.

- Disconnect before first launch with no saved key. Choose **Get started**. Check that **Name** is the only field and that a blank name blocks **Continue**. Enter a fictional name and choose **Continue**. Check that a blank or malformed key blocks progress. Esc should return to the profile and stop there. Try Settings and **Quick Breath** from the tray. Confirm that setup stays open and a restart returns to the welcome screen.
- Reconnect and [complete setup](product.md#first-launch) with a test account. Switch between **English** and **العربية** at each step. Check that the key is masked and **Continue** goes straight to the microphone. On Mac, deny microphone access and grant it in System Settings. Verify that setup never opens the input. On Windows and Linux, verify that **Check microphone** releases the input without saving or sending audio. Check the logo and question at large text sizes. Write a fictional answer and choose **Finish setup**. Confirm that Today shows the draft without an AI request.
- Restart offline. Verify Quick breath opens from Today, saved practices open in Progress and Settings has no option to reopen setup. Reconnect and check that Today offers a blank draft.
- Upgrade a test account with a valid two-field [profile](engineering.md#local-files) from an earlier version. Check that Lisani opens Today without repeating setup.
- Use a fictional situation mentioning a group. Choose **Review scene**. Verify that “my team” as the partner blocks **Start conversation**. Enter “my manager”, return to Today and check that the draft survives. With an approved provider budget, start a conversation and check that only the named partner replies. Save one summary alone and one with the scene, feedback and recording. Restart, check totals and replay, then delete the second entry and check the totals again.
- With fictional inputs and authorized test access, try **Natural conversation** with transcript display on and off. Check that a former text selection requires consent before sharing audio. Let the partner open, then speak without pressing a button. Check that muting, leaving the window and opening the hang-up prompt stop capture. On Mac, [test camera access](platforms/macos.md#check-the-window) and verify the next conversation starts with the camera off. Stop during feedback and confirm no automatic retry. Reopen a saved practice offline and check replay and deletion.
- With a test account and approved provider budget, disconnect the selected input. Verify that scene review stops before the first paid request. Reconnect, select **Take your time** and start a conversation. Revoke microphone access before choosing **Start speaking**. Check that no answer is sent. Allow access, then switch inputs while speaking. Press Esc to discard. Disconnect a headset mid-answer and check that no partial manual recording is sent.
- After setup, type a fictional draft on Today and minimize Lisani. Choose **Quick Breath** from the tray. The main window should return with the guide open and the microphone off. Start the countdown and check that the ring opens into the wave before the first inhale. Choose **Stop** and confirm the draft is intact. During a manual recording, try the tray shortcut again. It should bring the recording into view without interrupting it.
- Test consent and key replacement with fictional data and the [local provider checks](testing.md#pick-a-test). Startup and reload must never start a conversation. Confirm **Hang up** during a reply and check that Lisani sends no follow-up. Repeat for **Stop test** and **Stop waiting**. A failed request must never retry itself. Count the requests when [ending a call](voice-providers.md#change-or-stop-a-conversation) with and without a completed exchange.
- Save one summary and one recording in a version that allowed skipping setup. Install the candidate over it. Choose **Continue** to reuse the saved key without retyping it. Finish setup and verify that a restart opens Today. Replay the recording and delete it. Confirm the summary survives. Clear history and restart.
- [Switch to Arabic](product.md#change-the-app-language), then open Quick breath from the tray. Check the timer and press Esc. Check the desktop menus and the native key replacement prompt in Settings. Restart, check the right-hand sidebar and switch back to English.
- Complete a practice using the keyboard and the system screen reader. Check larger text and reduced motion at the minimum window size. Check **System**, then override the theme in Settings with **Light** and **Dark**.

Hold the release if any gate fails, capture continues after muting or leaving the call, a recording goes missing or unexpected traffic leaves the device. Record the device, observed results and any remaining limitations in the release review.

## Public distribution

Choose a project license and review third-party notices before distributing the app. Local packages use an ad hoc signature on macOS and have no publisher signature on Windows or Linux. Keep credentials out of pull requests and the checkout.

| Candidate | Check before publishing |
| --- | --- |
| macOS ZIP | Use a Developer ID, [notarize and staple](https://v2.tauri.app/distribute/sign/macos/). Verify with `codesign --verify --deep --strict`, `xcrun stapler validate` and `spctl --assess --type execute`. |
| Windows setup | Build with MSVC. Use [Windows code signing](https://v2.tauri.app/distribute/sign/windows/) and check Authenticode on the installer and installed app. Test WebView2 on a separate machine. |
| Ubuntu package | Build on the supported Ubuntu baseline. Inspect the [package dependencies](https://v2.tauri.app/distribute/debian/), authenticate the distribution and test install, upgrade and removal. |

## Sign an update

A local build has an empty public key and never asks GitHub for updates. Use a public release location and a protected [updater signing key](https://v2.tauri.app/plugin/updater/) before enabling checks. Keep an offline backup of the private key. Losing it can strand installed copies.

1. Set `plugins.updater.pubkey` to the public key in the release configuration and `bundle.createUpdaterArtifacts` to `true`. Provide `TAURI_SIGNING_PRIVATE_KEY` and its password only in the signing environment.
2. Use a fresh directory for each release. Include `notes.md` and each approved [platform asset](../src-tauri/resources/update-assets.json) with its matching `.sig`. Preserve the signed bytes. Leave out targets that have not passed the release checks.
3. Run `node scripts/release-manifest.mjs <directory> <version>`. Review `latest.json` against the intended packages. Manifest generation checks file presence. It cannot authenticate a signature.
4. Test the update from a previous signed build on a disposable installation. Verify that saved recordings and transcripts stay intact. Try a damaged archive and a mismatched version. Both must fail before installation.
5. After approval, attach verified installers, checksums, update assets, signatures and the manifest to the same draft tagged `v<version>`. Confirm each download works for the intended audience before marking it stable. No repository script publishes a release.
