"""Exercise the Debian app with a private display, sound server and keyring."""

import os
import subprocess
import sys
import time

import gi

gi.require_version("Atspi", "2.0")
gi.require_version("Secret", "1")
from gi.repository import Atspi, GLib, Secret


def run(*args):
    return subprocess.check_output(args, text=True, timeout=10).strip()


def find(node, role, name, prefix):
    if node.get_role() == role:
        label = node.get_name()
        if label == name or (prefix and label.startswith(name)):
            return node
    for index in range(node.get_child_count()):
        child = node.get_child_at_index(index)
        if child and (match := find(child, role, name, prefix)):
            return match


def wait_for(name, role=Atspi.Role.PUSH_BUTTON, *, prefix=False):
    context = GLib.MainContext.default()
    deadline = time.monotonic() + 12
    while time.monotonic() < deadline:
        while context.pending():
            context.iteration(False)
        try:
            match = find(Atspi.get_desktop(0), role, name, prefix)
            if match and (
                role != Atspi.Role.PUSH_BUTTON
                or match.get_state_set().contains(Atspi.StateType.ENABLED)
            ):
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


def saved_key():
    # The private D-Bus session owns this in-memory collection.
    schema = Secret.Schema.new(
        "app.lisani.desktop.openai",
        Secret.SchemaFlags.NONE,
        {"account": Secret.SchemaAttributeType.STRING},
    )
    Secret.password_store_sync(
        schema,
        {"account": "OpenAI project key"},
        Secret.COLLECTION_SESSION,
        "Lisani test",
        "sk-proj-" + "fiction" * 3,
        None,
    )


def practice(pid):
    wait_for("Welcome to Lisani", Atspi.Role.HEADING)
    inputs(0)
    window = run(
        "xdotool", "search", "--onlyvisible", "--pid", str(pid), "--name", "^Lisani$"
    )
    run("xdotool", "windowfocus", "--sync", window)

    def press(key):
        run("xdotool", "key", "--window", window, key)

    press("Escape")
    press("ctrl+n")
    wait_for("Get started").do_action(0)
    wait_for("What should we call you?", Atspi.Role.HEADING)
    press("Tab")
    run("xdotool", "type", "--window", window, "Mira")
    press("Tab")
    press("p")  # Prefer not to say
    press("Tab")
    wait_for("Continue").do_action(0)
    wait_for("Set up OpenAI", Atspi.Role.HEADING)
    press("Escape")
    wait_for("What should we call you?", Atspi.Role.HEADING)
    wait_for("Continue").do_action(0)
    wait_for("Set up OpenAI", Atspi.Role.HEADING)
    wait_for("Continue").do_action(0)
    wait_for("Check microphone").do_action(0)
    wait_for("Finish setup").do_action(0)
    wait_for("Start rehearsing")
    inputs(0)
    wait_for("Practice").do_action(0)
    wait_for("New rehearsal")
    press("ctrl+n")
    wait_for("What do you want to say?", Atspi.Role.HEADING)
    inputs(0)
    press("Escape")
    wait_for("Practice").do_action(0)
    wait_for("Practice call", prefix=True).do_action(0)
    wait_for("Practice call", Atspi.Role.HEADING)
    inputs(0)
    wait_for("End practice").do_action(0)
    wait_for("Today").do_action(0)
    wait_for("Start rehearsing")
    wait_for("Quick breath").do_action(0)
    wait_for("Start").do_action(0)
    wait_for("Pause").do_action(0)
    inputs(0)
    wait_for("Resume").do_action(0)
    wait_for("Pause")
    press("Escape")
    wait_for("Start rehearsing")
    inputs(0)


if (
    os.environ.get("PULSE_SOURCE") != "lisani.monitor"
    or not os.environ.get("XDG_RUNTIME_DIR", "").startswith("/tmp/lisani-sound.")
    or not os.environ.get("DBUS_SESSION_BUS_ADDRESS")
):
    raise SystemExit("Run npm run test:audio -- --package in a disposable Ubuntu VM.")
saved_key()
Atspi.init()
with subprocess.Popen([sys.argv[1]]) as app:
    try:
        practice(app.pid)
    finally:
        app.terminate()
print("Setup released the virtual input. Rehearsal and Quick breath stayed idle.")
