"""Check the native paste against a disposable Rex server with no interactive shell."""

import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

REX = "/Applications/Rex.app/Contents/Helpers/Rex Server.rex/Contents/MacOS/rex"


def check(directory):
    base = Path(directory)
    socket = base / "rex.sock"
    endpoint = f"unix://{socket}"
    config = base / "init.lua"
    config.write_text("")
    isolated = {
        "HOME": directory,
        "XDG_CONFIG_HOME": directory,
        "XDG_STATE_HOME": directory,
        "TMPDIR": directory,
        "REX_CONFIG": str(config),
        "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
        "SHELL": "/bin/sh",
        "LANG": "en_US.UTF-8",
    }
    # Terminal echo displays the pasted line. A newline wakes the reader and adds a marker.
    fixture = base / "codex"
    reader = '#include <stdio.h>\nint main(void){while(getchar()!=EOF) puts("Submitted");}'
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
        def start(label, program):
            session = json.loads(rex("new", "--shell=none", "--json", label, "--", program))
            return session["session_id"], session["initial_windows"][0]["block_ids"][0]

        session, block = start("composer", fixture)
        other, untouched = start("other", "/bin/cat")
        for _ in range(40):
            info = json.loads(rex("block", "call", "-s", session, "-b", block, "process"))
            if info.get("foreground", {}).get("name") == fixture.name:
                program = info["foreground"]["pid"]
                break
            time.sleep(0.05)
        else:
            raise RuntimeError("Synthetic foreground program unavailable.")
        subprocess.run(
            [
                "cargo", "test", "--manifest-path", "src-tauri/Cargo.toml", "--locked",
                "--offline", "isolated_rex_paste", "--", "--ignored",
            ],
            env=dict(os.environ, LISANI_MOCK_REX=str(socket), LISANI_MOCK_SESSION=session,
                     LISANI_MOCK_OTHER=other, LISANI_MOCK_PROGRAM=str(program)),
            check=True,
        )
        time.sleep(0.1)
        text = rex("capture", "-b", block, "--trim").strip()
        if text != "Move Thursday’s appointment to Friday.":
            raise RuntimeError("Expected one line without submission.")
        if rex("capture", "-b", untouched, "--trim").strip():
            raise RuntimeError("The second session received input.")
        print("Imitation rejected. Cancel sent nothing. One line, no submission. The other pane stayed empty.")
    finally:
        if server.poll() is None:
            server.terminate()
        server.wait(timeout=7)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir="/private/tmp", prefix="lisani-test-") as temporary:
        check(temporary)
