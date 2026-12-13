# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The daemon process: its open-file limit, and its quit on SIGTERM or the app's death."""

from __future__ import annotations

import os
import resource
import signal
import sys
import threading
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any
from socketserver import BaseServer

from signals_gen import Signal
from daemon.sessions.lifecycle import SHUTDOWN_HARD_DEADLINE_S, shutdown_all_sessions
from daemon.trace import TRACE

if TYPE_CHECKING:
    from daemon.app_state import App


OPEN_FILE_LIMIT_CAP = 10240


def _kern_maxfilesperproc() -> int | None:
    if sys.platform != "darwin":
        return None
    import ctypes

    value = ctypes.c_int(0)
    size = ctypes.c_size_t(ctypes.sizeof(value))
    found = ctypes.CDLL(None).sysctlbyname(
        b"kern.maxfilesperproc", ctypes.byref(value), ctypes.byref(size), None, ctypes.c_size_t(0)
    )
    return value.value if found == 0 else None


def raise_open_file_limit() -> str:

    def show(limit: int) -> str:
        return "unlimited" if limit == resource.RLIM_INFINITY else str(limit)

    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    per_proc = _kern_maxfilesperproc()
    ceilings = [OPEN_FILE_LIMIT_CAP]
    if hard != resource.RLIM_INFINITY:
        ceilings.append(hard)
    if per_proc is not None:
        ceilings.append(per_proc)
    target = min(ceilings)
    seen = (
        f"hard {show(hard)}, kern.maxfilesperproc "
        f"{show(per_proc) if per_proc is not None else 'n/a'}, cap {OPEN_FILE_LIMIT_CAP}"
    )
    if soft == resource.RLIM_INFINITY or soft >= target:
        return f"open-file limit: soft {show(soft)}, unchanged ({seen})"
    try:
        resource.setrlimit(resource.RLIMIT_NOFILE, (target, hard))
    except (ValueError, OSError) as exc:
        return f"open-file limit: soft {soft}, raise to {target} failed: {exc} ({seen})"
    after, _ = resource.getrlimit(resource.RLIMIT_NOFILE)
    return f"open-file limit: soft {soft} -> {after} ({seen})"


def _say(msg: str) -> None:
    try:
        print(msg, flush=True)
    except OSError:
        pass


def _shutdown_sequence(app: App, srv: BaseServer, uds_srv: BaseServer | None) -> None:
    _say("SIGTERM received; ending sessions cleanly...")
    outcome = shutdown_all_sessions(app, per_session_timeout=10.0)
    _say(
        f"shutdown: ended={outcome['ended']} "
        f"skipped_fresh={outcome['skipped_fresh']} "
        f"skipped_ended={outcome['skipped_ended']} "
        f"failed={outcome['failed']} busy={outcome['busy']} deferred={outcome['deferred']}"
    )
    TRACE.emit(
        Signal.SERVER_STOPPED,
        {
            "ended": outcome["ended"],
            "skipped": outcome["skipped_fresh"] + outcome["skipped_ended"],
            "failed": outcome["failed"] + outcome["busy"] + outcome["deferred"],
        },
    )
    TRACE.flush_loss()
    if uds_srv is not None:
        uds_srv.shutdown()
    srv.shutdown()


_SHUTDOWN_CLAIM_LOCK = threading.Lock()


def _claim_shutdown(app: App) -> bool:
    with _SHUTDOWN_CLAIM_LOCK:
        if app.shutdown_started.is_set():
            return False
        app.shutdown_started.set()
        _hard_exit = threading.Timer(SHUTDOWN_HARD_DEADLINE_S, os._exit, args=(0,))
        _hard_exit.daemon = True
        _hard_exit.start()
        return True


def install_sigterm_quit(app: App, srv: BaseServer, uds_srv: BaseServer | None) -> None:
    _sig_r, _sig_w = os.pipe()
    os.set_blocking(_sig_w, False)

    def _sigterm_handler(_signum: int, _frame: Any) -> None:
        try:
            os.write(_sig_w, b"T")
        except OSError:
            pass

    def _shutdown_waiter() -> None:
        os.read(_sig_r, 1)
        if _claim_shutdown(app):
            _shutdown_sequence(app, srv, uds_srv)

    threading.Thread(target=_shutdown_waiter, name="shutdown-waiter", daemon=True).start()
    signal.signal(signal.SIGTERM, _sigterm_handler)


def _app_alive(app_pid: int | None) -> bool:
    if app_pid is None:
        return True
    try:
        os.kill(app_pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def _ppid_watchdog(
    app: App,
    srv: BaseServer,
    uds_srv: BaseServer | None,
    uds_path: Path,
    parent_pid_at_start: int,
    app_pid: int | None,
) -> None:
    while not app.shutdown_started.is_set():
        time.sleep(1)
        ppid = os.getppid()
        if not _app_alive(app_pid) or (ppid != parent_pid_at_start and ppid == 1):
            _say(
                f"parent process died (was {parent_pid_at_start}, now reparented to init); shutting down"
            )
            if not _claim_shutdown(app):
                return
            try:
                _shutdown_sequence(app, srv, uds_srv)
                try:
                    uds_path.unlink()
                except FileNotFoundError:
                    pass
            finally:
                os._exit(0)


def start_parent_watchdog(
    app: App, srv: BaseServer, uds_srv: BaseServer | None, uds_path: Path
) -> None:
    parent_pid_at_start = os.getppid()
    try:
        app_pid = int(os.environ.get("SUBSTRATE_PARENT_PID", "") or 0) or None
    except ValueError:
        app_pid = None
    threading.Thread(
        target=_ppid_watchdog,
        args=(app, srv, uds_srv, uds_path, parent_pid_at_start, app_pid),
        daemon=True,
    ).start()
