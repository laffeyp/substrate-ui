# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Signing in to a driver: its login command in a terminal, and whether it is signed in."""

from __future__ import annotations

import contextlib
import os
import pty
import signal
import subprocess
import threading
import uuid
from collections.abc import Callable, Iterator
from typing import Any

import msgspec
from msgspec import Struct

from backend import waits
from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS

_CLI_PTY_MAX_BUFFER = 512 * 1024
_CLI_PTY_LINGER_S = 60.0
_WAIT_FOR_OUTPUT_S = 0.2
_READ_BYTES = 4096
_LAST_READ_BYTES = 65536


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
        probe = subprocess.run(
            driver.status_command, capture_output=True, text=True, timeout=timeout
        )
    except subprocess.TimeoutExpired:
        return {"authed": False, "raw": "", "detail": "status probe timed out"}
    except FileNotFoundError:
        return {"authed": False, "raw": "", "detail": "cli binary not found"}
    combined = (probe.stdout + probe.stderr).strip()
    is_signed_in = _IS_SIGNED_IN.get(cli_name)
    if is_signed_in is None:
        return {"authed": None, "raw": combined, "detail": "no parser"}
    return {"authed": is_signed_in(probe.stdout, combined), "raw": combined}


def _login_command(cli_name: str) -> tuple[str, ...]:
    driver = KNOWN_CLI_ADAPTERS.get(cli_name)
    if driver is None:
        raise ValueError(f"unknown cli {cli_name!r}")
    if not driver.login_command:
        raise ValueError(f"cli {cli_name!r} has no login_command")
    if not isinstance(driver.login_command, tuple):
        raise TypeError(f"cli {cli_name!r}: login_command must be an argv list")
    return driver.login_command


class SignInOutput(Struct, frozen=True):
    data: bytes
    ended: bool
    exit_code: int | None


class SignIn:
    def __init__(self, cli_name: str) -> None:
        command = _login_command(cli_name)
        self.cli_name = cli_name
        self._lock = threading.Lock()
        self._output = bytearray()
        self._ended = False
        self._exit_code: int | None = None
        self._terminal, command_side = pty.openpty()
        os.set_blocking(self._terminal, False)
        self._process = subprocess.Popen(
            command,
            stdin=command_side,
            stdout=command_side,
            stderr=command_side,
            env={**os.environ, **_LOGIN_ENVIRONMENT.get(cli_name, {})},
            start_new_session=True,
        )
        os.close(command_side)

    def output_after(self, count: int) -> SignInOutput:
        with self._lock:
            return SignInOutput(bytes(self._output[count:]), self._ended, self._exit_code)

    def write(self, data: bytes) -> bool:
        with self._lock:
            if self._ended:
                return False
        try:
            os.write(self._terminal, data)
        except OSError:
            return False
        return True

    def stop(self) -> None:
        if self._process.poll() is not None:
            return
        try:
            os.killpg(os.getpgid(self._process.pid), signal.SIGTERM)
        except OSError:
            with contextlib.suppress(OSError):
                self._process.terminate()

    def keep_output_to_its_end(self) -> None:
        with contextlib.suppress(OSError, ValueError):
            self._keep_output()
        exit_code = self._process.wait()
        with self._lock:
            self._ended = True
            self._exit_code = exit_code
        with contextlib.suppress(OSError):
            os.close(self._terminal)

    def _keep_output(self) -> None:
        while True:
            if waits.readable_within(self._terminal, _WAIT_FOR_OUTPUT_S):
                chunk = self._read(_READ_BYTES)
                if not chunk:
                    return
                with self._lock:
                    self._output += chunk
                    del self._output[:-_CLI_PTY_MAX_BUFFER]
            if self._process.poll() is not None:
                rest = self._read(_LAST_READ_BYTES)
                with self._lock:
                    self._output += rest
                return

    def _read(self, most: int) -> bytes:
        try:
            return os.read(self._terminal, most)
        except OSError:
            return b""


class SignIns:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._kept: dict[str, SignIn] = {}

    def __iter__(self) -> Iterator[str]:
        with self._lock:
            return iter(list(self._kept))

    def start(self, cli_name: str) -> str:
        sign_in = SignIn(cli_name)
        sign_in_id = uuid.uuid4().hex
        with self._lock:
            self._kept[sign_in_id] = sign_in
        threading.Thread(
            target=self._follow,
            args=(sign_in_id, sign_in),
            daemon=True,
            name=f"cli-pty-{sign_in_id}",
        ).start()
        return sign_in_id

    def find(self, cli_name: str, sign_in_id: str) -> SignIn | None:
        with self._lock:
            sign_in = self._kept.get(sign_in_id)
        return sign_in if sign_in is not None and sign_in.cli_name == cli_name else None

    def close(self, sign_in_id: str) -> bool:
        sign_in = self._forget(sign_in_id)
        if sign_in is None:
            return False
        sign_in.stop()
        return True

    def _follow(self, sign_in_id: str, sign_in: SignIn) -> None:
        sign_in.keep_output_to_its_end()
        forget_later = threading.Timer(_CLI_PTY_LINGER_S, self._forget, (sign_in_id,))
        forget_later.daemon = True
        forget_later.start()

    def _forget(self, sign_in_id: str) -> SignIn | None:
        with self._lock:
            return self._kept.pop(sign_in_id, None)
