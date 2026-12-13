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

import os
import threading
import time
from pathlib import Path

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
from daemon.listeners import AppHTTPServer, UnixHTTPServer
from daemon.paths import WEB
from daemon.process import raise_open_file_limit, install_sigterm_quit, start_parent_watchdog
from daemon.sessions.lifecycle import (
    load_daemon_config,
)
from daemon.trace import TRACE, install_fault_hooks
from substrate_boundary import daemon_client as _substrate_daemon_client


HOST, PORT = _substrate_daemon_client.tcp_host_port()


def main() -> None:
    global HOST, PORT
    open_file_limit = raise_open_file_limit()
    release_python_home()
    install_fault_hooks()
    import argparse

    parser = argparse.ArgumentParser(description="substrate-ui HTTP server")
    parser.add_argument("--host", default=HOST, help="bind host (default: %(default)s)")
    parser.add_argument(
        "--port", type=int, default=PORT, help="bind port; 0 = ephemeral (default: %(default)s)"
    )
    args = parser.parse_args()
    HOST = args.host
    PORT = args.port
    try:
        WEB.mkdir(exist_ok=True)
    except OSError:
        pass
    cfg = load_daemon_config()
    app = App()
    registry = app.install_registry(
        turn_queue_cap=int(cfg["turn_queue_cap"]),
        auto_boot=False,
    )
    from orchestration.applications.catalog import load_manifests

    app.applications = load_manifests(on_error="skip")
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

    uds_path = Path(
        os.environ.get("SUBSTRATE_DAEMON_SOCK", str(api.substrate_home() / "daemon.sock"))
    )
    uds_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        uds_path.unlink()
    except FileNotFoundError:
        pass
    uds_srv: UnixHTTPServer | None
    try:
        uds_srv = UnixHTTPServer(str(uds_path), app)
        summary += f"; UDS at {uds_path}"
    except OSError as exc:
        uds_srv = None
        summary += f"; UDS unavailable ({exc}; {len(str(uds_path))}-byte path), TCP only"
    srv = AppHTTPServer((HOST, PORT), app)
    PORT = srv.server_address[1]
    print(f"substrate-ui port={PORT}", flush=True)
    summary = summary.replace(f"http://{HOST}:{args.port}", f"http://{HOST}:{PORT}", 1)
    print(summary)
    print(open_file_limit, flush=True)
    TRACE.emit(Signal.SERVER_STARTED, {"port": PORT})
    TRACE.emit(Signal.TRACE_OPENED, {"process": TraceOpenedProcess.SERVER})
    if uds_srv is not None:
        threading.Thread(target=uds_srv.serve_forever, daemon=True).start()
    threading.Thread(target=_run_boot_scan, daemon=True, name="boot_scan").start()

    install_sigterm_quit(app, srv, uds_srv)
    start_parent_watchdog(app, srv, uds_srv, uds_path)

    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        if uds_srv is not None:
            uds_srv.shutdown()
    finally:
        try:
            uds_path.unlink()
        except FileNotFoundError:
            pass


if __name__ == "__main__":
    main()
