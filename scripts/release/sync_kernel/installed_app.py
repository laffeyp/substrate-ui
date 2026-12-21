# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The app a person has installed: its quit, its replacement, its start and the way back."""

from __future__ import annotations

import http.client
import os
import re
import time
from collections.abc import Callable
from pathlib import Path

from .app_bundle import AppIdentity
from .commands import Commands
from .exceptions import UpdateError
from .utils import require

QUIT_TIMEOUT = 60
START_TIMEOUT = 45
BOOT_LINE = " app boot ==="
QUIT_APP = """
ObjC.import("AppKit");
function run(argv) {
    const apps = ObjC.unwrap($.NSWorkspace.sharedWorkspace.runningApplications);
    for (const app of apps) {
        const url = app.bundleURL;
        if (!url.isNil() && ObjC.unwrap(url.URLByResolvingSymlinksInPath.path) === argv[0]) {
            if (!app.terminate) throw new Error("the selected application refused to quit");
        }
    }
}
"""


def processes_of(commands: Commands, bundle: Path) -> list[str]:
    prefix = f"{bundle}/Contents/"
    listing = commands.output_of("ps", "-axww", "-o", "command=", timeout=5).stdout
    return [row.lstrip() for row in listing.splitlines() if row.lstrip().startswith(prefix)]


def stop_app(commands: Commands, bundle: Path) -> None:
    deadline = time.monotonic() + QUIT_TIMEOUT
    if processes_of(commands, bundle):
        commands.run("osascript", "-l", "JavaScript", "-e", QUIT_APP, bundle, timeout=10)
    while processes_of(commands, bundle):
        require(time.monotonic() < deadline, f"app process remains after {QUIT_TIMEOUT}s: {bundle}")
        time.sleep(1)


def is_healthy(port: str) -> bool:
    connection = http.client.HTTPConnection("127.0.0.1", int(port), timeout=0.5)
    try:
        connection.request("GET", "/")
        return connection.getresponse().status == 200
    except (OSError, http.client.HTTPException):
        return False
    finally:
        connection.close()


class AppLog:
    def __init__(self, path: Path) -> None:
        self._path = path
        self._before = path.stat() if path.is_file() else None

    def text_since(self) -> str:
        if not self._path.is_file():
            return ""
        with self._path.open("rb") as stream:
            now = os.fstat(stream.fileno())
            before = self._before
            if before and (now.st_dev, now.st_ino) == (before.st_dev, before.st_ino):
                stream.seek(before.st_size)
            return stream.read().decode(errors="replace")


def port_of_last_boot(log: str, interpreter: Path) -> str | None:
    start = log.rfind(BOOT_LINE)
    if start < 0:
        return None
    boot = log[start:]
    ready = re.search(r"\[electron\] server up on http://127\.0\.0\.1:([0-9]+)\b", boot)
    if ready is None or f"[electron] spawning server: {interpreter} " not in boot:
        return None
    return ready[1]


def reopen_and_check(commands: Commands, bundle: Path, identity: AppIdentity) -> None:
    log = AppLog(Path.home() / "Library/Logs" / identity.product_name / "substrate.log")
    executable = str(bundle / "Contents/MacOS" / identity.executable_name)
    interpreter = bundle / "Contents/Resources/python/bin/python3"
    commands.run("open", "-g", bundle, timeout=10)
    deadline = time.monotonic() + START_TIMEOUT
    while time.monotonic() < deadline:
        port = port_of_last_boot(log.text_since(), interpreter)
        if port is not None and _is_running(commands, bundle, executable) and is_healthy(port):
            return
        time.sleep(0.25)
    raise UpdateError(f"reopened app did not become ready: {bundle}")


def _is_running(commands: Commands, bundle: Path, executable: str) -> bool:
    return any(
        process == executable or process.startswith(f"{executable} ")
        for process in processes_of(commands, bundle)
    )


class Replacement:
    def __init__(
        self,
        commands: Commands,
        identity: AppIdentity,
        installed: Path,
        incoming: Path,
        backup: Path,
    ) -> None:
        self._commands = commands
        self._identity = identity
        self._installed = installed
        self._incoming = incoming
        self._backup = backup
        self._incoming_folder = incoming.stat()

    def swap(self, verify: Callable[[Path], str], expected_hash: str) -> None:
        try:
            self._installed.rename(self._backup)
            self._incoming.rename(self._installed)
            require(
                verify(self._installed) == expected_hash, "installed candidate signature changed"
            )
            reopen_and_check(self._commands, self._installed, self._identity)
        except (Exception, KeyboardInterrupt) as failure:  # noqa: BLE001 — the original goes back
            self._put_back(failure)

    def _put_back(self, failure: BaseException) -> None:
        kept = f"{failure}; original kept at {self._installed}"
        try:
            self._restore()
        except (Exception, KeyboardInterrupt) as rollback:
            raise UpdateError(
                f"{failure}; rollback could not restore the original at {self._backup}: {rollback}"
            ) from rollback
        try:
            self._commands.run("open", "-g", self._installed, timeout=10)
        except (Exception, KeyboardInterrupt) as reopen:
            raise UpdateError(f"{kept}, reopen failed: {reopen}") from reopen
        raise UpdateError(f"{kept}; reopen requested") from failure

    def _restore(self) -> None:
        if not os.path.lexists(self._backup):
            return
        if os.path.lexists(self._installed):
            require(
                os.path.samestat(self._installed.stat(), self._incoming_folder),
                f"install path was recreated: {self._installed}",
            )
            stop_app(self._commands, self._installed)
            self._installed.rename(self._incoming)
        self._backup.rename(self._installed)
