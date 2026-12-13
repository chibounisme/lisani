"""Exercise the extracted Debian app with a private display and sound server."""

import os
import subprocess
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
from gi.repository import Atspi, GLib


def run(*args):
    return subprocess.check_output(args, text=True, timeout=10).strip()


def find(node, role, name):
    if node.get_role() == role and node.get_name() == name:
        return node
    for index in range(node.get_child_count()):
        child = node.get_child_at_index(index)
        if child and (match := find(child, role, name)):
            return match


def wait_for(name, role=Atspi.Role.PUSH_BUTTON):
    context = GLib.MainContext.default()
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        while context.pending():
            context.iteration(False)
        try:
            match = find(Atspi.get_desktop(0), role, name)
            if match:
                print(f"Found {name}", flush=True)
                return match
        except GLib.Error:
            # A step can disappear while the accessibility tree is changing.
            pass
        time.sleep(0.1)
    raise TimeoutError(f"Missing {name}")


def inputs(expected):
    count = len(run("pactl", "list", "short", "source-outputs").splitlines())
    if count != expected:
        raise RuntimeError(f"Expected {expected} recording streams, found {count}")


def practice(pid):
    wait_for("Finish setup").do_action(0)
    wait_for("Start practice")
    window = run(
        "xdotool", "search", "--onlyvisible", "--pid", str(pid), "--name", "^Lisani$"
    )
    run("xdotool", "windowfocus", "--sync", window)

    def press(key):
        run("xdotool", "key", "--window", window, key)

    press("ctrl+n")
    for turn in range(2):
        wait_for("Start speaking")
        inputs(0)
        press("ctrl+Return")
        wait_for("Done speaking")
        inputs(1)
        run("paplay", "--device=lisani", os.environ["LISANI_TEST_SPEECH"])
        if turn == 0:
            time.sleep(16)
            inputs(1)
        press("ctrl+Return")
        if turn == 0:
            wait_for("Ask a follow-up").do_action(0)
    wait_for("Listen back", Atspi.Role.HEADING)
    inputs(0)
    wait_for("Play answer").do_action(0)
    pause = wait_for("Pause playback")
    time.sleep(0.5)
    if not run("pactl", "list", "short", "sink-inputs"):
        raise RuntimeError("Playback did not reach the virtual output")
    pause.do_action(0)
    wait_for("Play answer")
    press("Escape")
    wait_for("Discard session").do_action(0)
    wait_for("Start practice")
    inputs(0)


if os.environ.get("PULSE_SOURCE") != "lisani.monitor":
    raise SystemExit("Run npm run test:audio -- --package in a disposable Ubuntu VM.")
Atspi.init()
with subprocess.Popen([sys.argv[1]]) as app:
    try:
        practice(app.pid)
    finally:
        app.terminate()
print("Packaged practice passed with a 16-second pause, replay and discard.")
