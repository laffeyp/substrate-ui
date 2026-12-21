# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The run_topology and run_topology_poll tools against a stub one-shot runs owner, and against the
real one with no listener up."""

from __future__ import annotations

import asyncio
import socket
import threading
import time
from enum import StrEnum
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from msgspec import Struct

from topologies.session.session_records.run_lineage.run_record import ParentLink
from backend.applications.catalog import load_manifests
from topologies.session.session_management import state_folders
from backend.applications.builders import APP_BUILDERS
from backend.applications.one_shot_runs import OneShotRuns, RunReport
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_tools.run_topology import make_run_topology
from topologies.session.session_tools.run_topology import make_run_topology_poll
from substrate import (
    RUN_FINALISED,
    Initial,
    PerEvent,
    Producer,
    Runtime,
    Topology,
    Trigger,
    quiescence,
    read_record,
    terminal_output,
)
from substrate_testing.tool_arguments import run_decoded
from support.registry_build import make_registry


class _Started:
    def __init__(self, run_id: str, record_root: Path, status: str) -> None:
        self.run_id = run_id
        self.record_root = record_root
        self.status = status


class _StubRuns:
    def __init__(self) -> None:
        self.calls: list[tuple[str, tuple]] = []
        self.started: Any = None
        self.report: Any = None

    def is_composite(self, name: str) -> bool:
        return False

    def start(
        self,
        name: str,
        inputs: dict[str, Any],
        *,
        await_completion: bool,
        timeout_seconds: float | None = None,
    ) -> Any:
        self.calls.append(("start", (name, inputs, await_completion, timeout_seconds)))
        return self.started

    def start_composite(self, name: str, inputs: dict[str, Any]) -> object:
        raise AssertionError("no composite here")

    def status(self, run_id: str) -> Any:
        self.calls.append(("status", (run_id,)))
        return self.report


class Verdict(Struct, frozen=True):
    answer: str


async def _verdict(_input: object) -> AsyncIterator[Verdict]:
    yield Verdict(answer="the-answer")


_verdict_producer = Producer(_verdict, (Verdict,))
_verdict_topology = Topology(
    producers=(_verdict_producer,),
    initial=(Initial(_verdict_producer, input=None),),
    termination=quiescence(),
)


def _fake_record(tmp_path: Path) -> Path:
    record = tmp_path / "fake-record"
    asyncio.run(Runtime(record).run(_verdict_topology))
    return record


def test_run_topology_sync_flattens_to_output_child_root_run_id(tmp_path: Path) -> None:
    record = _fake_record(tmp_path)
    runs = _StubRuns()
    runs.started = _Started("s_topo_abc", record, "finalised")
    tool = make_run_topology(runs)
    result = run_decoded(
        tool,
        [
            {
                "name": "code_review",
                "inputs": {"repo": "/tmp/x"},
            }
        ],
    )
    assert result["run_id"] == "s_topo_abc"
    assert result["child_root"] == str(record)
    assert result["status"] == "finalised"
    assert result["output"] == {"answer": "the-answer"}


def test_run_topology_async_returns_running_shape(tmp_path: Path) -> None:
    runs = _StubRuns()
    runs.started = _Started("s_topo_async", tmp_path / "any", "running")
    tool = make_run_topology(runs)
    result = run_decoded(
        tool,
        [
            {
                "name": "code_review",
                "inputs": {"repo": "/tmp/x"},
                "await_completion": False,
            }
        ],
    )
    assert result == {
        "run_id": "s_topo_async",
        "record_root": str(tmp_path / "any"),
        "status": "running",
    }
    assert runs.calls == [("start", ("code_review", {"repo": "/tmp/x"}, False, None))]


def test_run_topology_does_not_offer_bundle_baseline_or_context(tmp_path: Path) -> None:
    runs = _StubRuns()
    runs.started = _Started("s_topo_x", tmp_path, "running")
    tool = make_run_topology(runs)
    assert list(tool.schema["properties"]) == [  # type: ignore[index]
        "name",
        "inputs",
        "await_completion",
        "timeout_seconds",
    ]
    for word in ("bundle", "baseline", "context", "=600"):
        assert word not in tool.describe
    run_decoded(
        tool,
        [
            {
                "name": "code_review",
                "inputs": {"repo": "."},
                "bundle": "reviewer",
                "baseline": {"foo": 1},
                "context": {"parent_seq_range": [0, 10]},
            }
        ],
    )
    assert runs.calls == [("start", ("code_review", {"repo": "."}, True, None))]


def test_run_topology_poll_answers_the_status_of_the_run(tmp_path: Path) -> None:
    runs = _StubRuns()
    runs.report = RunReport("s_topo_p", "finalised", tmp_path, 12.5, {"answer": "42"})
    tool = make_run_topology_poll(runs)
    result = run_decoded(tool, [{"name": "code_review", "run_id": "s_topo_p"}])
    assert result == {
        "run_id": "s_topo_p",
        "status": "finalised",
        "record_root": str(tmp_path),
        "elapsed_seconds": 12.5,
        "application": "code_review",
        "output": {"answer": "42"},
    }


def test_run_topology_missing_name_raises_typed_valueerror() -> None:
    tool = make_run_topology(_StubRuns())
    with pytest.raises(ValueError, match=r"run_topology: missing required argument 'name'"):
        run_decoded(tool, [{"inputs": {"repo": "."}}])


def test_run_topology_missing_inputs_raises_typed_valueerror() -> None:
    tool = make_run_topology(_StubRuns())
    with pytest.raises(ValueError, match=r"run_topology: missing required argument 'inputs'"):
        run_decoded(tool, [{"name": "code_review"}])


def test_run_topology_poll_missing_run_id_raises_typed_valueerror() -> None:
    tool = make_run_topology_poll(_StubRuns())
    with pytest.raises(ValueError, match=r"run_topology_poll: missing required argument 'run_id'"):
        run_decoded(tool, [{"name": "code_review"}])


def test_run_topology_schema_is_declared_on_the_tool() -> None:
    tool = make_run_topology(_StubRuns())
    assert tool.schema is not None
    assert tool.schema["required"] == ["name", "inputs"]
    poll = make_run_topology_poll(_StubRuns())
    assert poll.schema["required"] == ["name", "run_id"]


def test_terminal_output_returns_none_on_empty_record(tmp_path: Path) -> None:
    empty = tmp_path / "empty-record"
    empty.mkdir()
    assert terminal_output(str(empty)) is None


def test_a_run_starts_and_is_polled_with_no_listener_up(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(self: socket.socket, address: object) -> None:
        raise AssertionError(f"a connection to {address!r} was tried")

    monkeypatch.setattr(socket.socket, "connect", refuse)
    runs = OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: None,
        on_started=lambda run_id, name, awaited: None,
        on_finished=lambda run_id, name, status, elapsed_ms: None,
    )
    inputs = {
        "task": "double 3",
        "drafter_model": "deterministic",
        "verify_model": "deterministic",
        "n": 2,
        "max_rounds": 1,
    }
    started = run_decoded(
        make_run_topology(runs),
        [{"name": "best_of_n_verified", "inputs": inputs, "await_completion": False}],
    )
    assert started["status"] == "running"
    poll = make_run_topology_poll(runs)
    deadline = time.monotonic() + 60
    while True:
        polled = run_decoded(poll, [{"name": "best_of_n_verified", "run_id": started["run_id"]}])
        if polled["status"] != "running":
            break
        assert time.monotonic() < deadline, "the run did not end"
        time.sleep(0.05)
    assert polled["status"] == "finalised"
    assert polled["run_id"] == started["run_id"]
    assert polled["record_root"] == started["record_root"]
    assert polled["application"] == "best_of_n_verified"
    assert polled["output"]
    with pytest.raises(ValueError, match=r"^unknown application 'nothing'$"):
        run_decoded(make_run_topology(runs), [{"name": "nothing", "inputs": {}}])
    with pytest.raises(ValueError, match=r"^unknown run_id 'r_x' \(started via"):
        run_decoded(poll, [{"name": "nothing", "run_id": "r_x"}])


class HeldFirst(Struct, frozen=True):
    value: int


class HeldSecond(Struct, frozen=True):
    value: int


class HeldVocabulary(StrEnum):
    AFTER_FIRST = "after-first"


def _held_topology(gate: threading.Event) -> Topology:
    async def first(_input: object) -> AsyncIterator[HeldFirst]:
        yield HeldFirst(value=1)

    async def second(_input: object) -> AsyncIterator[HeldSecond]:
        await asyncio.to_thread(gate.wait, 30)
        yield HeldSecond(value=2)

    first_producer = Producer(first, (HeldFirst,))
    second_producer = Producer(second, (HeldSecond,))
    return Topology(
        producers=(first_producer, second_producer),
        triggers=(
            Trigger(
                on=HeldFirst,
                start=second_producer,
                when=lambda context: True,
                input=lambda context: {},
                name=HeldVocabulary.AFTER_FIRST,
                policy=PerEvent(),
            ),
        ),
        initial=(Initial(first_producer, None),),
        termination=quiescence(),
    )


def _held_runs(
    tmp_path: Path, gate: threading.Event, monkeypatch: pytest.MonkeyPatch
) -> OneShotRuns:
    monkeypatch.setitem(
        APP_BUILDERS, "best_of_n_verified", lambda responders, inputs, folder: _held_topology(gate)
    )
    return OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: None,
        on_started=lambda run_id, name, awaited: None,
        on_finished=lambda run_id, name, status, elapsed_ms: None,
    )


_HELD_INPUTS = {"task": "held", "drafter_model": "deterministic", "verify_model": "deterministic"}


def _wait_until_not_live(runs: OneShotRuns, seconds: float) -> None:
    deadline = time.monotonic() + seconds
    while runs.in_flight():
        assert time.monotonic() < deadline, "the run did not end"
        time.sleep(0.05)


def test_an_awaited_start_past_timeout_seconds_answers_timed_out_and_the_run_goes_on(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = threading.Event()
    runs = _held_runs(tmp_path, gate, monkeypatch)
    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    started = time.monotonic()
    try:
        with pytest.raises(TimeoutError, match=r"^timed out$"):
            run_decoded(
                make_run_topology(runs),
                [{"name": "best_of_n_verified", "inputs": _HELD_INPUTS, "timeout_seconds": 0.5}],
            )
        assert 0.4 < time.monotonic() - started < 10
        assert runs.in_flight()
    finally:
        gate.set()
    _wait_until_not_live(runs, 30)
    (record,) = set(state_folders.runs_dir().glob("s_topo_*.record")) - earlier
    assert [envelope["kind"] for envelope in read_record(record)][-1] == RUN_FINALISED


def test_an_awaited_start_with_no_timeout_seconds_holds_the_caller_until_the_run_ends(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = threading.Event()
    runs = _held_runs(tmp_path, gate, monkeypatch)
    answers: list[Any] = []
    caller = threading.Thread(
        target=lambda: answers.append(
            run_decoded(
                make_run_topology(runs), [{"name": "best_of_n_verified", "inputs": _HELD_INPUTS}]
            )
        )
    )
    caller.start()
    try:
        caller.join(1.0)
        assert caller.is_alive() and not answers
    finally:
        gate.set()
    caller.join(30)
    assert answers[0]["status"] == "finalised"


def test_a_composite_application_answers_the_ids_of_its_two_sessions(tmp_path: Path) -> None:
    catalog = make_registry(base=tmp_path / "sessions").catalog
    runs = OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: catalog,
        on_fault=lambda run_id, exc, where: None,
        on_started=lambda run_id, name, awaited: None,
        on_finished=lambda run_id, name, status, elapsed_ms: None,
    )
    answer = run_decoded(
        make_run_topology(runs),
        [
            {
                "name": "pair_coding",
                "inputs": {
                    "builder_driver_model": "deterministic",
                    "reviewer_driver_model": "deterministic",
                    "workspace": str(tmp_path / "pair-ws"),
                },
            }
        ],
    )
    builder = catalog.get(answer["builder_session_id"])
    reviewer = catalog.get(answer["reviewer_session_id"])
    assert answer["application"] == "pair_coding"
    assert builder is not None and reviewer is not None
    assert reviewer.parent == ParentLink(builder.session_id)
    assert answer["builder_record"] == builder.record_root
    assert answer["reviewer_record"] == reviewer.record_root
    assert set(answer) == {
        "application",
        "builder_session_id",
        "reviewer_session_id",
        "builder_record",
        "reviewer_record",
    }
