# Run Lisani on Windows

Use Windows 11 x64 with an AVX2 processor. Lisani uses WebView2 for the window and WASAPI for recording. The [NSIS installer](../../src-tauri/tauri.windows.conf.json) installs for the current user.

## Build from source

Install [Git for Windows](https://gitforwindows.org/), [Microsoft C++ Build Tools and WebView2](https://v2.tauri.app/start/prerequisites/), CMake and [LLVM](https://rust-lang.github.io/rust-bindgen/requirements.html). In Build Tools, select **Desktop development with C++** and a Windows SDK. Include 7-Zip on your PATH for installer checks.

Use Git Bash from the repository root. These settings apply to the current shell. Adjust the LLVM folder if you installed it elsewhere.

```sh
export npm_config_script_shell="$(cygpath -w "$(command -v bash)")"
export LIBCLANG_PATH='C:\Program Files\LLVM\bin'
test -f "/c/Program Files/LLVM/bin/libclang.dll"
cmake --version
7z i
```

Follow the [shared build steps](../../CONTRIBUTING.md#start-the-app). Check that `rustc -vV` reports `x86_64-pc-windows-msvc`. Keep the checkout path short if a native build reports a path length error.

## Check the window

In setup or **Settings → General**, choose **Test microphone**, then **Stop test**. Listen to the sample. Try Ctrl Enter with the test button focused. If the input stays silent, check **Settings → Privacy & security → Microphone**. Windows has a [separate control for desktop apps](https://support.microsoft.com/en-us/windows/privacy/turn-on-app-permissions-for-your-microphone-in-windows).

Try the keyboard journey with [Narrator](https://support.microsoft.com/en-us/accessibility/copilot/introduction-to-microsoft-narrator). Check the title bar, the File and View menus, and 150% display scaling. The [speech fixture](../../scripts/speech-fixture.ps1) uses a locally installed English voice available to Windows PowerShell. Without one, use `npm run test:window`.

Try **Quick Breath** in the notification area. Turn on **Settings → Dictation** and download English. Try the shortcut over an empty Notepad window. Check that the bar shows no words. Stop to review the text. Use **Copy text** and paste the words yourself. With dictation enabled and the tray icon available, closing an idle window keeps Lisani running. Use **Quit Lisani** to exit. For [optional OpenAI access](../openai.md), the native credential dialog takes the project key in the Password field.

## Test a package

Use the [local release steps](../releases.md#prepare-a-candidate). In Git Bash, run `sha256sum -c *-setup.exe.sha256` from `releases/`. Install the candidate in a test account with WebView2 available. Open it from Start, update an existing installation and uninstall it. A cross-built installer cannot verify Windows permissions, audio or these installation steps.

The [package check](../../scripts/check-installer.mjs) rejects dependencies on a separate Visual C++ runtime. Keep the [MSVC link settings](../../.cargo/config.toml) in sync with [Rust’s C runtime selection](https://doc.rust-lang.org/reference/linkage.html#static-and-dynamic-c-runtimes). Rebuild after a security fix in the [linked libraries](https://learn.microsoft.com/en-us/cpp/windows/deployment-in-visual-cpp).
