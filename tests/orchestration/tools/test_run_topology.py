# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The run_topology and run_topology_poll tools against a stub one-shot runs owner, and against the
real one with no listener up."""

from __future__ import annotations

import asyncio
import socket
import time
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest
from msgspec import Struct

from orchestration.applications.catalog import load_manifests
from orchestration.applications.one_shot_runs import OneShotRuns
from orchestration.drivers.cli_versions import CliVersions
from orchestration.drivers.ollama_probe import OllamaProbe
from orchestration.drivers.responders import Responders
from orchestration.tools.run_topology import make_run_topology, make_run_topology_poll
from substrate import Initial, Producer, Runtime, Topology, quiescence, terminal_output
from substrate.agents.testing.tool_arguments import run_decoded


class _Started:
    def __init__(self, run_id: str, record_root: Path, status: str) -> None:
        self.run_id = run_id
        self.record_root = record_root
        self.status = status


class _Report:
    def __init__(
        self, status: str, record_root: Path, elapsed_seconds: float, output: Any = None
    ) -> None:
        self.status = status
        self.record_root = record_root
        self.elapsed_seconds = elapsed_seconds
        self.output = output


class _StubRuns:
    def __init__(self) -> None:
        self.calls: list[tuple[str, tuple]] = []
        self.started: Any = None
        self.report: Any = None

    def is_composite(self, name: str) -> bool:
        return False

    def start(self, name: str, inputs: dict[str, Any], await_completion: bool) -> Any:
        self.calls.append(("start", (name, inputs, await_completion)))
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
    assert runs.calls == [("start", ("code_review", {"repo": "/tmp/x"}, False))]


def test_run_topology_takes_bundle_baseline_context_and_starts_the_run(tmp_path: Path) -> None:
    runs = _StubRuns()
    runs.started = _Started("s_topo_x", tmp_path, "running")
    tool = make_run_topology(runs)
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
    assert runs.calls == [("start", ("code_review", {"repo": "."}, True))]


def test_run_topology_poll_answers_the_status_of_the_run(tmp_path: Path) -> None:
    runs = _StubRuns()
    runs.report = _Report("finalised", tmp_path, 12.5, {"answer": "42"})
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
        tail_seq=lambda root: -1,
        on_fault=lambda run_id, exc, where: None,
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
