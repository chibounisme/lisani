# Run Lisani on Windows

Use Windows 11 x64. Lisani uses WebView2 for the window and WASAPI for recording. The [NSIS installer](../../src-tauri/tauri.windows.conf.json) installs for the current user. Keep the [WebView2 Runtime](../../DESIGN.md#tailwind-and-browser-support) up to date.

## Build from source

Install [Git for Windows](https://gitforwindows.org/) and [Microsoft C++ Build Tools and WebView2](https://v2.tauri.app/start/prerequisites/). In Build Tools, select **Desktop development with C++** and a Windows SDK. Include 7-Zip on your PATH for installer checks.

Use Git Bash from the repository root. These settings apply to the current shell.

```sh
export npm_config_script_shell="$(cygpath -w "$(command -v bash)")"
7z i
```

Follow the [shared build steps](../../CONTRIBUTING.md#start-the-app). Check that `rustc -vV` reports `x86_64-pc-windows-msvc`. Keep the checkout path short if a native build reports a path length error.

## Check the window

Select **Settings → General → Microphone**. In **Natural conversation**, check that the bars respond when listening starts. Press Esc to mute. Use Ctrl Enter to unmute and again to mute. In **Take your time**, use the same shortcut to start and Esc to discard. If the input stays silent, check **Settings → Privacy & security → Microphone**. Windows has a [separate control for desktop apps](https://support.microsoft.com/en-us/windows/privacy/turn-on-app-permissions-for-your-microphone-in-windows).

Windows supports audio replies to GPT-Live 1.2. Camera capture is available on macOS only. Check that no camera permission prompt appears.

Try the keyboard journey with [Narrator](https://support.microsoft.com/en-us/accessibility/copilot/introduction-to-microsoft-narrator). Check the title bar, the File and View menus, and 150% display scaling. The [speech fixture](../../scripts/speech-fixture.ps1) uses a locally installed English voice available to Windows PowerShell. Without one, use `npm run test:window`.

During [initial setup](../product.md#first-launch), paste the key into Lisani’s masked **OpenAI API key** field. Later, [adding or replacing a key](../voice-providers.md#change-or-remove-a-key) uses the native credential dialog’s **Password** field.

After setup, minimize Lisani and choose **Quick Breath** from the notification area. The main window should return with the [guide](../product.md#quick-breath) filling it. Check that it works offline and leaves the microphone off.

## Test a package

Use the [local release steps](../releases.md#prepare-a-candidate). In Git Bash, run `sha256sum -c *-setup.exe.sha256` from `releases/`. Install the candidate in a test account with WebView2 available. Open it from Start, update an existing installation and uninstall it. A cross-built installer cannot verify Windows permissions, audio or these installation steps.

The [package check](../../scripts/check-installer.mjs) rejects dependencies on a separate Visual C++ runtime. Keep the [MSVC link settings](../../.cargo/config.toml) in sync with [Rust’s C runtime selection](https://doc.rust-lang.org/reference/linkage.html#static-and-dynamic-c-runtimes). Rebuild after a security fix in the [linked libraries](https://learn.microsoft.com/en-us/cpp/windows/deployment-in-visual-cpp).
