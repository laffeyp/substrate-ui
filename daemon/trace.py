# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The server's trace: the launch-trace writer and the function name a fault reports."""

from __future__ import annotations

import json
import os
import re
import sys
import threading
import time
import traceback
from pathlib import Path
from typing import Any

from orchestration.records.quarantines import quarantines_in
from signals_gen import ApiRefusedArea, SessionCreatedContinuedFrom, Signal

_AREA_RULES: tuple[tuple[str, ApiRefusedArea], ...] = (
    (r"/api/session/[^/]+/(turn|interrupt)", ApiRefusedArea.TURN),
    (
        r"/api/session/[^/]+/(files|file|file/written|diff|search|search/replace|files/find|files/list)(/watch)?",
        ApiRefusedArea.FILES,
    ),
    (r"/api/session/[^/]+/children", ApiRefusedArea.CHILDREN),
    (r"/api/session/[^/]+/language(/.*)?", ApiRefusedArea.LANGUAGE),
    (r"/api/session/[^/]+/mcp", ApiRefusedArea.MCP),
    (r"/api/session/[^/]+/runs(/.*)?", ApiRefusedArea.RUNS),
    (r"/api/session/[^/]+/tasks(/.*)?", ApiRefusedArea.TASKS),
    (r"/api/sessions?(/.*)?", ApiRefusedArea.SESSION),
    (r"/api/workspaces(/.*)?", ApiRefusedArea.WORKSPACE),
    (r"/api/cli/.*", ApiRefusedArea.CLI),
    (r"/api/records(/.*)?", ApiRefusedArea.RECORDS),
    (r"/api/runs(/.*)?", ApiRefusedArea.RUNS),
    (r"/api/assays?(/.*)?", ApiRefusedArea.ASSAYS),
    (r"/api/(topology|applications)(/.*)?", ApiRefusedArea.TOPOLOGY),
    (r"/api/models(/.*)?", ApiRefusedArea.MODELS),
    (r"/api/bundles(/.*)?", ApiRefusedArea.BUNDLES),
    (r"/api/agent", ApiRefusedArea.AGENT),
    (r"/api/(diff|worktree_diff)", ApiRefusedArea.DIFF),
    (r"/api/resolve_child", ApiRefusedArea.CHILDREN),
)


def api_area(path: str) -> ApiRefusedArea:
    for pattern, area in _AREA_RULES:
        if re.fullmatch(pattern, path):
            return area
    return ApiRefusedArea.UNROUTED


def call_site(skip: tuple[str, ...]) -> str:
    for frame in reversed(traceback.extract_stack()[:-1]):
        if frame.name not in skip:
            return f"{frame.name}:{frame.lineno}"
    return "unknown"


class _Trace:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._boot = os.environ.get("SUBSTRATE_BOOT_ID", "")
        self._seq = 0
        self._bytes = 0
        self._reported = 0
        self._announced = False
        self.lost = 0
        try:
            self._cap = int(os.environ.get("SUBSTRATE_SERVER_TRACE_CAP", "0")) or 0
        except ValueError:
            self._cap = 0
        self._fd: int | None = None
        folder = os.environ.get("SUBSTRATE_TRACE_DIR")
        self._on = bool(folder)
        if folder:
            try:
                self._fd = os.open(
                    os.path.join(folder, "server.jsonl"),
                    os.O_WRONLY | os.O_CREAT | os.O_APPEND,
                    0o644,
                )
            except OSError as exc:
                self._fd = None
                print(f"trace: server.jsonl not opened in {folder}: {exc}", flush=True)

    def _write(self, name: str, payload: dict[str, Any]) -> bool:
        rec = {
            "boot_id": self._boot,
            "process": "server",
            "proc_seq": self._seq,
            "wall": time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
            + f".{int(time.time() * 1000) % 1000:03d}Z",
            "window_id": None,
            "name": name,
            "payload": payload,
        }
        self._seq += 1
        line = (json.dumps(rec, separators=(",", ":")) + "\n").encode()
        if self._fd is None or (self._cap and self._bytes + len(line) > self._cap):
            self.lost += 1
            return False
        try:
            os.write(self._fd, line)
        except OSError:
            self.lost += 1
            return False
        self._bytes += len(line)
        return True

    def _report(self) -> None:
        self._reported = self.lost
        try:
            print(f"substrate-ui trace_lost={self.lost}", flush=True)
        except OSError:
            pass

    def emit(self, name: Signal, payload: dict[str, Any]) -> None:
        if not self._on:
            return
        with self._lock:
            wrote = self._write(name, payload)
            if self.lost > self._reported and (wrote or not self._announced):
                self._announced = not wrote
                self._report()

    def flush_loss(self) -> None:
        with self._lock:
            if self.lost > self._reported:
                self._report()


