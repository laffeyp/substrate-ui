# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An awaited run with a limit reports its failure to the caller or to the fault callback, never to
neither and never to both; a run's result says its own answer."""

from __future__ import annotations

import asyncio
import threading
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from msgspec import Struct
from substrate import Initial, Producer, RunStatus, Topology, View, ViewName

from backend.applications import one_shot_runs
from backend.applications.catalog import load_manifests
from backend.applications.one_shot_runs import (
    OneShotRuns,
    RunReport,
    StartedComposite,
)
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.exceptions import StoppingError

_INPUTS = {"task": "held", "drafter_model": "deterministic", "verify_model": "deterministic"}


class _FailingRuntime:
    started = threading.Event()
    fail = threading.Event()

    def __init__(self, record_root: Path, **settings: object) -> None:
        pass

    async def run(self, factory: object, name: str | None = None) -> Any:
        _FailingRuntime.started.set()
        await asyncio.to_thread(_FailingRuntime.fail.wait, 10)
        raise ValueError("the run failed")


def _runs(tmp_path: Path, faults: list[tuple[str, BaseException]]) -> OneShotRuns:
    return OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: faults.append((run_id, exc)),
        on_started=lambda run_id, name, awaited: None,
        on_finished=lambda run_id, name, status, elapsed_ms: None,
    )


@pytest.fixture
def failing(monkeypatch: pytest.MonkeyPatch) -> None:
    _FailingRuntime.started.clear()
    _FailingRuntime.fail.clear()
    monkeypatch.setattr(one_shot_runs, "Runtime", _FailingRuntime)
    monkeypatch.setitem(
        one_shot_runs.APP_BUILDERS, "best_of_n_verified", lambda responders, inputs, folder: None
    )


def test_a_failure_after_the_caller_has_left_reaches_the_fault_callback(
    tmp_path: Path, failing: None
) -> None:
    faults: list[tuple[str, BaseException]] = []
    runs = _runs(tmp_path, faults)
    with pytest.raises(TimeoutError):
        runs.start("best_of_n_verified", _INPUTS, await_completion=True, timeout_seconds=0.3)
    _FailingRuntime.fail.set()
    deadline = threading.Event()
    for _ in range(100):
        if faults:
            break
        deadline.wait(0.05)
    assert [type(exc) for _id, exc in faults] == [ValueError]


def test_a_failure_as_the_limit_passes_reaches_the_caller_or_the_callback_once(
    tmp_path: Path, failing: None, monkeypatch: pytest.MonkeyPatch
) -> None:
    faults: list[tuple[str, BaseException]] = []
    runs = _runs(tmp_path, faults)
    failed = threading.Event()
    release = threading.Event()
    real_rmtree = one_shot_runs.shutil.rmtree

    def held_cleanup(path: Any, *, ignore_errors: bool = False) -> None:
        failed.set()
        release.wait(10)
        real_rmtree(path, ignore_errors=ignore_errors)

    monkeypatch.setattr(one_shot_runs.shutil, "rmtree", held_cleanup)
    real_join = threading.Thread.join

    def limit_passes(self: threading.Thread, timeout: float | None = None) -> None:
        if self.name.startswith("Thread") and _FailingRuntime.started.wait(5):
            _FailingRuntime.fail.set()
            failed.wait(5)
            return
        real_join(self, timeout)

    monkeypatch.setattr(threading.Thread, "join", limit_passes)
    reached_caller: list[BaseException] = []
    try:
        runs.start("best_of_n_verified", _INPUTS, await_completion=True, timeout_seconds=0.3)
    except BaseException as exc:
        reached_caller.append(exc)
    finally:
        release.set()
        monkeypatch.undo()
    for _ in range(100):
        if faults or reached_caller and not isinstance(reached_caller[0], TimeoutError):
            break
        threading.Event().wait(0.05)
    told = len(faults) + (0 if isinstance(reached_caller[0], TimeoutError) else 1)
    assert told == 1, (reached_caller, faults)


