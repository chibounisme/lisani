# Run Lisani on macOS

Use an Apple silicon Mac with current macOS and Safari updates. The [Mac bundle](../../src-tauri/tauri.macos.conf.json) uses the system WebKit and records through Core Audio. Check the [browser targets](../../DESIGN.md#tailwind-and-browser-support) when testing an older Mac.

## Build from source

Install the Xcode Command Line Tools with `xcode-select --install`. If you use Homebrew, `brew install cmake` supplies CMake. Check the tools in Terminal.

```sh
uname -m
xcrun --find clang
cmake --version
```

Expect `arm64` and a path to Clang. If the architecture is `x86_64`, open a native Terminal session. Follow the [shared build steps](../../CONTRIBUTING.md#start-the-app).

## Check the window

Select **Settings → General → Microphone**. In a conversation, press ⌘ Return to start, check that the bars respond and press Esc to discard. For denied access, open **System Settings → Privacy & Security → Microphone**. Check the app or terminal that requested permission. Retry or choose **Type a reply**.

Use ⌘ , for Settings. Check that **About Lisani** shows the same installed version from **Settings → General** and the application menu. Use **View → Toggle Sidebar** (⌃⌘S), resize to the smallest window and check that the title bar buttons stay clear of the app controls. Try [VoiceOver](https://support.apple.com/guide/voiceover/welcome/mac) through replay and deletion.

With **Theme → System**, switch the Mac between light and dark appearance. Check **Quick Breath** in the menu bar. It should open without asking for the microphone.

## Test a package

The [speech test](../../scripts/test-speech.sh) uses the local Samantha voice. Check `say -v '?'` if the fixture fails. The window test without a model runs with `npm run test:window`.

The [local release](../releases.md#prepare-a-candidate) is an ad hoc signed ZIP. Check `shasum -a 256 -c *.zip.sha256` in `releases/`. Extract the ZIP and open **Lisani.app** from a test account. The [bundle check](../../scripts/check-app.sh) verifies its signature, entitlements, permission descriptions and contents.