TRACE = _Trace()


_DAEMON_DIR = os.path.dirname(os.path.abspath(__file__)) + os.sep
_PROGRAM_ROOT = os.path.dirname(os.path.dirname(_DAEMON_DIR))
_SERVER_FILE = os.path.join(_PROGRAM_ROOT, "server.py")
_ORCHESTRATION_DIR = os.path.join(_PROGRAM_ROOT, "orchestration") + os.sep


def fault_where(exc: BaseException) -> str:
    where = "unknown"
    tb = exc.__traceback__
    while tb is not None:
        filename = tb.tb_frame.f_code.co_filename
        if filename == _SERVER_FILE or filename.startswith((_DAEMON_DIR, _ORCHESTRATION_DIR)):
            where = tb.tb_frame.f_code.co_name
        tb = tb.tb_next
    return where


def report_run_faulted(run_id: str, exc: BaseException, where: str) -> None:
    TRACE.emit(
        Signal.RUN_FAULTED,
        {"run_id": run_id, "error_type": type(exc).__name__, "where": where},
    )


def report_session_created(
    session_id: str, driver: str, workspace_shape: str, continued_from: SessionCreatedContinuedFrom
) -> None:
    TRACE.emit(
        Signal.SESSION_CREATED,
        {
            "session_id": session_id,
            "driver": driver,
            "workspace_shape": workspace_shape,
            "continued_from": continued_from,
        },
    )


def report_run_started(run_id: str, application: str, awaited: bool) -> None:
    TRACE.emit(
        Signal.APPLICATION_RUN_STARTED,
        {"run_id": run_id, "application": application, "awaited": awaited},
    )


def report_run_finished(run_id: str, application: str, status: str, elapsed_ms: int) -> None:
    TRACE.emit(
        Signal.APPLICATION_RUN_FINISHED,
        {
            "run_id": run_id,
            "application": application,
            "status": str(status),
            "elapsed_ms": elapsed_ms,
        },
    )


def report_model_probe_failed(driver: str, exc: BaseException) -> None:
    TRACE.emit(Signal.MODEL_PROBE_FAILED, {"driver": driver, "error_type": type(exc).__name__})


def report_quarantines(session_id: str, record_root: Path, first_seq: int, last_seq: int) -> None:
    for quarantine in quarantines_in(record_root, first_seq, last_seq):
        TRACE.emit(
            Signal.TRIGGER_QUARANTINED,
            {
                "session_id": session_id,
                "trigger_id": quarantine.trigger_id,
                "reason": quarantine.reason,
                "seq": quarantine.seq,
            },
        )


def install_fault_hooks() -> None:
    before_thread = threading.excepthook
    before_sys = sys.excepthook

    def on_thread(args: threading.ExceptHookArgs) -> None:
        if args.exc_value is not None and not isinstance(args.exc_value, SystemExit):
            TRACE.emit(
                Signal.SERVER_UNCAUGHT,
                {
                    "thread": args.thread.name if args.thread is not None else "unknown",
                    "error_type": type(args.exc_value).__name__,
                    "where": fault_where(args.exc_value),
                },
            )
        before_thread(args)

    def on_main(kind: type[BaseException], value: BaseException, tb: Any) -> None:
        if not isinstance(value, (SystemExit, KeyboardInterrupt)):
            TRACE.emit(
                Signal.SERVER_UNCAUGHT,
                {"thread": "MainThread", "error_type": kind.__name__, "where": fault_where(value)},
            )
        before_sys(kind, value, tb)

    threading.excepthook = on_thread
    sys.excepthook = on_main
