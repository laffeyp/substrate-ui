# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""CLI sign-in: a CLI's login command in a pty, and its authed-state probe."""

from __future__ import annotations

import os
import signal
import subprocess
import threading
import uuid
from collections.abc import Callable
from typing import TYPE_CHECKING, Any

import msgspec

from backend import waits
from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS

if TYPE_CHECKING:
    from backend.app_state import App


_CLI_PTY_MAX_BUFFER = 512 * 1024


def _claude_is_signed_in(printed: str, _said: str) -> bool:
    try:
        return bool(msgspec.json.decode(printed.encode()).get("loggedIn"))
    except msgspec.DecodeError:
        return False


def _is_not_signed_out(_printed: str, said: str) -> bool:
    return "Not logged in" not in said


_IS_SIGNED_IN: dict[str, Callable[[str, str], bool]] = {
    "claude": _claude_is_signed_in,
    "codex": _is_not_signed_out,
    "cursor-agent": _is_not_signed_out,
}

_LOGIN_ENVIRONMENT: dict[str, dict[str, str]] = {"cursor-agent": {"NO_OPEN_BROWSER": "1"}}


def cli_status(cli_name: str, timeout: float = 5.0) -> dict[str, Any]:
    driver = KNOWN_CLI_ADAPTERS.get(cli_name)
    if driver is None:
        return {"authed": None, "raw": "", "detail": "unknown cli"}
    if not driver.status_command:
        return {"authed": None, "raw": "", "detail": "no status_command"}
    if not isinstance(driver.status_command, tuple):
        raise TypeError(f"cli {cli_name!r}: status_command must be an argv list")
    try:
        proc = subprocess.run(
            driver.status_command, capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired:
        return {"authed": False, "raw": "", "detail": "status probe timed out"}
    except FileNotFoundError:
        return {"authed": False, "raw": "", "detail": "cli binary not found"}
    combined = (proc.stdout + proc.stderr).strip()
    is_signed_in = _IS_SIGNED_IN.get(cli_name)
    if is_signed_in is None:
        return {"authed": None, "raw": combined, "detail": "no parser"}
    return {"authed": is_signed_in(proc.stdout, combined), "raw": combined}


def cli_pty_start(app: App, cli_name: str) -> str:
    import fcntl
    import pty

    driver = KNOWN_CLI_ADAPTERS.get(cli_name)
    if driver is None:
        raise ValueError(f"unknown cli {cli_name!r}")
    if not driver.login_command:
        raise ValueError(f"cli {cli_name!r} has no login_command")
    if not isinstance(driver.login_command, tuple):
        raise TypeError(f"cli {cli_name!r}: login_command must be an argv list")

    master_fd, slave_fd = pty.openpty()
    flag = fcntl.fcntl(master_fd, fcntl.F_GETFL)
    fcntl.fcntl(master_fd, fcntl.F_SETFL, flag | os.O_NONBLOCK)

    env = {**os.environ, **_LOGIN_ENVIRONMENT.get(cli_name, {})}

    proc = subprocess.Popen(  # noqa: S603 — operator-chosen CLI in the catalog
        driver.login_command,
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
                            over = len(session["output_bytes"]) - _CLI_PTY_MAX_BUFFER
                            if over > 0:
                                del session["output_bytes"][:over]
                    else:
                        break
                if proc.poll() is not None:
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


_CLI_PTY_LINGER_S = 60.0


def _cli_pty_forget_later(app: App, sid: str) -> None:
    def _forget() -> None:
        with app.cli_pty_lock:
            app.cli_pty_sessions.pop(sid, None)

    t = threading.Timer(_CLI_PTY_LINGER_S, _forget)
    t.daemon = True
    t.start()


def cli_pty_close(app: App, sid: str) -> bool:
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
