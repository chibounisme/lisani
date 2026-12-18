# Run Lisani on macOS

Use an Apple silicon Mac with current macOS and Safari updates. The [Mac bundle](../../src-tauri/tauri.macos.conf.json) uses the system WebKit and records through Core Audio. Check the [browser targets](../../DESIGN.md#tailwind-and-browser-support) when testing an older Mac.

## Build from source

Install the Xcode Command Line Tools with `xcode-select --install`. Check the tools in Terminal.

```sh
uname -m
xcrun --find clang
xcrun --find swiftc
```

Expect `arm64` and paths to Clang and Swift. If the architecture is `x86_64`, open a native Terminal session. Follow the [shared build steps](../../CONTRIBUTING.md#start-the-app).

## Check the window

Select **Settings → General → Microphone**. In a conversation, press ⌘ Return to start, check that the bars respond and press Esc to discard. For denied access, open **System Settings → Privacy & Security → Microphone**. Check the app or terminal that requested permission. Return to Lisani and choose **Start speaking** again.

On supported systems Lisani uses an installed English [SpeechTranscriber](https://developer.apple.com/documentation/speech/speechtranscriber). With the older [speech recognizer](https://developer.apple.com/documentation/speech/sfspeechrecognitionrequest/requiresondevicerecognition), allow access from **System Settings → Privacy & Security → Speech Recognition** if prompted. Check that denying access leaves voice conversations available.

Use ⌘ , for Settings. Open **About Lisani** from the footer below any Settings section and from the application menu. Check that both show the same installed version. Use **View → Toggle Sidebar** (⌃⌘S), resize to the smallest window and check that the title bar buttons stay clear of the app controls. Try [VoiceOver](https://support.apple.com/guide/voiceover/welcome/mac) through replay and deletion.

With **Theme → System**, switch the Mac between light and dark appearance. After [initial setup](../product.md#your-first-call), minimize Lisani and choose **Quick Breath** from its menu bar icon. The main window should return with the [guide](../product.md#quick-breath) filling it and the microphone off. Press Esc to return to the previous page.

## Test a package

The [speech test](../../scripts/test-speech.sh) uses the local Samantha voice. Check `say -v '?'` if the fixture fails. The silent window check runs with `npm run test:window`.

The [local release](../releases.md#prepare-a-candidate) is an ad hoc signed ZIP. Check `shasum -a 256 -c *.zip.sha256` in `releases/`. Extract the ZIP and open **Lisani.app** from a test account. The [bundle check](../../scripts/check-app.sh) verifies its signature, entitlements, permission descriptions and contents.
