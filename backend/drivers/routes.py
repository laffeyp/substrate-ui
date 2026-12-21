# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The driver routes: sign-in in a terminal, sign-out, whether one is signed in, and the models."""

from __future__ import annotations

import base64
import contextlib
import subprocess
import time

import msgspec

from backend.drivers.login import cli_status
from backend.exchange import Exchange
from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.roster import agent_models

_STREAM_POLL_S = 0.15
_LOGOUT_TIMEOUT_S = 15


def _no_sign_in(cli_name: str, sign_in_id: str) -> str:
    return f"unknown pty session {sign_in_id!r} for cli {cli_name!r}"


def cli_pty_start_endpoint(exchange: Exchange, cli_name: str) -> None:
    try:
        sign_in_id = exchange.app.sign_ins.start(cli_name)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    except FileNotFoundError:
        exchange.error(404, f"cli {cli_name!r} binary not found")
        return
    exchange.json({"sid": sign_in_id, "cli": cli_name})


def cli_pty_stream_endpoint(exchange: Exchange, cli_name: str, sign_in_id: str) -> None:
    sign_in = exchange.app.sign_ins.find(cli_name, sign_in_id)
    if sign_in is None:
        exchange.error(404, _no_sign_in(cli_name, sign_in_id))
        return
    exchange.begin_stream()
    sent = 0
    with contextlib.suppress(OSError):
        while True:
            output = sign_in.output_after(sent)
            if output.data:
                exchange.wfile.write(b"data: " + base64.b64encode(output.data) + b"\n\n")
                exchange.wfile.flush()
                sent += len(output.data)
            if output.ended:
                ending = msgspec.json.encode({"exit_code": output.exit_code})
                exchange.wfile.write(b"event: exit\ndata: " + ending + b"\n\n")
                exchange.wfile.flush()
                return
            time.sleep(_STREAM_POLL_S)


def cli_pty_stdin_endpoint(exchange: Exchange, cli_name: str, sign_in_id: str) -> None:
    sign_in = exchange.app.sign_ins.find(cli_name, sign_in_id)
    if sign_in is None:
        exchange.error(404, _no_sign_in(cli_name, sign_in_id))
        return
    length = exchange.declared_length()
    data = exchange.rfile.read(length) if length > 0 else b""
    exchange.body_read = True
    written = sign_in.write(data)
    exchange.json({"ok": written, "wrote": len(data) if written else 0})


def cli_pty_close_endpoint(exchange: Exchange, cli_name: str, sign_in_id: str) -> None:
    if exchange.app.sign_ins.find(cli_name, sign_in_id) is None:
        exchange.error(404, _no_sign_in(cli_name, sign_in_id))
        return
    exchange.app.sign_ins.close(sign_in_id)
    exchange.json({"ok": True})


def cli_logout_endpoint(exchange: Exchange, cli_name: str) -> None:
    driver = KNOWN_CLI_ADAPTERS.get(cli_name)
    if driver is None:
        exchange.error(404, f"unknown cli {cli_name!r}")
        return
    if not driver.logout_command:
        exchange.error(400, f"cli {cli_name!r} has no logout_command")
        return
    if not isinstance(driver.logout_command, tuple):
        exchange.error(500, f"cli {cli_name!r}: logout_command must be an argv list")
        return
    try:
        logout = subprocess.run(
            driver.logout_command, capture_output=True, text=True, timeout=_LOGOUT_TIMEOUT_S
        )
    except (subprocess.TimeoutExpired, FileNotFoundError) as exc:
        exchange.error(500, f"logout failed: {exc}")
        return
    exchange.json(
        {
            "ok": logout.returncode == 0,
            "exit_code": logout.returncode,
            "stdout": logout.stdout,
            "stderr": logout.stderr,
        }
    )


def models_endpoint(exchange: Exchange) -> None:
    exchange.json(agent_models(exchange.app.cli_versions, exchange.app.ollama_probe))


def cli_status_endpoint(exchange: Exchange, cli_name: str) -> None:
    exchange.json(cli_status(cli_name))
