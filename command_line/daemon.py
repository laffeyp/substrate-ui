# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `daemon` verb and the daemon's launch from the command line."""

from __future__ import annotations

import sys
from pathlib import Path

import click

from command_line import configuration, daemon_client
from command_line.console import EXIT_CONFIG, console


def _double_fork_daemon(server_path: str) -> None:
    import os as _os

    pid = _os.fork()
    if pid != 0:
        _os.waitpid(pid, 0)
        return
    _os.setsid()
    pid2 = _os.fork()
    if pid2 != 0:
        _os._exit(0)
    devnull = _os.open(_os.devnull, _os.O_RDWR)
    _os.dup2(devnull, 0)
    _os.dup2(devnull, 1)
    _os.dup2(devnull, 2)
    _os.execv(sys.executable, [sys.executable, server_path])  # noqa: S606 — the daemon replaces this process


def ensure_daemon_running() -> None:
    if daemon_client.is_running(timeout=1.0):
        return
    server_path = configuration.daemon_server_path()
    if not server_path:
        console.print(
            "[config] daemon not running and [daemon] server_path is empty in "
            f"{configuration.config_path_default()} — set it to the absolute path of "
            "substrate-ui/server.py, or start the daemon manually."
        )
        raise SystemExit(EXIT_CONFIG)
    if not Path(server_path).exists():
        console.print(f"[config] [daemon] server_path {server_path!r} does not exist")
        raise SystemExit(EXIT_CONFIG)
    _double_fork_daemon(server_path)
    import time as _time

    for _ in range(30):
        if daemon_client.is_running(timeout=0.5):
            return
        _time.sleep(0.1)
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
def daemon(foreground: bool) -> None:
    server_path = configuration.daemon_server_path()
    if not server_path:
        console.print(
            f"[config] [daemon] server_path not set in {configuration.config_path_default()}; "
            "set it to the absolute path of substrate-ui/server.py"
        )
        raise SystemExit(EXIT_CONFIG)
    if not Path(server_path).exists():
        console.print(f"[config] [daemon] server_path {server_path!r} does not exist")
        raise SystemExit(EXIT_CONFIG)
    if foreground:
        import os as _os

        _os.execv(sys.executable, [sys.executable, server_path])  # noqa: S606 — foreground daemon replaces the CLI
    _double_fork_daemon(server_path)
    console.print(f"[daemon] launched {server_path}")
