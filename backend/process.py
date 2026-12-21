# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The server's process: its open-file limit, and its quit on SIGTERM or the app's death."""

from __future__ import annotations

import ctypes
import os
import resource
import signal
import sys
import threading
import time
from collections.abc import Sequence
from pathlib import Path
from socketserver import BaseServer
from types import FrameType

from backend.application_services.shutdown import ProgramStop
from backend.trace import TRACE
from signals_gen import Signal

OPEN_FILE_LIMIT_CAP = 10240
SHUTDOWN_HARD_DEADLINE_S = 40.0
_PER_SESSION_SECONDS = 10.0


def _kern_maxfilesperproc() -> int | None:
    if sys.platform != "darwin":
        return None
    value = ctypes.c_int(0)
    size = ctypes.c_size_t(ctypes.sizeof(value))
    found = ctypes.CDLL(None).sysctlbyname(
        b"kern.maxfilesperproc", ctypes.byref(value), ctypes.byref(size), None, ctypes.c_size_t(0)
    )
    return value.value if found == 0 else None


def _limit_text(limit: int) -> str:
    return "unlimited" if limit == resource.RLIM_INFINITY else str(limit)


def _limit_to_ask_for(hard: int, per_process: int | None) -> int:
    ceilings = [OPEN_FILE_LIMIT_CAP]
    if hard != resource.RLIM_INFINITY:
        ceilings.append(hard)
    if per_process is not None:
        ceilings.append(per_process)
    return min(ceilings)


def raise_open_file_limit() -> str:
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    per_process = _kern_maxfilesperproc()
    target = _limit_to_ask_for(hard, per_process)
    seen = (
        f"hard {_limit_text(hard)}, kern.maxfilesperproc "
        f"{_limit_text(per_process) if per_process is not None else 'n/a'}, "
        f"cap {OPEN_FILE_LIMIT_CAP}"
    )
    if soft == resource.RLIM_INFINITY or soft >= target:
        return f"open-file limit: soft {_limit_text(soft)}, unchanged ({seen})"
    try:
        resource.setrlimit(resource.RLIMIT_NOFILE, (target, hard))
    except (ValueError, OSError) as error:
        return f"open-file limit: soft {soft}, raise to {target} failed: {error} ({seen})"
    after, _ = resource.getrlimit(resource.RLIMIT_NOFILE)
    return f"open-file limit: soft {soft} -> {after} ({seen})"


def app_process_id() -> int | None:
    try:
        return int(os.environ.get("SUBSTRATE_PARENT_PID", "") or 0) or None
    except ValueError:
        return None


def app_alive(app_pid: int | None) -> bool:
    if app_pid is None:
        return True
    try:
        os.kill(app_pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _say(text: str) -> None:
    try:
        print(text, flush=True)
    except OSError:
        pass


class ServerQuit:
    def __init__(self, program_stop: ProgramStop, servers: Sequence[BaseServer]) -> None:
        self._program_stop = program_stop
        self._servers = servers

    def on_sigterm(self) -> None:
        reading_end, writing_end = os.pipe()
        os.set_blocking(writing_end, False)

        def sigterm_handler(_number: int, _frame: FrameType | None) -> None:
            try:
                os.write(writing_end, b"T")
            except OSError:
                pass

        def shutdown_waiter() -> None:
            os.read(reading_end, 1)
            if self._claim_shutdown():
                self._shutdown_sequence()

        threading.Thread(target=shutdown_waiter, name="shutdown-waiter", daemon=True).start()
        signal.signal(signal.SIGTERM, sigterm_handler)

    def on_app_death(self, socket_path: Path) -> None:
        threading.Thread(
            target=self._ppid_watchdog,
            args=(socket_path, os.getppid(), app_process_id()),
            daemon=True,
        ).start()

    def _ppid_watchdog(
        self, socket_path: Path, parent_pid_at_start: int, app_pid: int | None
    ) -> None:
        while not self._program_stop.is_stopping():
            time.sleep(1)
            parent_pid = os.getppid()
            is_reparented = parent_pid != parent_pid_at_start and parent_pid == 1
            if is_reparented or not app_alive(app_pid):
                self._quit_with_the_app(socket_path, parent_pid_at_start)
                return

    def _quit_with_the_app(self, socket_path: Path, parent_pid_at_start: int) -> None:
        _say(
            f"parent process died (was {parent_pid_at_start}, now reparented to init); shutting down"
        )
        if not self._claim_shutdown():
            return
        try:
            self._shutdown_sequence()
            socket_path.unlink(missing_ok=True)
        finally:
            os._exit(0)

    def _claim_shutdown(self) -> bool:
        if not self._program_stop.begin_stopping():
            return False
        hard_exit = threading.Timer(SHUTDOWN_HARD_DEADLINE_S, os._exit, args=(0,))
        hard_exit.daemon = True
        hard_exit.start()
        return True

    def _shutdown_sequence(self) -> None:
        _say("SIGTERM received; ending sessions cleanly...")
        counts = self._program_stop.end_all_runs(per_session_timeout=_PER_SESSION_SECONDS)
        _say(
            f"shutdown: ended={counts.ended} "
            f"skipped_fresh={counts.skipped_fresh} "
            f"skipped_ended={counts.skipped_ended} "
            f"failed={counts.failed} busy={counts.busy} deferred={counts.deferred}"
        )
        TRACE.emit(
            Signal.SERVER_STOPPED,
            {
                "ended": counts.ended,
                "skipped": counts.skipped_fresh + counts.skipped_ended,
                "failed": counts.failed + counts.busy + counts.deferred,
            },
        )
        TRACE.flush_loss()
        for server in self._servers:
            server.shutdown()