def test_a_started_composite_and_a_run_report_say_their_answers() -> None:
    composite = StartedComposite("pair_coding", "s_b", "s_r", "/b", "/r")
    assert list(composite.answer().items()) == [
        ("application", "pair_coding"),
        ("builder_session_id", "s_b"),
        ("reviewer_session_id", "s_r"),
        ("builder_record", "/b"),
        ("reviewer_record", "/r"),
    ]
    report = RunReport("r_1", "finalised", Path("/rec"), 1.5, {"rounds": 1})
    assert list(report.answer("best_of_n_verified").items()) == [
        ("run_id", "r_1"),
        ("status", "finalised"),
        ("record_root", "/rec"),
        ("elapsed_seconds", 1.5),
        ("application", "best_of_n_verified"),
        ("output", {"rounds": 1}),
    ]
    assert "output" not in RunReport("r_2", "running", Path("/rec"), 0.0, None).answer("x")


class _FinishingRuntime:
    def __init__(self, record_root: Path, **settings: object) -> None:
        pass

    async def run(self, factory: object, name: str | None = None) -> Any:
        return SimpleNamespace(status=RunStatus.FINALISED)


def _reporting_runs(
    tmp_path: Path, started: list[tuple[str, str, bool]], finished: list[tuple[str, str, str, int]]
) -> OneShotRuns:
    return OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: None,
        on_started=lambda run_id, name, awaited: started.append((run_id, name, awaited)),
        on_finished=lambda run_id, name, status, elapsed_ms: finished.append(
            (run_id, name, status, elapsed_ms)
        ),
    )


@pytest.fixture
def finishing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(one_shot_runs, "Runtime", _FinishingRuntime)
    monkeypatch.setitem(
        one_shot_runs.APP_BUILDERS, "best_of_n_verified", lambda responders, inputs, folder: None
    )


@pytest.mark.parametrize("awaited", [True, False])
def test_a_run_reports_its_start_and_its_finish_once_each(
    tmp_path: Path, finishing: None, *, awaited: bool
) -> None:
    started: list[tuple[str, str, bool]] = []
    finished: list[tuple[str, str, str, int]] = []
    runs = _reporting_runs(tmp_path, started, finished)
    begun = runs.start("best_of_n_verified", _INPUTS, await_completion=awaited)
    for _ in range(100):
        if finished:
            break
        threading.Event().wait(0.05)
    assert started == [(begun.run_id, "best_of_n_verified", awaited)]
    assert [(run_id, name, status) for run_id, name, status, _ms in finished] == [
        (begun.run_id, "best_of_n_verified", "finalised")
    ]
    assert finished[0][3] >= 0


class _RaisingRuntime:
    release = threading.Event()
    wait_first = False

    def __init__(self, record_root: Path, **settings: object) -> None:
        pass

    async def run(self, factory: object, name: str | None = None) -> Any:
        if _RaisingRuntime.wait_first:
            await asyncio.to_thread(_RaisingRuntime.release.wait, 10)
        raise ValueError("the run raised")


def _closings(
    tmp_path: Path,
) -> tuple[OneShotRuns, list[tuple[str, str, bool]], list[tuple[str, str, str, int]], list[str]]:
    started: list[tuple[str, str, bool]] = []
    finished: list[tuple[str, str, str, int]] = []
    faulted: list[str] = []
    runs = OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: faulted.append(run_id),
        on_started=lambda run_id, name, awaited: started.append((run_id, name, awaited)),
        on_finished=lambda run_id, name, status, elapsed_ms: finished.append(
            (run_id, name, status, elapsed_ms)
        ),
    )
    return runs, started, finished, faulted


def _wait_for(condition: Any) -> None:
    for _ in range(200):
        if condition():
            return
        threading.Event().wait(0.05)


@pytest.fixture
def raising(monkeypatch: pytest.MonkeyPatch) -> None:
    _RaisingRuntime.release.clear()
    _RaisingRuntime.wait_first = False
    monkeypatch.setattr(one_shot_runs, "Runtime", _RaisingRuntime)
    monkeypatch.setitem(
        one_shot_runs.APP_BUILDERS, "best_of_n_verified", lambda responders, inputs, folder: None
    )


def test_an_awaited_run_that_raises_to_its_waiting_caller_closes_as_failed(
    tmp_path: Path, raising: None
) -> None:
    runs, started, finished, faulted = _closings(tmp_path)
    with pytest.raises(ValueError, match="the run raised"):
        runs.start("best_of_n_verified", _INPUTS, await_completion=True)
    assert [(s[2]) for s in started] == [True]
    assert [(f[0], f[2]) for f in finished] == [(started[0][0], "failed")]
    assert faulted == []


