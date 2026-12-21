# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `daemon` verb and the daemon's launch from the command line."""

from __future__ import annotations

import os
import sys
import time
from pathlib import Path

import click

from command_line import configuration, daemon_client
from command_line.console import EXIT_CONFIG, console

LAUNCH_TRIES = 30
LAUNCH_PAUSE_SECONDS = 0.1


def _become_server(server_path: str) -> None:
    os.execv(sys.executable, [sys.executable, server_path])  # noqa: S606 — the daemon replaces this process


def _double_fork_daemon(server_path: str) -> None:
    child = os.fork()
    if child != 0:
        os.waitpid(child, 0)
        return
    os.setsid()
    if os.fork() != 0:
        os._exit(0)
    null = os.open(os.devnull, os.O_RDWR)
    for stream in (0, 1, 2):
        os.dup2(null, stream)
    _become_server(server_path)


def _server_path(when_unset: str) -> str:
    server_path = configuration.daemon_server_path()
    if server_path is None:
        console.print(when_unset)
        raise SystemExit(EXIT_CONFIG)
    if not Path(server_path).exists():
        console.print(f"[config] [daemon] server_path {server_path!r} does not exist")
        raise SystemExit(EXIT_CONFIG)
    return server_path


def _answers_in_time() -> bool:
    for _ in range(LAUNCH_TRIES):
        if daemon_client.is_running(timeout=0.5):
            return True
        time.sleep(LAUNCH_PAUSE_SECONDS)
    return False


def ensure_daemon_running() -> None:
    if daemon_client.is_running(timeout=1.0):
        return
    server_path = _server_path(
        "[config] daemon not running and [daemon] server_path is empty in "
        f"{configuration.config_path_default()} — set it to the absolute path of "
        "substrate-ui/server.py, or start the daemon manually."
    )
    _double_fork_daemon(server_path)
    if not _answers_in_time():
        console.print(
            "[config] daemon failed to start; try `python -m command_line daemon --foreground`"
        )
        raise SystemExit(EXIT_CONFIG)


@click.command(
    "daemon",
    help="Start the substrate daemon. Reads `[daemon] server_path` from "
    "`~/.substrate/config.toml` for the executable path. `--foreground` "
    "execs into the daemon process; without it, the CLI double-forks and "
    "exits after the child is up.",
)
@click.option("--foreground", is_flag=True, help="run the daemon in the foreground (blocks)")
def daemon(*, foreground: bool) -> None:
    server_path = _server_path(
        f"[config] [daemon] server_path not set in {configuration.config_path_default()}; "
        "set it to the absolute path of substrate-ui/server.py"
    )
    if foreground:
        _become_server(server_path)
    _double_fork_daemon(server_path)
    console.print(f"[daemon] launched {server_path}")
