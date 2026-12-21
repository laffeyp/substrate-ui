# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A served daemon for the quit tests: a real `server.py` process on its own state folder with a
stand-in `claude` on its PATH, the stand-ins' process ids as they recorded them, a quit by SIGTERM
timed to the daemon's exit, and a clean-up that stops each stand-in by its recorded process id."""

from __future__ import annotations

import http.client
import json
import os
import re
import signal
import subprocess
import sys
import time
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from types import TracebackType
from typing import Any
from urllib.error import HTTPError

REPOSITORY = Path(__file__).resolve().parents[2]
STAND_IN_DRIVER = Path(__file__).resolve().parent / "quit_stand_in_driver.py"
LOCK_HOLDER = Path(__file__).resolve().parent / "quit_lock_holder.py"
RUN_SLEEP_SECONDS = "300"
STORE_SCAN_SECONDS = 10
DEAD_MODEL_HOST = "http://127.0.0.1:9"


@dataclass(frozen=True)
class QuitOutcome:
    code: int | None
    seconds: float


def process_alive(process_id: int) -> bool:
    try:
        os.kill(process_id, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return True


def wait_for[Found](condition: Callable[[], Found], what: str, seconds: float = 60.0) -> Found:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        value = condition()
        if value:
            return value
        time.sleep(0.05)
    raise AssertionError(f"never happened: {what}")


def wait_for_store_scan(daemon: QuitDaemon) -> None:
    generated = daemon.repository / "signals_gen.py"
    if not generated.exists() or "STORE_SCANNED" not in generated.read_text():
        return
    trace = daemon.root / "trace" / "server.jsonl"
    wait_for(
        lambda: trace.exists() and '"STORE_SCANNED"' in trace.read_text(),
        "the daemon scanned its store",
        seconds=STORE_SCAN_SECONDS,
    )


def make_repository(path: Path) -> Path:
    path.mkdir(parents=True)
    (path / "a.py").write_text("x = 1\n")
    git = ["git", "-C", str(path), "-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run(["git", "init", "-q", str(path)], check=True)
    subprocess.run([*git, "add", "-A"], check=True)
    subprocess.run([*git, "commit", "-qm", "init"], check=True)
    return path


class QuitDaemon:
    def __init__(
        self,
        root: Path,
        *,
        hold_locks: bool = False,
        repository: Path = REPOSITORY,
        python: str = sys.executable,
        extra_environment: dict[str, str] | None = None,
        base_environment: dict[str, str] | None = None,
        python_arguments: tuple[str, ...] = (),
    ) -> None:
        self.root = root
        self.repository = repository
        self.python = python
        self.python_arguments = python_arguments
        self.base_environment = os.environ if base_environment is None else base_environment
        self._extra_environment = extra_environment or {}
        self.state_home = root / "state"
        self.stand_in_state = root / "stand_in"
        self._hold_locks = hold_locks
        self._process: subprocess.Popen[str] | None = None
        self._output_path = root / "daemon.out"
        self._output = None
        self.port = 0

    def __enter__(self) -> QuitDaemon:
        self.start()
        return self

    def __exit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        trace: TracebackType | None,
    ) -> None:
        self.clean_up()

    def start(self) -> None:
        for folder in (
            self.root / "home",
            self.state_home,
            self.stand_in_state,
            self.root / "bin",
            self.root / "trace",
        ):
            folder.mkdir(parents=True, exist_ok=True)
        stand_in = self.root / "bin" / "claude"
        stand_in.write_text(f'#!/bin/sh\nexec "{sys.executable}" "{STAND_IN_DRIVER}" "$@"\n')
        stand_in.chmod(0o755)
        environment = {
            name: value
            for name, value in self.base_environment.items()
            if not name.startswith(("SUBSTRATE_", "STANDIN_", "QUIT_"))
        }
        environment.update(
            HOME=str(self.root / "home"),
            SUBSTRATE_HOME=str(self.state_home),
            SUBSTRATE_DAEMON_SOCK=str(self.root / "d.sock"),
            SUBSTRATE_TRACE_DIR=str(self.root / "trace"),
            SUBSTRATE_DAEMON_PORT="1",
            SUBSTRATE_BOOT_ID="quit",
            STANDIN_STATE=str(self.stand_in_state),
            STANDIN_RUN_SLEEP=RUN_SLEEP_SECONDS,
            QUIT_HOLD_DIRECTORY=str(self.root),
            PATH=str(self.root / "bin") + os.pathsep + environment["PATH"],
            **self._extra_environment,
        )
        script = LOCK_HOLDER if self._hold_locks else self.repository / "server.py"
        self._output = self._output_path.open("a")
        self._process = subprocess.Popen(
            [self.python, *self.python_arguments, str(script), "--port", "0"],
            cwd=self.root,
            env=environment,
            stdout=self._output,
            stderr=subprocess.STDOUT,
            text=True,
        )
        self.port = int(wait_for(self._reported_port, "the daemon reported its port"))

    def _reported_port(self) -> str:
        found = re.search(r"substrate-ui port=(\d+)", self._output_path.read_text())
        if found is None and self._process is not None and self._process.poll() is not None:
            raise AssertionError("the daemon exited at start: " + self._output_path.read_text())
        return found.group(1) if found else ""

    def call(
        self, method: str, path: str, body: dict[str, Any] | None = None, timeout: float = 60
    ) -> tuple[int, dict[str, Any]]:
        data = (
            json.dumps(body).encode() if body is not None else (b"" if method == "POST" else None)
        )
        headers = {"Content-Type": "application/json"} if body is not None else {}
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=data, method=method, headers=headers
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as answer:
                status, raw = answer.status, answer.read()
        except HTTPError as refusal:
            status, raw = refusal.code, refusal.read()
        try:
            return status, json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            return status, {"raw": raw.decode(errors="replace")}

    def stand_in_ids(self, role: str) -> list[int]:
        log = self.stand_in_state / "pids.log"
        if not log.exists():
            return []
        rows = [json.loads(line) for line in log.read_text().splitlines() if line.strip()]
        return [row["pid"] for row in rows if row["role"] == role]

    def wait_for_run_driver(self) -> int:
        return int(wait_for(lambda: self.stand_in_ids("run_driver"), "a run driver started")[0])

    def pause(self) -> None:
        self._running_process().send_signal(signal.SIGSTOP)

    def resume(self) -> None:
        self._running_process().send_signal(signal.SIGCONT)

    def wait_for_exit(self, timeout: float) -> int:
        return self._running_process().wait(timeout=timeout)

    def _running_process(self) -> subprocess.Popen[str]:
        assert self._process is not None
        return self._process

    def quit(self) -> QuitOutcome:
        process = self._running_process()
        started = time.monotonic()
        process.send_signal(signal.SIGTERM)
        try:
            code: int | None = process.wait(timeout=90)
        except subprocess.TimeoutExpired:
            code = None
        return QuitOutcome(code, time.monotonic() - started)

    def still_alive_after(self, process_ids: list[int], seconds: float) -> list[int]:
        end = time.monotonic() + seconds
        left = [process_id for process_id in process_ids if process_alive(process_id)]
        while left and time.monotonic() < end:
            time.sleep(0.05)
            left = [process_id for process_id in left if process_alive(process_id)]
        return left

    def clean_up(self) -> None:
        for role in ("run_driver", "step"):
            for process_id in self.stand_in_ids(role):
                if process_alive(process_id):
                    try:
                        os.killpg(process_id, signal.SIGKILL)
                    except (ProcessLookupError, PermissionError):
                        os.kill(process_id, signal.SIGKILL)
        if self._process is not None and self._process.poll() is None:
            self._process.kill()
            self._process.wait(timeout=10)
        if self._output is not None:
            self._output.close()


def post_without_waiting(
    served: QuitDaemon, path: str, body: dict[str, Any], answers: list[tuple[int, dict[str, Any]]]
) -> None:
    try:
        answers.append(served.call("POST", path, body, timeout=180))
    except (OSError, http.client.HTTPException):
        pass
