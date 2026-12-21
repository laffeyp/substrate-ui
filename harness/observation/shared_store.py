# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One synthetic store passes from main to the branch and back to main. Compare the actual
session identifiers and the full resumed record without renaming anything."""

from __future__ import annotations

import hashlib
import json
import os
import tempfile
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from support.quit_daemon import DEAD_MODEL_HOST, QuitDaemon, wait_for_store_scan
from scene import Answer, parsed_stream
from scenes_runs import application_inputs
from scene_report import first_difference, shown

LAUNCHER = Path(__file__).with_name("shared_store_launch.py")
FIRST_TEXT = "first run written by main"
SECOND_TEXT = "second run written by modular-refactor"
STARTED = "substrate.RunStarted"
FINALISED = "substrate.RunFinalised"
APPLICATION = "/api/topology/best_of_n_verified"
Events = list[dict[str, Any]]


@dataclass(frozen=True)
class Session:
    identity: str
    record: str

    @property
    def path(self) -> str:
        return f"/api/session/{self.identity}"


class Launch:
    def __init__(self, daemon: QuitDaemon, evidence: dict[str, Any]) -> None:
        self.daemon = daemon
        self.evidence = evidence
        self.expected: list[tuple[str, str, str]] = []

    def call(self, path: str, body: dict[str, Any] | None = None) -> Answer:
        method = "GET" if body is None else "POST"
        status, response = self.daemon.call(method, path, body)
        answer = parsed_stream(response)
        self.evidence["calls"].append({"path": path, "status": status, "answer": answer})
        if status != 200:
            raise AssertionError(f"{method} {path} returned {status}: {shown(answer)}")
        return answer

    def create(self, name: str, driver: str = "deterministic") -> Session:
        workspace = self.daemon.root / name
        workspace.mkdir()
        answer = self.call(
            "/api/session",
            {"driver": driver, "workspace": str(workspace), "make_repository": False},
        )
        session = Session(answer["session_id"], answer["record"])
        self.expected.append(("SESSION_CREATED", "session_id", session.identity))
        return session

    def turn(self, session: Session, text: str) -> None:
        answer = self.call(f"{session.path}/turn", {"text": text})
        if answer["record"] != session.record or answer["status"] != "parked":
            raise AssertionError(f"turn did not park on {session.record}: {answer}")
        self.expected.append(("TURN_ACCEPTED", "session_id", session.identity))

    def end(self, session: Session) -> int:
        answer = self.call(f"{session.path}/end", {})
        if answer["record"] != session.record or answer["status"] != "ended":
            raise AssertionError(f"end did not settle {session.record}: {answer}")
        return int(answer["final_seq"])

    def events(self, session: Session) -> Events:
        frames = self.call(f"{session.path}/events")
        if frames[-2:] != [{"event": "end"}, "end"]:
            raise AssertionError(f"{session.identity} stream did not end")
        return frames[:-2]

    def sessions(self) -> dict[str, str]:
        listing = self.call("/api/session")
        if any(rows for status, rows in listing.items() if status != "ended"):
            raise AssertionError(f"unsettled sessions: {shown(listing)}")
        records = {row["session_id"]: row["record"] for row in listing["ended"]}
        if len(records) != len(listing["ended"]):
            raise AssertionError("duplicate session identities")
        return records

    def application(self) -> None:
        answer = self.call(
            f"{APPLICATION}/run", {"inputs": application_inputs(), "await_completion": True}
        )
        run_id = answer["run_id"]
        if answer["status"] != "finalised":
            raise AssertionError(f"application run did not finish: {answer}")
        events = self.call(f"/api/records/{run_id}/events")
        if events[0]["kind"] != STARTED or events[-1]["kind"] != FINALISED:
            raise AssertionError(f"application record {run_id} is incomplete")
        for tag in ("APPLICATION_RUN_STARTED", "APPLICATION_RUN_FINISHED"):
            self.expected.append((tag, "run_id", run_id))

    def delegate(self) -> tuple[Session, Session]:
        parent = self.create("parent", "claude")
        self.turn(parent, 'CALL c1 delegate {"task":"say hello"}')
        (row,) = self.call(f"{parent.path}/children")["children"]
        child = self.call(f"/api/session/{row['session_id']}")
        if not self.daemon.stand_in_ids("step"):
            raise AssertionError("the local delegate stand-in never ran")
        self.expected.append(("SESSION_CREATED", "session_id", row["session_id"]))
        self.end(parent)
        return parent, Session(child["session_id"], child["record"])

    def verify_trace(self) -> None:
        rows = self.evidence["trace"]
        pending = iter(rows)
        for tag, key, value in self.expected:
            if not any(row["name"] == tag and row["payload"].get(key) == value for row in pending):
                raise AssertionError(f"missing or out of order {tag} for {value}")
        for row in rows:
            if row["name"] == "STORE_SCANNED" and row["payload"]["skipped"]:
                raise AssertionError(f"skipped manifests: {row['payload']}")


@contextmanager
def launch(
    root: Path, name: str, checkout: Path, python: str, recording: dict[str, Any]
) -> Iterator[Launch]:
    folder = root / name
    daemon = QuitDaemon(
        folder,
        repository=checkout,
        python=python,
        python_arguments=("-I", "-B", str(LAUNCHER)),
        base_environment={"PATH": os.defpath},
        extra_environment={"OLLAMA_BASE_URL": DEAD_MODEL_HOST},
    )
    daemon.state_home = root / "state"
    evidence: dict[str, Any] = {"checkout": str(checkout), "python": python, "calls": []}
    recording[name] = evidence
    current = Launch(daemon, evidence)
    try:
        daemon.start()
        try:
            evidence["sources"] = json.loads((folder / "sources.json").read_text())
            wait_for_store_scan(daemon)
            yield current
        finally:
            evidence["exit"] = daemon.quit().code
    finally:
        daemon.clean_up()
        output = folder / "daemon.out"
        trace = folder / "trace" / "server.jsonl"
        if output.exists():
            evidence["log"] = output.read_text()
        if trace.exists():
            evidence["trace"] = [json.loads(line) for line in trace.read_text().splitlines()]
    if evidence["exit"] != 0:
        raise AssertionError(f"{name} daemon exited {evidence['exit']}")
    current.verify_trace()


def verify_runs(first: Events, complete: Events, final_sequence: int) -> None:
    if complete[: len(first)] != first or not first or first[-1]["kind"] != FINALISED:
        raise AssertionError("the branch lost or changed the first run")
    if [event["seq"] for event in complete] != list(range(final_sequence + 1)):
        raise AssertionError(f"incomplete branch record through sequence {final_sequence}")
    second = complete[len(first) :]
    original = verify_run(first, FIRST_TEXT)
    resumed = verify_run(second, SECOND_TEXT)
    if original == resumed or second[0]["payload"].get("previous_run_id") != original:
        raise AssertionError(f"the second run {resumed} does not link back to {original}")


def verify_run(run: Events, text: str) -> str:
    boundaries = [event["kind"] for event in run if event["kind"] in (STARTED, FINALISED)]
    if (
        boundaries != [STARTED, FINALISED]
        or run[0]["kind"] != STARTED
        or run[-1]["kind"] != FINALISED
    ):
        raise AssertionError(f"invalid run boundaries for {text}: {boundaries}")
    if not any(
        event["kind"] == "UserMessage" and event["payload"]["text"] == text for event in run
    ):
        raise AssertionError(f"missing UserMessage: {text}")
    identity = run[0]["payload"]["run_id"]
    if not isinstance(identity, str) or not identity:
        raise AssertionError(f"missing run identity for {text}")
    return identity


def compare_sessions(expected: dict[str, str], actual: dict[str, str]) -> None:
    if expected != actual:
        raise AssertionError(
            f"session identities or records differ: {first_difference(expected, actual)}"
        )


def compare_events(session: Session, expected: Events, actual: Events) -> None:
    if len(expected) != len(actual):
        raise AssertionError(
            f"main read {len(actual)} of {len(expected)} events for {session.identity}; "
            f"expected through {expected[-1]['kind']} at seq {expected[-1]['seq']}"
        )
    difference = first_difference(expected, actual)
    if difference:
        path, original, returned = difference
        raise AssertionError(
            f"main changed {session.identity} event{path}: {shown(original)} to {shown(returned)}"
        )


def record_files(root: Path) -> dict[str, str]:
    return {
        str(path.relative_to(root)): hashlib.sha256(path.read_bytes()).hexdigest()
        for area in ("sessions", "runs")
        for path in (root / area).rglob("*")
        if path.is_file()
    }


def write_two_sessions(writer: Launch) -> tuple[Session, Session, Events]:
    resumed = writer.create("resumed")
    other = writer.create("other")
    writer.turn(resumed, FIRST_TEXT)
    writer.end(resumed)
    writer.turn(other, "another session from main")
    writer.end(other)
    return resumed, other, writer.events(resumed)


def go_on_with_the_store(
    editor: Launch, resumed: Session, other: Session, first: Events
) -> tuple[dict[str, str], Events]:
    editor.turn(resumed, SECOND_TEXT)
    final_sequence = editor.end(resumed)
    editor.application()
    parent, child = editor.delegate()
    sessions = editor.sessions()
    created = (resumed, other, parent, child)
    compare_sessions({item.identity: item.record for item in created}, sessions)
    complete = editor.events(resumed)
    verify_runs(first, complete, final_sequence)
    return sessions, complete


def read_the_store(
    reader: Launch, sessions: dict[str, str], resumed: Session, complete: Events
) -> None:
    compare_sessions(sessions, reader.sessions())
    compare_events(resumed, complete, reader.events(resumed))


def compare_files(before: dict[str, str], after: dict[str, str]) -> None:
    if before != after:
        difference = first_difference(before, after)
        raise AssertionError(f"main changed stored files: {difference}")


def play_shared_store(
    main: Path, branch: Path, main_python: str, branch_python: str
) -> dict[str, Any]:
    recording: dict[str, Any] = {"failed": ""}
    with tempfile.TemporaryDirectory(prefix="store-") as directory:
        root = Path(directory).resolve()
        try:
            phase = "main_write"
            with launch(root, phase, main, main_python, recording) as writer:
                resumed, other, first = write_two_sessions(writer)
            phase = "branch"
            with launch(root, phase, branch, branch_python, recording) as editor:
                sessions, complete = go_on_with_the_store(editor, resumed, other, first)
            before = recording["before"] = record_files(root / "state")
            if not any(name.endswith(".jsonl") for name in before):
                raise AssertionError("no record segments found")
            phase = "main_read"
            with launch(root, phase, main, main_python, recording) as reader:
                read_the_store(reader, sessions, resumed, complete)
            after = recording["after"] = record_files(root / "state")
            compare_files(before, after)
        except Exception as error:  # noqa: BLE001 — a hand-over that fails is a result of the run
            recording["failed"] = f"{phase}: {type(error).__name__}: {error}"
    return recording
