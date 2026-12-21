# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a scene does with one served daemon: ask it things over HTTP, note what came back under a
label, read a record's kinds in order, and at the end read the trace's tags with their payloads."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from support.quit_daemon import QuitDaemon, make_repository, post_without_waiting, wait_for
from stable_names import StableNames
from substrate import read_record

Answer = dict[str, Any] | list[Any]


def parsed_stream(answer: Answer) -> Answer:
    text = answer.get("raw") if isinstance(answer, dict) else None
    if not isinstance(text, str) or not text.startswith(("data: ", "id: ")):
        return answer
    frames: list[object] = []
    for line in text.splitlines():
        if line.startswith("data: "):
            frames.append(parsed_frame(line.removeprefix("data: ")))
        elif line.startswith("event: "):
            frames.append({"event": line.removeprefix("event: ")})
    return frames


def parsed_frame(text: str) -> object:
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        return text


class Scene:
    def __init__(self, name: str, daemon: QuitDaemon, names: StableNames) -> None:
        self.name = name
        self.daemon = daemon
        self.names = names
        self.steps: list[list[Any]] = []
        self.seconds: dict[str, float] = {}
        self._repositories = 0
        self._calls = 0
        self.trace_in_any_order = False

    def note(self, label: str, value: object) -> None:
        if any(step[0] == label for step in self.steps):
            raise AssertionError(f"label used twice: {label}")
        self.steps.append([label, self.names.stable(value)])

    def http(
        self,
        label: str,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        timeout: float = 60,
        sorted_by: str | None = None,
    ) -> dict[str, Any]:
        started = time.monotonic()
        status, response = self.daemon.call(method, path, body, timeout=timeout)
        self.seconds[label] = round(time.monotonic() - started, 3)
        answer = parsed_stream(response)
        if sorted_by and isinstance(answer, list):
            answer = sorted(answer, key=lambda item: self.names.text(str(item[sorted_by])))
        self.note(label, {"status": status, "answer": answer})
        return answer if isinstance(answer, dict) else {"frames": answer}

    def quiet(self, method: str, path: str, body: dict[str, Any] | None = None) -> dict[str, Any]:
        return self.daemon.call(method, path, body)[1]

    def call_line(self, tool: str, arguments: dict[str, Any]) -> str:
        self._calls += 1
        return f"CALL c{self._calls} {tool} {json.dumps(arguments)}"

    def repository(self) -> Path:
        self._repositories += 1
        return make_repository(self.daemon.root / f"repository-{self._repositories}")

    def create(self, driver: str = "deterministic", **extra: object) -> tuple[str, str]:
        body = {"driver": driver, "workspace": str(self.repository()), "make_repository": False}
        status, answer = self.daemon.call("POST", "/api/session", {**body, **extra})
        if status != 200:
            raise AssertionError(f"the session was not created: {answer}")
        self.names.name_of("session", answer["session_id"])
        return answer["session_id"], answer["record"]

    def turn_in_background(
        self, session_id: str, text: str
    ) -> tuple[threading.Thread, list[tuple[int, dict[str, Any]]]]:
        answers: list[tuple[int, dict[str, Any]]] = []
        thread = threading.Thread(
            target=post_without_waiting,
            args=(self.daemon, f"/api/session/{session_id}/turn", {"text": text}, answers),
            daemon=True,
        )
        thread.start()
        return thread, answers

    def status_of(self, session_id: str) -> str | None:
        return self.quiet("GET", f"/api/session/{session_id}").get("status")

    def wait_for_status(self, session_id: str, status: str) -> None:
        wait_for(lambda: self.status_of(session_id) == status, f"{session_id} is {status}")

    def kinds(self, label: str, record_root: str | Path) -> None:
        self.note(label, [envelope["kind"] for envelope in read_record(Path(record_root))])

    def manifests_on_disk(self) -> dict[str, Any]:
        found = sorted((self.daemon.state_home / "sessions").glob("s_*/manifest.json"))
        return {path.parent.name: json.loads(path.read_text()).get("status") for path in found}

    def trace(self) -> None:
        path = self.daemon.root / "trace" / "server.jsonl"
        lines = path.read_text().splitlines() if path.exists() else []
        rows = [json.loads(line) for line in lines if line.strip()]
        events = [{"tag": row["name"], "payload": row.get("payload")} for row in rows]
        if self.trace_in_any_order:
            events = sorted(
                events, key=lambda event: json.dumps(self.names.stable(event), sort_keys=True)
            )
        self.note("trace", events)

    def name_runs_started_so_far(self) -> None:
        for folder in sorted(
            (self.daemon.state_home / "runs").glob("*.record"), key=lambda p: p.stat().st_mtime
        ):
            self.names.name_of("run", folder.stem)


SceneFunction = Callable[[Scene], None]
