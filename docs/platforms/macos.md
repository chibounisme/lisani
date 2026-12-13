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

In setup or **Settings → General → Test microphone**, press ⌘ Return, grant microphone access, say a sentence and press ⌘ Return again. Play it back. With English installed, compare the final words with the live draft. If you declined access, open **System Settings → Privacy & Security → Microphone**. Check the app or terminal that requested permission. Retry or choose **Continue without recording**.

Use ⌘ , for Settings. Collapse the sidebar, resize to the smallest window and check that the title bar buttons stay clear of the app controls. Try [VoiceOver](https://support.apple.com/guide/voiceover/welcome/mac) through replay and deletion.

With **Theme → System**, switch the Mac between light and dark appearance. Check **Quick Breath** in the menu bar. It should open without asking for the microphone.

## Try live dictation

Follow the [dictation setup](../product.md#write-as-you-speak-on-mac). In TextEdit, type “Before  after” and put the cursor between the spaces. Start dictation with the shortcut, then speak a sentence. While **Live** is showing, watch the draft change. Cancel and check both surrounding words. Repeat, move the caret to a second field and stop. No words should appear at the new caret.

For a local Codex prompt in Rex, check **System Settings → Privacy & Security → Automation → Lisani → Rex** after the first request. If the prompt interrupted the first attempt, close the preview, refocus the original pane and start again. Lisani requires a verifiable Rex installation and a signed Codex process ready for pasted text. A different pane, shell or remote session can leave you in preview. Choose **When I stop** if you want to cancel without leaving partial text in the terminal.

With a second display, move and resize the original window. The bar should stay near its lower edge without taking focus. If the shortcut and menu bar are active, closing an idle main window keeps them available. **Quit Lisani** removes the menu bar item.

## Test a package

The [speech test](../../scripts/test-speech.sh) uses the local Samantha voice. Check `say -v '?'` if the fixture fails. The window test without a model runs with `npm run test:window`.

The [local release](../releases.md#prepare-a-candidate) is an ad hoc signed ZIP. Check `shasum -a 256 -c *.zip.sha256` in `releases/`. Extract the ZIP and open **Lisani.app** from a test account. The [bundle check](../../scripts/check-app.sh) verifies its signature, entitlements, permission descriptions and contents.
