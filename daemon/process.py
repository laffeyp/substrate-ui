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


# The soft open-file limit the daemon asks for at start. A process launchd starts has a soft
# limit of 256 (`launchctl limit maxfiles`); every connection a window host holds is one
# descriptor here, beside record files, blobs, model sockets and pty descriptors. 10240 is
# `OPEN_MAX` (`sys/syslimits.h`), the value `man setrlimit` on macOS names for `RLIMIT_NOFILE`:
# "Use `rlim_cur = min(OPEN_MAX, rlim_max)`". It is 82 times the 124 connections four windows
# of six streaming panes hold and 40 times the limit launchd gives. No wait in the daemon is
# bound by `FD_SETSIZE` (1024): the waits use `selectors.DefaultSelector`.
OPEN_FILE_LIMIT_CAP = 10240


def _kern_maxfilesperproc() -> int | None:
    """macOS's per-process ceiling on a soft open-file limit (`sysctl kern.maxfilesperproc`), or
    None where the system has no such name. `setrlimit(2)` on macOS fails with EINVAL above it."""
    if sys.platform != "darwin":
        return None
    import ctypes

    value = ctypes.c_int(0)
    size = ctypes.c_size_t(ctypes.sizeof(value))
    found = ctypes.CDLL(None).sysctlbyname(
        b"kern.maxfilesperproc", ctypes.byref(value), ctypes.byref(size), None, ctypes.c_size_t(0)
    )
    return value.value if found == 0 else None


def _raise_open_file_limit() -> str:
    """Raise the soft `RLIMIT_NOFILE` toward `OPEN_FILE_LIMIT_CAP`, never above the hard limit or
    `kern.maxfilesperproc` and never lowering it. Returns the line main logs: both limits, before
    and after. `setrlimit` raises `ValueError` for a soft limit above the hard limit; a hard limit
    of `RLIM_INFINITY` adds no ceiling."""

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
    # stdout is a pipe to Electron. Once Electron is gone, print()
    # raises BrokenPipeError; shutdown must not die on its own log line.
    try:
        print(msg, flush=True)
    except OSError:
        pass


def _shutdown_sequence(app: App, srv: BaseServer, uds_srv: BaseServer | None) -> None:
    """End sessions, then stop both servers. Must run off the thread that runs
    `srv.serve_forever()`: `shutdown()` "must be called while serve_forever() is running in a
    different thread otherwise it will deadlock" (Python docs). The signal handler runs on the
    main thread, which is the serving thread, so calling this inline from it deadlocked: the
    server stayed alive 31 s after SIGTERM with zero sessions, and Electron's 45 s SIGKILL
    ended every quit."""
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
            # A session not ended cleanly, for whatever reason, counts here.
            "failed": outcome["failed"] + outcome["busy"] + outcome["deferred"],
        },
    )
    TRACE.flush_loss()
    if uds_srv is not None:
        uds_srv.shutdown()
    srv.shutdown()  # returns once serve_forever() on the main thread exits


_SHUTDOWN_CLAIM_LOCK = threading.Lock()


def _claim_shutdown(app: App) -> bool:
    """True for the first caller only; a second SIGTERM, or SIGTERM racing the watchdog, is a
    no-op. Called from threads, never from the signal handler.

    The first claim arms a hard-exit timer. A sweep that wedges (a session whose interrupt
    hangs) would otherwise leave the backend alive and SIGTERM-deaf, because the
    `shutdown_started` flag the watchdog reads is already set. The timer calls os._exit(0)
    past the deadline whatever the sweep is stuck on, so the process cannot outlive its
    parent."""
    with _SHUTDOWN_CLAIM_LOCK:
        if app.shutdown_started.is_set():
            return False
        app.shutdown_started.set()
        _hard_exit = threading.Timer(SHUTDOWN_HARD_DEADLINE_S, os._exit, args=(0,))
        _hard_exit.daemon = True  # never blocks the clean path's own exit
        _hard_exit.start()
        return True


def install_sigterm_quit(app: App, srv: BaseServer, uds_srv: BaseServer | None) -> None:
    """Quit on SIGTERM: the handler writes a byte to a pipe; a waiter thread runs the quit."""
    # Self-pipe: the signal handler writes one byte and does nothing else. Python's signal docs
    # ("Signals and threads"): "Synchronization primitives such as threading.Lock should not be
    # used within signal handlers. Doing so can lead to unexpected deadlocks." A handler that
    # called Event.set() and Thread.start() deadlocked: the main thread parked in the handler's
    # lock wait, logged no "SIGTERM received" line, and Electron's 45 s SIGKILL ended the quit.
    # os.write takes no Python lock.
    _sig_r, _sig_w = os.pipe()
    os.set_blocking(_sig_w, False)

    def _sigterm_handler(_signum: int, _frame: Any) -> None:
        try:
            os.write(_sig_w, b"T")
        except OSError:
            pass  # pipe full: a byte is already waiting

    def _shutdown_waiter() -> None:
        os.read(_sig_r, 1)  # blocks until the handler writes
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
        return True  # exists, owned by someone else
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
            # _say swallows the BrokenPipeError a print raises when its reader, Electron, has
            # died; unhandled, it would end this thread before shutdown and leave an orphaned
            # backend holding the port and ~/.substrate. The shutdown sequence stops the
            # servers, so this thread finishes with os._exit(0).
            _say(
                f"parent process died (was {parent_pid_at_start}, now reparented to init); shutting down"
            )
            if not _claim_shutdown(app):
                return
            try:
                _shutdown_sequence(app, srv, uds_srv)  # this thread is not the serving thread
                try:
                    uds_path.unlink()
                except FileNotFoundError:
                    pass
            finally:
                os._exit(0)


def start_parent_watchdog(
    app: App, srv: BaseServer, uds_srv: BaseServer | None, uds_path: Path
) -> None:
    """Start the thread that quits when the parent process or the app is gone."""
    # Parent-death watchdog. Electron's main process normally SIGTERMs this process through the
    # process group. When Electron is hard-terminated (Playwright's _electron.launch plus
    # app.close(), for example), no SIGTERM arrives and the process would orphan, holding its
    # port. The watchdog thread polls getppid() and starts shutdown once the process re-parents
    # to init (pid 1).
    parent_pid_at_start = os.getppid()
    # It also watches the app, not only the direct parent. In source mode the chain is
    # Electron -> `uv run` -> python; when Electron dies, `uv` lives on and ppid never changes.
    # electron/main.ts passes its own pid as SUBSTRATE_PARENT_PID.
    try:
        app_pid = int(os.environ.get("SUBSTRATE_PARENT_PID", "") or 0) or None
    except ValueError:
        app_pid = None
    threading.Thread(
        target=_ppid_watchdog,
        args=(app, srv, uds_srv, uds_path, parent_pid_at_start, app_pid),
        daemon=True,
    ).start()
