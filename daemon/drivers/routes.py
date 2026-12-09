# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The driver routes: CLI sign-in in a pty, sign-out, a CLI's sign-in status, and the model roster."""

from __future__ import annotations

import subprocess
import time

import msgspec

from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS
from daemon.drivers.login import cli_pty_close, cli_pty_start, cli_pty_write, cli_status
from daemon.drivers.roster import agent_models
from daemon.exchange import Exchange


# ── CLI auth-in-transcript endpoints ───────────────────────────────
def _cli_pty_start_endpoint(h: Exchange, cli_name: str) -> None:
    try:
        sid = cli_pty_start(h.app, cli_name)
    except ValueError as exc:
        h.error(400, str(exc))
        return
    except FileNotFoundError:
        h.error(404, f"cli {cli_name!r} binary not found")
        return
    h.json({"sid": sid, "cli": cli_name})


def _cli_pty_stream_endpoint(h: Exchange, cli_name: str, sid: str) -> None:
    import base64 as _b64

    with h.app.cli_pty_lock:
        session = h.app.cli_pty_sessions.get(sid)
    if session is None or session["cli"] != cli_name:
        h.error(404, f"unknown pty session {sid!r} for cli {cli_name!r}")
        return
    h.begin_stream()
    emitted = 0
    try:
        while True:
            with session["lock"]:
                total = len(session["output_bytes"])
                closed = session["closed"]
                exit_code = session["exit_code"]
                chunk = bytes(session["output_bytes"][emitted:total]) if total > emitted else b""
            if chunk:
                frame = b"data: " + _b64.b64encode(chunk) + b"\n\n"
                h.wfile.write(frame)
                h.wfile.flush()
                emitted = total
            if closed:
                exit_frame = (
                    b"event: exit\ndata: " + msgspec.json.encode({"exit_code": exit_code}) + b"\n\n"
                )
                h.wfile.write(exit_frame)
                h.wfile.flush()
                return
            time.sleep(0.15)
    except (BrokenPipeError, ConnectionResetError, OSError):
        return


def _cli_pty_stdin_endpoint(h: Exchange, cli_name: str, sid: str) -> None:
    with h.app.cli_pty_lock:
        session = h.app.cli_pty_sessions.get(sid)
    if session is None or session["cli"] != cli_name:
        h.error(404, f"unknown pty session {sid!r} for cli {cli_name!r}")
        return
    length = int(h.headers.get("Content-Length", "0") or "0")
    data = h.rfile.read(length) if length > 0 else b""
    h.body_read = True
    ok = cli_pty_write(h.app, sid, data)
    h.json({"ok": ok, "wrote": len(data) if ok else 0})


def _cli_pty_close_endpoint(h: Exchange, cli_name: str, sid: str) -> None:
    with h.app.cli_pty_lock:
        session = h.app.cli_pty_sessions.get(sid)
    if session is None or session["cli"] != cli_name:
        h.error(404, f"unknown pty session {sid!r} for cli {cli_name!r}")
        return
    cli_pty_close(h.app, sid)
    h.json({"ok": True})


def _cli_logout_endpoint(h: Exchange, cli_name: str) -> None:
    entry = KNOWN_CLI_ADAPTERS.get(cli_name)
    if entry is None:
        h.error(404, f"unknown cli {cli_name!r}")
        return
    logout_cmd = entry.get("logout_command")
    if not logout_cmd:
        h.error(400, f"cli {cli_name!r} has no logout_command")
        return
    if not isinstance(logout_cmd, list):
        h.error(500, f"cli {cli_name!r}: logout_command must be an argv list")
        return
    try:
        proc = subprocess.run(logout_cmd, capture_output=True, text=True, timeout=15)  # noqa: S603
    except (subprocess.TimeoutExpired, FileNotFoundError) as exc:
        h.error(500, f"logout failed: {exc}")
        return
    h.json(
        {
            "ok": proc.returncode == 0,
            "exit_code": proc.returncode,
            "stdout": proc.stdout,
            "stderr": proc.stderr,
        }
    )


def _models_endpoint(h: Exchange) -> None:
    """GET /api/models: the model roster the terminal picks from."""
    h.json(agent_models(h.app))


def _cli_status_endpoint(h: Exchange, cli_name: str) -> None:
    """GET /api/cli/<name>/status: whether the CLI is signed in."""
    h.json(cli_status(cli_name))