def test_a_background_run_that_raises_closes_with_the_fault_tag_alone(
    tmp_path: Path, raising: None
) -> None:
    runs, started, finished, faulted = _closings(tmp_path)
    runs.start("best_of_n_verified", _INPUTS, await_completion=False)
    _wait_for(lambda: faulted)
    assert faulted == [started[0][0]]
    assert finished == []


def test_an_awaited_run_that_raises_after_its_caller_left_closes_with_the_fault_tag_alone(
    tmp_path: Path, raising: None
) -> None:
    _RaisingRuntime.wait_first = True
    runs, started, finished, faulted = _closings(tmp_path)
    with pytest.raises(TimeoutError):
        runs.start("best_of_n_verified", _INPUTS, await_completion=True, timeout_seconds=0.2)
    _RaisingRuntime.release.set()
    _wait_for(lambda: faulted)
    assert faulted == [started[0][0]]
    assert finished == []


def test_an_awaited_run_that_ends_well_after_its_caller_left_closes_as_finished(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, finishing: None
) -> None:
    gate = threading.Event()

    class Slow(_FinishingRuntime):
        async def run(self, factory: object, name: str | None = None) -> Any:
            await asyncio.to_thread(gate.wait, 10)
            return SimpleNamespace(status=RunStatus.FINALISED)

    monkeypatch.setattr(one_shot_runs, "Runtime", Slow)
    runs, started, finished, faulted = _closings(tmp_path)
    with pytest.raises(TimeoutError):
        runs.start("best_of_n_verified", _INPUTS, await_completion=True, timeout_seconds=0.2)
    gate.set()
    _wait_for(lambda: finished)
    assert [(f[0], f[2]) for f in finished] == [(started[0][0], "finalised")]
    assert faulted == []


def test_a_run_the_stop_refuses_writes_no_start_tag(tmp_path: Path, finishing: None) -> None:
    started: list[tuple[str, str, bool]] = []

    def refuse() -> None:
        raise StoppingError

    runs = OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: None,
        on_started=lambda run_id, name, awaited: started.append((run_id, name, awaited)),
        on_finished=lambda run_id, name, status, elapsed_ms: None,
        refuse_while_stopping=refuse,
    )
    with pytest.raises(StoppingError):
        runs.start("best_of_n_verified", _INPUTS, await_completion=False)
    assert started == []


class _CancelledRuntime:
    def __init__(self, record_root: Path, **settings: object) -> None:
        pass

    async def run(self, factory: object, name: str | None = None) -> Any:
        raise asyncio.CancelledError


@pytest.mark.parametrize("awaited", [True, False])
def test_a_run_whose_task_is_cancelled_closes_as_incomplete_and_not_as_a_fault(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, finishing: None, *, awaited: bool
) -> None:
    monkeypatch.setattr(one_shot_runs, "Runtime", _CancelledRuntime)
    runs, started, finished, faulted = _closings(tmp_path)
    if awaited:
        with pytest.raises(StoppingError):
            runs.start("best_of_n_verified", _INPUTS, await_completion=True)
    else:
        runs.start("best_of_n_verified", _INPUTS, await_completion=False)
        _wait_for(lambda: finished)
    assert [(f[0], f[2]) for f in finished] == [(started[0][0], "incomplete")]
    assert faulted == []


class _Number(Struct, frozen=True):
    value: int


async def _one_number(_input: object) -> Any:
    yield _Number(1)


def _break(_state: None, _event: object) -> None:
    raise ValueError("the view broke")


_BROKEN_VIEW = View(ViewName("broken"), lambda: None, lambda state: state, on=_Number, fold=_break)


def test_a_background_run_that_the_kernel_ends_as_failed_reads_as_failed_with_its_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    producer: Producer[Any, Any] = Producer(_one_number, (_Number,), deterministic=True)
    failing_topology = Topology(
        producers=(producer,),
        views=(_BROKEN_VIEW,),
        initial=(Initial(producer, None),),
    )
    monkeypatch.setitem(
        one_shot_runs.APP_BUILDERS,
        "best_of_n_verified",
        lambda responders, inputs, folder: failing_topology,
    )
    runs, _started, finished, _faulted = _closings(tmp_path)
    begun = runs.start("best_of_n_verified", _INPUTS, await_completion=False)
    _wait_for(lambda: finished)
    assert [status for _id, _name, status, _ms in finished] == ["failed"]
    report = runs.status(begun.run_id)
    assert report.status == "failed"
    assert "the view broke" in report.output["error"]
