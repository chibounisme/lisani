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
    question = "What would you like to practise?"
    scenario = "Reschedule an appointment"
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
    wait_for("Continue").do_action(0)
    wait_for("Connect to OpenAI", Atspi.Role.HEADING)
    press("Escape")
    wait_for("What should we call you?", Atspi.Role.HEADING)
    wait_for("Continue").do_action(0)
    wait_for("Connect to OpenAI", Atspi.Role.HEADING)
    wait_for("Connect").do_action(0)
    wait_for("Check your microphone", Atspi.Role.HEADING)
    wait_for("Check microphone").do_action(0)
    wait_for("Done").do_action(0)
    wait_for(question, Atspi.Role.HEADING)
    inputs(0)
    wait_for("Progress").do_action(0)
    wait_for("Progress", Atspi.Role.HEADING)
    press("ctrl+n")
    wait_for(question, Atspi.Role.HEADING)
    wait_for(scenario, Atspi.Role.RADIO_BUTTON).do_action(0)
    # Selecting a scenario should enable Start without opening a paid call.
    wait_for("Start")
    inputs(0)
    wait_for("Breathing").do_action(0)
    wait_for("Breathing", Atspi.Role.HEADING)
    wait_for("Start").do_action(0)
    wait_for("Get ready", Atspi.Role.HEADING)
    wait_for("Pause").do_action(0)
    wait_for("Paused", Atspi.Role.HEADING)
    inputs(0)
    wait_for("Resume").do_action(0)
    wait_for("Pause")
    press("Escape")
    wait_for(question, Atspi.Role.HEADING)
    wait_for("Start")
    selected = wait_for(scenario, Atspi.Role.RADIO_BUTTON)
    if not selected.get_state_set().contains(Atspi.StateType.CHECKED):
        raise RuntimeError("Breathing cleared the selected scenario")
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
print("Setup released the virtual input. Practice and Breathing kept it off.")
