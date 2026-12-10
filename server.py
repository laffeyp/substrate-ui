#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""substrate-ui daemon: the HTTP server the UI reads and drives sessions through.

Serves the substrate read API as JSON: `read_record`, the projections (`run_graph`,
`topology_graph`, `narration_summary`, `narrate`) and provenance (`explain_producer` /
`trace_ancestry`). It also serves the session, file, task, run and MCP endpoints, over a TCP
listener and a Unix-socket listener. The UI reads a record through this server and does not
re-implement the runtime.

Reads go through `substrate.api`. The bundled-topology registry is imported only to enumerate the
demo records (`record_path` / `names`); it is not on the read path and is not needed when the
server points at a live `runs/` dir. The server uses the stdlib `http.server` and `msgspec`, which
substrate ships. The records it serves are the generated `runs/*.record` and the bundled CI
records; a live `attach()` source goes through the same read code.

Run (from the substrate venv so `substrate` imports):
    cd substrate && uv run python ../substrate-ui/server.py
Then open http://127.0.0.1:8765/ .
"""

from __future__ import annotations

import errno
import os
import resource
import signal
import socket
import sys
import threading
import time
import socketserver
from http.server import ThreadingHTTPServer
from pathlib import Path
from typing import Any

from signals_gen import (
    Signal,
    TraceOpenedProcess,
)
from substrate_boundary import api
from substrate_boundary import bundled

from substrate_boundary import (
    SessionStatus,
    release_python_home,
)
from daemon.app_state import App
from daemon.handler import Handler
from daemon.paths import WEB
from daemon.sessions.lifecycle import (
    SHUTDOWN_HARD_DEADLINE_S,
    load_daemon_config,
    shutdown_all_sessions,
)
from daemon.trace import TRACE, install_fault_hooks
from substrate_boundary import daemon_client as _substrate_daemon_client


class _NamesRefusedAccepts(socketserver.TCPServer):
    """A listener that logs one line when `accept()` fails with EMFILE or ENFILE.

    `socketserver` swallows an `OSError` from `accept()`, so a daemon at its open-file limit drops
    connections silently. The accept loop is level-triggered and fails again at once, so the line
    (errno and soft limit) is written once per run of failures, until an accept succeeds. The
    exception is re-raised for `socketserver` to handle."""

    def __init__(self, *args: Any, **kwargs: Any) -> None:
        self._refusing = False
        super().__init__(*args, **kwargs)

    def get_request(self) -> tuple[Any, Any]:
        try:
            request = super().get_request()
        except OSError as exc:
            if exc.errno in (errno.EMFILE, errno.ENFILE) and not self._refusing:
                self._refusing = True
                soft = resource.getrlimit(resource.RLIMIT_NOFILE)[0]
                print(
                    f"accept refused: {errno.errorcode[exc.errno]} ({exc.strerror}); "
                    f"open-file limit soft {'unlimited' if soft == resource.RLIM_INFINITY else soft}",
                    flush=True,
                )
            raise
        self._refusing = False
        return request


class _UnixHTTPServer(_NamesRefusedAccepts, socketserver.ThreadingUnixStreamServer):
    """ThreadingHTTPServer over a Unix socket.

    `BaseHTTPRequestHandler` reads `server_name` and `server_port`, which a Unix socket lacks;
    they are set here so the handler runs unchanged. Threads are daemon so shutdown does not wait.
    """

    daemon_threads = True
    # A client that opens more connections than the backlog before the accept loop drains them
    # has the rest refused (ECONNREFUSED); socketserver's default backlog is 5.
    request_queue_size = socket.SOMAXCONN

    def __init__(self, socket_path: str, app: App) -> None:
        super().__init__(socket_path, Handler)
        self.server_name = "localhost"
        self.server_port = 0
        self.app = app


class AppHTTPServer(_NamesRefusedAccepts, ThreadingHTTPServer):
    """The TCP listener; carries the App its handlers read."""

    request_queue_size = socket.SOMAXCONN  # as `_UnixHTTPServer`: the default of 5 refuses bursts

    def __init__(self, address: tuple[str, int], app: App) -> None:
        super().__init__(address, Handler)
        self.app = app
        app.mcp_base = f"http://127.0.0.1:{self.server_address[1]}"


# The default address is the one the CLI's TCP fallback dials (SUBSTRATE_DAEMON_HOST /
# SUBSTRATE_DAEMON_PORT, 127.0.0.1:8765), read from the kernel's daemon client so the two cannot
# drift. main() reads --host / --port and overrides these before binding; --port 0 asks the OS
# for an ephemeral port that the readback line prints for Electron.
HOST, PORT = _substrate_daemon_client.tcp_host_port()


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


def main() -> None:
    global HOST, PORT
    open_file_limit = _raise_open_file_limit()
    # This interpreter found its home at startup; the processes the server starts (a session's
    # bash, a run's checks, a CLI driver) get the user's environment, not the bundle's.
    release_python_home()
    install_fault_hooks()
    # --port and --host flags. --port 0 binds an ephemeral port; the readback line printed
    # before serve_forever is what Electron (electron/main.ts) matches to learn the bound port.
    # The defaults are the module-level HOST and PORT.
    import argparse

    parser = argparse.ArgumentParser(description="substrate-ui HTTP server")
    parser.add_argument("--host", default=HOST, help="bind host (default: %(default)s)")
    parser.add_argument(
        "--port", type=int, default=PORT, help="bind port; 0 = ephemeral (default: %(default)s)"
    )
    args = parser.parse_args()
    HOST = args.host
    PORT = args.port
    # In packaged mode WEB is served from the read-only .app bundle. The mkdir is a no-op when
    # `web/dist/` exists (electron-builder unpacks it) and would raise EPERM otherwise; the guard
    # keeps a stale build from crashing boot.
    try:
        WEB.mkdir(exist_ok=True)
    except OSError:
        pass
    cfg = load_daemon_config()
    # The composition root: the one App every handler on both listeners reads.
    app = App()
    registry = app.install_registry(
        turn_queue_cap=int(cfg["turn_queue_cap"]),
        # The scan runs once, on the background thread below. The constructor's default scan
        # would run on this thread and delay the port readback.
        auto_boot=False,
    )
    # Load the application catalog: the `substrate/topologies/applications/*.manifest.toml`
    # files that parse. `on_error="skip"` logs a malformed manifest and skips it, so one bad file
    # does not kill the daemon; a fresh install has none. Served by `GET /api/applications`.
    from substrate_boundary import load_manifests

    app.applications = load_manifests(on_error="skip")
    # The boot scan rebuilds the in-memory SessionRegistry from the session manifests in
    # ~/.substrate/sessions/*/manifest.json. It checks each record's true status (hot segment:
    # interrupted; RunFinalised: ended; otherwise parked) and rewrites manifests whose stored
    # status disagrees. It runs in the background: it walks about 4k session dirs, tailing each
    # record log, and run inline it delayed the port readback by 5-15 s and kept Electron from
    # painting. It publishes each session under the registry's manifest lock as a
    # compare-and-set, so a request landing mid-scan sees the sessions published so far and a
    # session the request changes is never overwritten by the scan. /api/session returns a
    # partial list until the scan completes; the client's Records view reloads on demand.
    summary = (
        f"substrate-ui read-API server on http://{HOST}:{PORT}  "
        f"(records: {', '.join(bundled.names())}; sessions: scanning in background)"
    )

    def _run_boot_scan() -> None:
        started = time.monotonic()
        skipped = registry.boot_scan()
        manifests = registry.list_all()
        elapsed = time.monotonic() - started
        note = (
            f"boot_scan: {len(manifests)} manifest(s) in {elapsed:.2f}s — "
            f"{sum(1 for m in manifests if m.status == SessionStatus.PARKED)} parked, "
            f"{sum(1 for m in manifests if m.status == SessionStatus.INTERRUPTED)} interrupted, "
            f"{sum(1 for m in manifests if m.status == SessionStatus.ENDED)} ended"
        )
        if skipped:
            note += f"; SKIPPED {len(skipped)} unparseable manifest(s): {', '.join(skipped[:5])}"
            if len(skipped) > 5:
                note += f" ... (+{len(skipped) - 5} more)"
        print(note, flush=True)
        TRACE.emit(
            Signal.STORE_SCANNED,
            {
                "sessions_found": len(manifests),
                "parked": sum(1 for m in manifests if m.status == SessionStatus.PARKED),
                "interrupted": sum(1 for m in manifests if m.status == SessionStatus.INTERRUPTED),
                "ended": sum(1 for m in manifests if m.status == SessionStatus.ENDED),
                "skipped": len(skipped),
                "duration_ms": int(elapsed * 1000),
            },
        )

    # Bind a UDS listener beside the TCP one; both share `Handler`, and the CLI tries the socket
    # first. The path is `~/.substrate/daemon.sock` unless `SUBSTRATE_DAEMON_SOCK` overrides it
    # (tests pass a tmp path).
    uds_path = Path(
        os.environ.get("SUBSTRATE_DAEMON_SOCK", str(api.substrate_home() / "daemon.sock"))
    )
    uds_path.parent.mkdir(parents=True, exist_ok=True)
    # Stale socket file from a crashed prior daemon: unlink so bind can succeed.
    try:
        uds_path.unlink()
    except FileNotFoundError:
        pass
    # A Unix socket path is limited to sizeof(sun_path) bytes (104 on macOS, 108 on Linux;
    # unix(4)/unix(7)); a longer one makes bind raise `OSError: AF_UNIX path too long`. The socket
    # is the CLI's preferred transport, not the only one: without it the daemon serves TCP.
    uds_srv: _UnixHTTPServer | None
    try:
        uds_srv = _UnixHTTPServer(str(uds_path), app)
        summary += f"; UDS at {uds_path}"
    except OSError as exc:
        uds_srv = None
        summary += f"; UDS unavailable ({exc}; {len(str(uds_path))}-byte path), TCP only"
    srv = AppHTTPServer((HOST, PORT), app)
    # Bound-port readback for the Electron main process: ThreadingHTTPServer((HOST, 0), ...) picks
    # an ephemeral port, which lives on srv.server_address. It is printed as the first stdout
    # line, flushed, so electron/main.ts matches /^substrate-ui port=(\d+)$/ before any other
    # output. PORT is refreshed so the summary line prints the real value.
    PORT = srv.server_address[1]
    print(f"substrate-ui port={PORT}", flush=True)
    summary = summary.replace(f"http://{HOST}:{args.port}", f"http://{HOST}:{PORT}", 1)
    print(summary)
    print(open_file_limit, flush=True)
    # The server's first record, written before either listener serves; the store's counts
    # follow in STORE_SCANNED when the background scan ends.
    TRACE.emit(Signal.SERVER_STARTED, {"port": PORT})
    TRACE.emit(Signal.TRACE_OPENED, {"process": TraceOpenedProcess.SERVER})
    if uds_srv is not None:
        threading.Thread(target=uds_srv.serve_forever, daemon=True).start()
    threading.Thread(target=_run_boot_scan, daemon=True, name="boot_scan").start()

    def _say(msg: str) -> None:
        # stdout is a pipe to Electron. Once Electron is gone, print()
        # raises BrokenPipeError; shutdown must not die on its own log line.
        try:
            print(msg, flush=True)
        except OSError:
            pass

    def _shutdown_sequence() -> None:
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

    _SHUTDOWN_HARD_DEADLINE_S = SHUTDOWN_HARD_DEADLINE_S
    _shutdown_claim_lock = threading.Lock()

    def _claim_shutdown() -> bool:
        """True for the first caller only; a second SIGTERM, or SIGTERM racing the watchdog, is a
        no-op. Called from threads, never from the signal handler.

        The first claim arms a hard-exit timer. A sweep that wedges (a session whose interrupt
        hangs) would otherwise leave the backend alive and SIGTERM-deaf, because the
        `shutdown_started` flag the watchdog reads is already set. The timer calls os._exit(0)
        past the deadline whatever the sweep is stuck on, so the process cannot outlive its
        parent."""
        with _shutdown_claim_lock:
            if app.shutdown_started.is_set():
                return False
            app.shutdown_started.set()
            _hard_exit = threading.Timer(_SHUTDOWN_HARD_DEADLINE_S, os._exit, args=(0,))
            _hard_exit.daemon = True  # never blocks the clean path's own exit
            _hard_exit.start()
            return True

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
        if _claim_shutdown():
            _shutdown_sequence()

    threading.Thread(target=_shutdown_waiter, name="shutdown-waiter", daemon=True).start()
    signal.signal(signal.SIGTERM, _sigterm_handler)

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

    def _app_alive() -> bool:
        if app_pid is None:
            return True
        try:
            os.kill(app_pid, 0)
        except ProcessLookupError:
            return False
        except PermissionError:
            return True  # exists, owned by someone else
        return True

    def _ppid_watchdog() -> None:
        while not app.shutdown_started.is_set():
            time.sleep(1)
            ppid = os.getppid()
            if not _app_alive() or (ppid != parent_pid_at_start and ppid == 1):
                # _say swallows the BrokenPipeError a print raises when its reader, Electron, has
                # died; unhandled, it would end this thread before shutdown and leave an orphaned
                # backend holding the port and ~/.substrate. The shutdown sequence stops the
                # servers, so this thread finishes with os._exit(0).
                _say(
                    f"parent process died (was {parent_pid_at_start}, now reparented to init); shutting down"
                )
                if not _claim_shutdown():
                    return
                try:
                    _shutdown_sequence()  # this thread is not the serving thread
                    try:
                        uds_path.unlink()
                    except FileNotFoundError:
                        pass
                finally:
                    os._exit(0)

    threading.Thread(target=_ppid_watchdog, daemon=True).start()

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        if uds_srv is not None:
            uds_srv.shutdown()
    finally:
        # Reached when the shutdown thread's srv.shutdown() stops the loop,
        # or on Ctrl-C. Remove the socket so the next daemon binds cleanly.
        try:
            uds_path.unlink()
        except FileNotFoundError:
            pass


if __name__ == "__main__":
    main()
