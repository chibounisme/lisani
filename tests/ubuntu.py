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
    skip = wait_for("Skip to Today")
    inputs(0)
    skip.do_action(0)
    wait_for("Start rehearsing")
    window = run(
        "xdotool", "search", "--onlyvisible", "--pid", str(pid), "--name", "^Lisani$"
    )
    run("xdotool", "windowfocus", "--sync", window)

    def press(key):
        run("xdotool", "key", "--window", window, key)

    wait_for("Practice").do_action(0)
    wait_for("New rehearsal")
    press("ctrl+n")
    wait_for("What do you want to say?", Atspi.Role.HEADING)
    inputs(0)
    press("Escape")
    wait_for("Practice call").do_action(0)
    wait_for("Practice call", Atspi.Role.HEADING)
    inputs(0)
    wait_for("End practice").do_action(0)
    wait_for("Quick breath").do_action(0)
    wait_for("Start").do_action(0)
    wait_for("Pause").do_action(0)
    inputs(0)
    wait_for("Resume").do_action(0)
    wait_for("Pause")
    press("Escape")
    wait_for("Start rehearsing")
    inputs(0)


if os.environ.get("PULSE_SOURCE") != "lisani.monitor":
    raise SystemExit("Run npm run test:audio -- --package in a disposable Ubuntu VM.")
Atspi.init()
with subprocess.Popen([sys.argv[1]]) as app:
    try:
        practice(app.pid)
    finally:
        app.terminate()
print("Rehearsal setup and Quick breath passed without opening the microphone.")
