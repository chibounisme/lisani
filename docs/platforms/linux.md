# Run Lisani on Linux

The Debian package targets Ubuntu 24.04 on x64 with AVX2 or ARM64. [WebKitGTK](https://v2.tauri.app/start/prerequisites/) renders the window. [CPAL](https://github.com/RustAudio/cpal) needs the ALSA development files even on a PipeWire desktop.

## Build from source

Review the [Ubuntu package list](../../scripts/setup-ubuntu.sh), then run it from the repository root. It uses sudo for apt.

```sh
sh scripts/setup-ubuntu.sh
pkg-config --modversion webkit2gtk-4.1 alsa ayatana-appindicator3-0.1
```

Each library should print a version. Follow the [shared build steps](../../CONTRIBUTING.md#start-the-app). Install Playwright’s browsers and system libraries with `npx --no-install playwright install --with-deps webkit chromium` before the browser checks.

## Check the window

In setup or **Settings → General**, choose **Test microphone**. Check the live level, then choose **Stop test** and play the sample. Try Ctrl Enter with the test button focused. If no audio arrives, check the selected input in **Settings** and the input level in your desktop’s sound controls. Try [Orca](https://help.gnome.org/orca/introduction.html) for the keyboard journey. Check window scaling and the View menu on the display server you ship for.

The package uses Ayatana AppIndicator. Enable **Settings → Dictation** and download English. Choose **Start Dictation** in the tray, then stop to check and copy the text. On Wayland you need a visible tray icon because global shortcuts are unavailable. On desktops that hide the tray, **Quick breath** is also on Today. Closing the main window quits the app when no practice needs confirmation.

On a machine without a graphical session, use `xvfb-run -a dbus-run-session -- npm run ci` from a clean checkout. This exercises WebKitGTK on a virtual display. Test a physical microphone, headset changes, screen reading and the desktop launcher in a normal login session. The optional speech fixture uses eSpeak NG and SoX.

## Check capture without a microphone

Use a disposable Ubuntu VM. Installing PulseAudio can replace a desktop’s sound service. With the build dependencies in place, run these commands from the repository root.

```sh
sudo apt-get install -y --no-install-recommends pulseaudio pulseaudio-utils libasound2-plugins
npm run test:audio
```

The [test](../../scripts/test-audio.sh) starts a private sound server with one [virtual output](https://wiki.freedesktop.org/Software/PulseAudio/Documentation/User/Modules/#module-null-sink). It refuses to record unless the only source is `lisani.monitor`. Expect three passing tests. They record synthetic speech, switch players during replay and verify that an unavailable output never sends a recording to another device. The final test deliberately disconnects the default output, so ALSA can log a refused connection. The server exits with the test.

To test the packaged window, build with `npm run ci` on a virtual display as above. In the same disposable VM, run the following commands.

```sh
sudo apt-get install -y --no-install-recommends at-spi2-core gir1.2-atspi-2.0 python3-gi xdotool
npm run test:audio -- --package
```

The [window test](../../tests/ubuntu.py) runs the executable extracted from the Debian package. It finds controls through [AT-SPI](https://gnome.pages.gitlab.gnome.org/at-spi2-core/libatspi/), starts a practice from the keyboard and checks capture through a sixteen-second pause, replay and discard. It uses a private display and temporary data folders.

## Test a package

Follow the [local release steps](../releases.md#prepare-a-candidate). In `releases/`, run `sha256sum -c *.deb.sha256` and inspect the package with `dpkg-deb --info`. In a disposable Ubuntu account, install the exact file with `sudo apt install ./<filename>.deb`. Launch **Lisani** from the application menu. Check the icon, audio and an upgrade over a saved practice.

Build on the [oldest supported system](https://v2.tauri.app/distribute/appimage/). Newer versions of glibc can make the binary unusable on an older installation.
