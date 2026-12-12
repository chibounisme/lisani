# Run Lisani on macOS

Use an Apple silicon Mac with macOS 13 or later. The [Mac bundle](../../src-tauri/tauri.macos.conf.json) uses the system WebKit and records through Core Audio.

## Build from source

Install the Xcode Command Line Tools with `xcode-select --install`. If you use Homebrew, `brew install cmake` supplies CMake. Check the tools in Terminal.

```sh
uname -m
xcrun --find clang
cmake --version
```

Expect `arm64` and a path to Clang. If the architecture is `x86_64`, open a native Terminal session. Follow the [shared build steps](../../CONTRIBUTING.md#start-the-app).

## Check the window

In setup or **Settings → Test microphone**, press ⌘ Return, grant microphone access, say a sentence and press ⌘ Return again. Play it back. With English installed, compare the final words with the live draft. If you declined access, open **System Settings → Privacy & Security → Microphone**. Check the app or terminal that requested permission. Retry or choose **Continue without recording**.

Use ⌘ , for Settings. Collapse the sidebar, resize to the smallest window and check that the title bar buttons stay clear of the app controls. Try [VoiceOver](https://support.apple.com/guide/voiceover/welcome/mac) through replay and deletion.

With **Theme → System**, switch the Mac between light and dark appearance. Check **Quick Breath** in the menu bar. It should open without asking for the microphone.

To try [dictation](../product.md#dictate-outside-a-practice), enable a shortcut and start in an empty TextEdit document. An explicit opt-in and **System Settings → Privacy & Security → Accessibility** are needed for insertion. Try moving the cursor before stopping. Expect a preview. Check that the shortcut releases the microphone and that **Quit Lisani** removes the menu bar item. Closing an idle main window leaves Lisani running if the shortcut and menu bar item are active.

## Test a package

The [speech test](../../scripts/test-speech.sh) uses the local Samantha voice. Check `say -v '?'` if the fixture fails. The window test without a model runs with `npm run test:window`.

The [local release](../releases.md#prepare-a-candidate) is an ad hoc signed ZIP. Check `shasum -a 256 -c *.zip.sha256` in `releases/`. Extract the ZIP and open **Lisani.app** from a test account. The [bundle check](../../scripts/check-app.sh) verifies its signature, microphone entitlement, purpose string and contents.
