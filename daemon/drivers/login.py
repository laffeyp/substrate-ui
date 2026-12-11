# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""CLI sign-in: a CLI's login command in a pty, and its authed-state probe."""

from __future__ import annotations

import os
import signal
import subprocess
import threading
import uuid
from typing import TYPE_CHECKING, Any

import msgspec

from daemon import waits
from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS

if TYPE_CHECKING:
    from daemon.app_state import App


_CLI_PTY_MAX_BUFFER = 512 * 1024  # 512KB per session — plenty for a login walk


def cli_status(cli_name: str, timeout: float = 5.0) -> dict[str, Any]:
    """Probe a CLI's authed state: {authed: bool, raw: str, detail?: str}. A CLI with no
    status_command gives {authed: None}; the caller decides."""
    entry = KNOWN_CLI_ADAPTERS.get(cli_name)
    if entry is None:
        return {"authed": None, "raw": "", "detail": "unknown cli"}
    status_cmd = entry.get("status_command")
    if not status_cmd:
        return {"authed": None, "raw": "", "detail": "no status_command"}
    if not isinstance(status_cmd, list):
        raise TypeError(f"cli {cli_name!r}: status_command must be an argv list")
    try:
        proc = subprocess.run(  # noqa: S603 — operator-chosen CLI in the catalog
            status_cmd, capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired:
        return {"authed": False, "raw": "", "detail": "status probe timed out"}
    except FileNotFoundError:
        return {"authed": False, "raw": "", "detail": "cli binary not found"}
    combined = (proc.stdout + proc.stderr).strip()
    # Per-CLI parse of the status output.
    if cli_name == "claude":
        # Emits JSON; loggedIn:true means authed.
        try:
            j = msgspec.json.decode(proc.stdout.encode())
            return {"authed": bool(j.get("loggedIn")), "raw": combined}
        except (msgspec.DecodeError, ValueError):
            return {"authed": False, "raw": combined}
    if cli_name == "codex":
        # `codex login status` prints "Not logged in" when unauthed.
        return {"authed": "Not logged in" not in combined, "raw": combined}
    if cli_name == "cursor-agent":
        return {"authed": "Not logged in" not in combined, "raw": combined}
    return {"authed": None, "raw": combined, "detail": "no parser"}


def cli_pty_start(app: App, cli_name: str) -> str:
    """Fork a pty, spawn the CLI's login_command, return the session id.

    Output accumulates in a rolling buffer truncated at _CLI_PTY_MAX_BUFFER; the SSE stream reads
    from index 0 on connect, so a late subscriber sees the backlog and the growth. The master fd
    is non-blocking and a background thread drains it."""
    import fcntl
    import pty

    entry = KNOWN_CLI_ADAPTERS.get(cli_name)
    if entry is None:
        raise ValueError(f"unknown cli {cli_name!r}")
    login_cmd = entry.get("login_command")
    if not login_cmd:
        raise ValueError(f"cli {cli_name!r} has no login_command")
    if not isinstance(login_cmd, list):
        raise TypeError(f"cli {cli_name!r}: login_command must be an argv list")

    master_fd, slave_fd = pty.openpty()
    flag = fcntl.fcntl(master_fd, fcntl.F_GETFL)
    fcntl.fcntl(master_fd, fcntl.F_SETFL, flag | os.O_NONBLOCK)

    env = dict(os.environ)
    # cursor-agent: keep the URL in stdout instead of also auto-opening the browser.
    if cli_name == "cursor-agent":
        env["NO_OPEN_BROWSER"] = "1"

    proc = subprocess.Popen(  # noqa: S603 — operator-chosen CLI in the catalog
        login_cmd,
        stdin=slave_fd,
        stdout=slave_fd,
        stderr=slave_fd,
        close_fds=True,
        env=env,
        start_new_session=True,
    )
    os.close(slave_fd)

    sid = uuid.uuid4().hex
    session: dict[str, Any] = {
        "proc": proc,
        "master_fd": master_fd,
        "output_bytes": bytearray(),
        "closed": False,
        "exit_code": None,
        "cli": cli_name,
        "lock": threading.Lock(),
    }
    with app.cli_pty_lock:
        app.cli_pty_sessions[sid] = session

    def _drain() -> None:
        while True:
            try:
                if waits.readable_within(master_fd, 0.2):
                    try:
                        chunk = os.read(master_fd, 4096)
                    except OSError:
                        chunk = b""
                    if chunk:
                        with session["lock"]:
                            session["output_bytes"].extend(chunk)
                            # Cap the buffer — drop from the front on overflow.
                            over = len(session["output_bytes"]) - _CLI_PTY_MAX_BUFFER
                            if over > 0:
                                del session["output_bytes"][:over]
                    else:
                        break
                if proc.poll() is not None:
                    # Final drain before exit.
                    try:
                        rest = os.read(master_fd, 65536)
                    except OSError:
                        rest = b""
                    if rest:
                        with session["lock"]:
                            session["output_bytes"].extend(rest)
                    break
            except Exception:  # noqa: BLE001 — pty reads can fail in odd ways; end the drain
                break
        proc.wait()
        with session["lock"]:
            session["closed"] = True
            session["exit_code"] = proc.returncode
        try:
            os.close(master_fd)
        except OSError:
            pass
        _cli_pty_forget_later(app, sid)

    threading.Thread(target=_drain, daemon=True, name=f"cli-pty-{sid}").start()
    return sid


def cli_pty_write(app: App, sid: str, data: bytes) -> bool:
    """Forward user keystrokes to the pty's master fd; False if the session is gone or closed."""
    with app.cli_pty_lock:
        session = app.cli_pty_sessions.get(sid)
    if session is None:
        return False
    with session["lock"]:
        if session["closed"]:
            return False
        master_fd = session["master_fd"]
    try:
        os.write(master_fd, data)
        return True
    except OSError:
        return False


# A finished login pty stays readable this long, so a stream that connects late still gets the
# backlog and the exit code; then it leaves the table.
_CLI_PTY_LINGER_S = 60.0


def _cli_pty_forget_later(app: App, sid: str) -> None:
    def _forget() -> None:
        with app.cli_pty_lock:
            app.cli_pty_sessions.pop(sid, None)

    t = threading.Timer(_CLI_PTY_LINGER_S, _forget)
    t.daemon = True
    t.start()


def cli_pty_close(app: App, sid: str) -> bool:
    """Kill the pty session and remove it from the table. Idempotent. A stream already reading
    holds its own reference and still sees the exit."""
    with app.cli_pty_lock:
        session = app.cli_pty_sessions.pop(sid, None)
    if session is None:
        return False
    proc = session["proc"]
    if proc.poll() is None:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except OSError:
            try:
                proc.terminate()
            except OSError:
                pass
    return True
