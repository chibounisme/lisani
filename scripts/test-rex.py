"""Paste fictional text into an isolated Codex prompt without a remote provider."""

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

REX = "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex"


def codex_profile(base):
    directory = str(base)
    path = shutil.which("codex")
    if not path:
        raise RuntimeError("This test needs the signed macOS Codex CLI on PATH.")
    cli = Path(path).resolve()
    subprocess.run(
        ["/usr/bin/codesign", "--verify",
         '-R=anchor apple generic and certificate leaf[subject.OU] = "2DC432GLL2" and identifier "codex"',
         str(cli)],
        check=True,
    )
    profile = base / ".codex"
    profile.mkdir(mode=0o700)
    config_text = f"""model_provider = "test"
model = "gpt-5.4"
check_for_update_on_startup = false
cli_auth_credentials_store = "file"
analytics.enabled = false
feedback.enabled = false
[model_providers.test]
name = "Offline test"
base_url = "http://127.0.0.1:1/v1"
wire_api = "responses"
requires_openai_auth = false
[projects."{directory}"]
trust_level = "trusted"
"""
    (profile / "config.toml").write_text(config_text)
    return cli, profile


def check(directory):
    base = Path(directory)
    cli, profile = codex_profile(base)
    socket = base / "rex.sock"
    endpoint = f"unix://{socket}"
    config = base / "init.lua"
    config.write_text("")
    isolated = {
        "HOME": directory,
        "CODEX_HOME": str(profile),
        "HTTPS_PROXY": "http://127.0.0.1:1",
        "HTTP_PROXY": "http://127.0.0.1:1",
        "XDG_CONFIG_HOME": directory,
        "XDG_STATE_HOME": directory,
        "TMPDIR": directory,
        "REX_CONFIG": str(config),
        "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
        "SHELL": "/bin/sh",
        "LANG": "en_US.UTF-8",
    }
    # A matching process name must fail when the signature is wrong.
    fixture = base / "codex"
    reader = r"""
    #include <stdio.h>
    int main(void) {
        printf("\033[?2004h\033[?25h");
        fflush(stdout);
        return getchar();
    }
    """
    subprocess.run(
        ["/usr/bin/clang", "-x", "c", "-", "-o", fixture],
        text=True, input=reader, check=True,
    )
    server = subprocess.Popen(
        [
            REX, "server", "run", "--listen", endpoint, "--config", config,
            "--state-dir", base, "--restore=false", "--no-fs", "--log-level", "error",
        ],
        env=isolated, cwd=directory,
    )

    def rex(*args):
        if server.poll() is not None or not socket.is_socket():
            raise RuntimeError("Isolated Rex server unavailable.")
        return subprocess.check_output(
            [REX, "--server", endpoint, "--autostart=false", "--timeout", "2s", *args],
            env=isolated, cwd=directory, text=True, timeout=6,
        )

    try:
        for _ in range(60):
            if socket.is_socket() or server.poll() is not None:
                break
            time.sleep(0.05)

        def start(label, *program):
            session = json.loads(rex(
                "new", "--shell=none", "--cwd", directory, "--env", f"CODEX_HOME={profile}",
                "--env", f"HOME={directory}", "--json", label, "--", *program,
            ))
            return session["session_id"], session["initial_windows"][0]["block_ids"][0]

        session, block = start("composer", cli, "--no-daemon", "--sandbox", "read-only", "--no-alt-screen")
        other, untouched = start("imitation", fixture)
        for _ in range(100):
            screen = rex("capture", "-b", block, "--trim")
            if "›" in screen and "gpt-5.4" in screen:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError("The isolated Codex prompt did not become ready.")
        for _ in range(35):
            modes = json.loads(rex("block", "call", "-s", other, "-b", untouched, "modes"))
            enabled = {item["name"] for item in modes["modes"] if item["set"]}
            if {"bracketed_paste", "cursor_visible"} <= enabled and "disable_keyboard" not in enabled:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError("The imitation did not reach paste-ready mode.")
        subprocess.run(
            [
                "cargo", "test", "--manifest-path", "src-tauri/Cargo.toml", "--locked",
                "--offline", "isolated_rex_paste", "--", "--ignored",
            ],
            env=dict(os.environ, LISANI_MOCK_REX=str(socket), LISANI_MOCK_SESSION=session,
                     LISANI_MOCK_OTHER=other),
            check=True,
        )
        expected = "Move Thursday’s appointment to Friday."
        for _ in range(35):
            text = rex("capture", "-b", block, "--trim")
            if f"› {expected}" in text:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError("The prompt did not contain the final unsent sentence.")
        if text.count("Thursday") != 1 or "Cancelled" in text or "Wrong host" in text:
            raise RuntimeError("Unexpected extra text in the test prompt.")
        if rex("capture", "-b", untouched, "--trim").strip():
            raise RuntimeError("The imitation received input.")
        print("Signed Codex prompt received live words and one unsent sentence. Imitation stayed empty.")
    finally:
        if server.poll() is None:
            server.terminate()
        server.wait(timeout=7)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir="/private/tmp", prefix="lisani-test-") as temporary:
        check(temporary)
