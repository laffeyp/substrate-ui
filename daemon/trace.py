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
from typing import Any

from signals_gen import ApiRefusedArea, Signal

# The domain an /api/ path belongs to (API_REFUSED.area, SERVER_FAULTED.area), most specific
# first; a path no route serves is "unrouted".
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


def _api_area(path: str) -> ApiRefusedArea:
    for pattern, area in _AREA_RULES:
        if re.fullmatch(pattern, path):
            return area
    return ApiRefusedArea.UNROUTED


def _site(skip: tuple[str, ...]) -> str:
    """function:line of the first frame above the named helpers."""
    for frame in reversed(traceback.extract_stack()[:-1]):
        if frame.name not in skip:
            return f"{frame.name}:{frame.lineno}"
    return "unknown"


class _Trace:
    """The server's part of the launch trace: one JSON line per event in server.jsonl.

    Electron main names the folder and boot id in SUBSTRATE_TRACE_DIR and SUBSTRATE_BOOT_ID;
    without the folder nothing is written or reported. Writes are synchronous appends under a lock.
    A line that cannot be written is counted and reported to main on stdout as
    `substrate-ui trace_lost=<total>`: the first loss at once, later ones with the next written
    line and at shutdown (`flush_loss`). Main records each report as TRACE_LOST. There is no size
    cap unless SUBSTRATE_SERVER_TRACE_CAP (bytes) is set, for the loss gate."""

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
        # stdout is main's pipe; main parses this line (electron/main.ts, SERVER_LOSS_RE).
        self._reported = self.lost
        try:
            print(f"substrate-ui trace_lost={self.lost}", flush=True)
        except OSError:
            pass

    def emit(self, name: Signal, payload: dict[str, Any]) -> None:
        """Write one line to server.jsonl; `name` is a generated tag (signals_gen.py)."""
        if not self._on:
            return
        with self._lock:
            wrote = self._write(name, payload)
            if self.lost > self._reported and (wrote or not self._announced):
                self._announced = not wrote
                self._report()

    def flush_loss(self) -> None:
        """At shutdown: report losses not yet reported (a capped file never writes again)."""
        with self._lock:
            if self.lost > self._reported:
                self._report()


TRACE = _Trace()


# Every file under daemon/ and server.py count as the server's own code for _fault_where.
# _DAEMON_DIR is the folder of this module with a trailing separator; _SERVER_FILE is server.py in
# the folder above it.
_DAEMON_DIR = os.path.dirname(os.path.abspath(__file__)) + os.sep
_SERVER_FILE = os.path.join(os.path.dirname(os.path.dirname(_DAEMON_DIR)), "server.py")


def _fault_where(exc: BaseException) -> str:
    """The deepest function in server.py or under daemon/ that an exception passed through.

    "unknown" if none. Used for SERVER_FAULTED.where, RUN_FAULTED and SERVER_UNCAUGHT."""
    where = "unknown"
    tb = exc.__traceback__
    while tb is not None:
        filename = tb.tb_frame.f_code.co_filename
        if filename == _SERVER_FILE or filename.startswith(_DAEMON_DIR):
            where = tb.tb_frame.f_code.co_name
        tb = tb.tb_next
    return where


def _install_fault_hooks() -> None:
    """Write an exception that escapes a thread or the main thread as SERVER_UNCAUGHT.

    The hook that was there before then runs, so Python prints it as usual."""
    before_thread = threading.excepthook
    before_sys = sys.excepthook

    def on_thread(args: threading.ExceptHookArgs) -> None:
        if args.exc_value is not None and not isinstance(args.exc_value, SystemExit):
            TRACE.emit(
                Signal.SERVER_UNCAUGHT,
                {
                    "thread": args.thread.name if args.thread is not None else "unknown",
                    "error_type": type(args.exc_value).__name__,
                    "where": _fault_where(args.exc_value),
                },
            )
        before_thread(args)

    def on_main(kind: type[BaseException], value: BaseException, tb: Any) -> None:
        if not isinstance(value, (SystemExit, KeyboardInterrupt)):
            TRACE.emit(
                Signal.SERVER_UNCAUGHT,
                {"thread": "MainThread", "error_type": kind.__name__, "where": _fault_where(value)},
            )
        before_sys(kind, value, tb)

    threading.excepthook = on_thread
    sys.excepthook = on_main
