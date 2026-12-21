#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""substrate-ui daemon: the HTTP server the UI reads and drives sessions through.

Serves the substrate read API as JSON: `read_record`, the projections (`run_graph`,
`topology_graph`, `narration_summary`, `narrate`) and provenance (`explain_producer` /
`trace_ancestry`). It also serves the session, file, task, run and MCP endpoints, over a TCP
listener and a Unix-socket listener. The UI reads a record through this server and does not
re-implement the runtime.

Reads go through substrate's public names. The server uses the stdlib `http.server` and `msgspec`,
which substrate ships. The records it serves are the generated `runs/*.record` and the session
records; a live `attach()` source goes through the same read code. It lists its own work only: the
records under `runs/` and the applications of its catalog.

Run, from the root of substrate-ui:
    uv run --project . python server.py
Then open http://127.0.0.1:8765/ .
"""

from __future__ import annotations

import argparse
import atexit
import contextlib
import fcntl
import os
import socket
import threading
import time
from collections import Counter
from pathlib import Path

from signals_gen import (
    Signal,
    TraceOpenedProcess,
)
from substrate import substrate_home

from substrate_command_line.interpreter import release_python_home
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from backend.app_state import App
from backend.listeners import AppHTTPServer, UnixHTTPServer
from backend.paths import WEB
from backend.process import (
    SHUTDOWN_HARD_DEADLINE_S,
    ServerQuit,
    app_alive,
    app_process_id,
    raise_open_file_limit,
)
from backend.sessions.lifecycle import (
    load_daemon_config,
)
from backend.trace import TRACE, install_fault_hooks
from command_line import daemon_client as _substrate_daemon_client


HOST, PORT = _substrate_daemon_client.tcp_host_port()


LAST_SERVER_STOP_SECONDS = SHUTDOWN_HARD_DEADLINE_S + 5.0


def _owning_app(store: Path) -> int | None:
    try:
        return int((store / "daemon.app").read_text())
    except (OSError, ValueError):
        return None


def _lock(descriptor: int) -> bool:
    try:
        fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        return False
    return True


def _claim_store(store: Path) -> None:
    store.mkdir(parents=True, exist_ok=True)
    descriptor = os.open(store, os.O_RDONLY | os.O_DIRECTORY)
    atexit.register(os.close, descriptor)
    deadline = time.monotonic() + LAST_SERVER_STOP_SECONDS
    waiting = False
    while not _lock(descriptor):
        if app_alive(_owning_app(store)) or time.monotonic() > deadline:
            raise SystemExit(f"another daemon already owns the store at {store}")
        if not waiting:
            waiting = True
            print("substrate-ui waiting for the last server to stop", flush=True)
        time.sleep(0.05)
    (store / "daemon.app").write_text(str(app_process_id() or ""))


def _check_socket(store: Path, path: Path, *, reclaim: bool) -> None:
    if not path.exists():
        return
    if not path.is_socket():
        raise SystemExit(f"cannot start daemon for {store}: {path} is not a socket")
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as connection:
        connection.settimeout(1)
        try:
            connection.connect(str(path))
        except FileNotFoundError:
            return
        except ConnectionRefusedError:
            if reclaim:
                path.unlink(missing_ok=True)
            return
        except OSError as error:
            raise SystemExit(f"cannot verify daemon socket {path} for {store}: {error}") from None
    raise SystemExit(f"another daemon already answers on {path} for store {store}")


def _arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="substrate-ui HTTP server")
    parser.add_argument("--host", default=HOST, help="bind host (default: %(default)s)")
    parser.add_argument(
        "--port", type=int, default=PORT, help="bind port; 0 = ephemeral (default: %(default)s)"
    )
    return parser.parse_args()


def _free_socket_path(store: Path) -> Path:
    default_socket = store / "daemon.sock"
    socket_path = Path(os.environ.get("SUBSTRATE_DAEMON_SOCK", str(default_socket)))
    if socket_path != default_socket:
        _check_socket(store, default_socket, reclaim=False)
    _check_socket(store, socket_path, reclaim=True)
    socket_path.parent.mkdir(parents=True, exist_ok=True)
    return socket_path


def _listen_on_socket(socket_path: Path, app: App) -> tuple[UnixHTTPServer | None, str]:
    try:
        return UnixHTTPServer(str(socket_path), app), f"UDS at {socket_path}"
    except OSError as error:
        length = len(str(socket_path))
        return None, f"UDS unavailable ({error}; {length}-byte path), TCP only"


def _run_boot_scan(catalog: SessionCatalog) -> None:
    started = time.monotonic()
    skipped = catalog.boot_scan()
    manifests = catalog.list_all()
    elapsed = time.monotonic() - started
    statuses = Counter(manifest.status for manifest in manifests)
    note = (
        f"boot_scan: {len(manifests)} manifest(s) in {elapsed:.2f}s — "
        f"{statuses[SessionStatus.PARKED]} parked, "
        f"{statuses[SessionStatus.INTERRUPTED]} interrupted, "
        f"{statuses[SessionStatus.ENDED]} ended"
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
            "parked": statuses[SessionStatus.PARKED],
            "interrupted": statuses[SessionStatus.INTERRUPTED],
            "ended": statuses[SessionStatus.ENDED],
            "skipped": len(skipped),
            "duration_ms": int(elapsed * 1000),
        },
    )


def main() -> None:
    open_file_limit = raise_open_file_limit()
    release_python_home()
    install_fault_hooks()
    arguments = _arguments()
    store = substrate_home()
    _claim_store(store)
    socket_path = _free_socket_path(store)
    with contextlib.suppress(OSError):
        WEB.mkdir(exist_ok=True)
    app = App()
    sessions = app.install_registry(
        turn_queue_cap=int(load_daemon_config()["turn_queue_cap"]), auto_boot=False
    )
    app.applications.load()

    socket_server, socket_note = _listen_on_socket(socket_path, app)
    tcp_server = AppHTTPServer((arguments.host, arguments.port), app)
    port = tcp_server.server_address[1]
    print(f"substrate-ui port={port}", flush=True)
    print(
        f"substrate-ui read-API server on http://{arguments.host}:{port}  "
        f"(applications: {', '.join(sorted(app.applications.specs()))}; "
        f"sessions: scanning in background); {socket_note}"
    )
    print(open_file_limit, flush=True)
    TRACE.emit(Signal.SERVER_STARTED, {"port": port})
    TRACE.emit(Signal.TRACE_OPENED, {"process": TraceOpenedProcess.SERVER})
    if socket_server is not None:
        threading.Thread(target=socket_server.serve_forever, daemon=True).start()
    threading.Thread(
        target=_run_boot_scan, args=(sessions.catalog,), daemon=True, name="boot_scan"
    ).start()

    servers = [server for server in (socket_server, tcp_server) if server is not None]
    server_quit = ServerQuit(app.program_stop, servers)
    server_quit.on_sigterm()
    server_quit.on_app_death(socket_path)

    try:
        tcp_server.serve_forever()
    except KeyboardInterrupt:
        if socket_server is not None:
            socket_server.shutdown()
    finally:
        if socket_server is not None:
            socket_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
