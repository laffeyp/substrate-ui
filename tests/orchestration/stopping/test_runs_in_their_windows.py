# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A run held inside each window the stop can open on it: registered but not yet on a loop, asked
whether the stop has begun, and registered but not yet started. The sweep sees the run or the run
is refused; a run on its way up is stopped within the same grace; liveness is the run's done
event."""

from __future__ import annotations

import asyncio
import threading
import time
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any

import pytest
from msgspec import Struct
from topologies.session.session_management import state_folders
from backend.applications.builders import APP_BUILDERS
from backend.applications.catalog import load_manifests
from backend.applications.one_shot_runs import OneShotRuns
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs.run_table import RunTable
from topologies.session.events import RunSession
from topologies.session.exceptions import StoppingError
from topologies.session.exceptions import UnknownRunError
from substrate import Initial, Producer, Topology, quiescence

PARENT = ParentLink("s_00000000000000d1")
INPUTS = {"task": "held", "drafter_model": "deterministic", "verify_model": "deterministic"}


class Slept(Struct, frozen=True):
    value: int


def sleeping_topology() -> Topology:
    async def sleep_a_minute(_input: Any) -> AsyncIterator[Slept]:
        await asyncio.sleep(60)
        yield Slept(value=1)

    producer: Producer[Any, Any] = Producer(sleep_a_minute, (Slept,))
    return Topology(
        producers=(producer,),
        triggers=(),
        initial=(Initial(producer, None),),
        termination=quiescence(),
    )


def one_shot_runs(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    refuse: Callable[[], None] | None = None,
) -> OneShotRuns:
    monkeypatch.setitem(
        APP_BUILDERS, "best_of_n_verified", lambda responders, inputs, folder: sleeping_topology()
    )
    return OneShotRuns(
        applications=lambda: load_manifests(),
        responders=Responders(CliVersions(), OllamaProbe(), lambda: tmp_path / "sessions"),
        catalog=lambda: None,
        on_fault=lambda run_id, exc, where: None,
        on_started=lambda run_id, name, awaited: None,
        on_finished=lambda run_id, name, status, elapsed_ms: None,
        refuse_while_stopping=refuse,
    )


def until(condition: Callable[[], bool], seconds: float = 10.0) -> bool:
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if condition():
            return True
        time.sleep(0.01)
    return False


def capture(raised: list[BaseException], work: Callable[[], object]) -> Callable[[], None]:
    def run() -> None:
        try:
            work()
        except BaseException as exc:  # noqa: BLE001
            raised.append(exc)

    return run


def held_in_the_check() -> tuple[Callable[[], None], threading.Event, threading.Event]:
    reached, release = threading.Event(), threading.Event()

    def check() -> None:
        reached.set()
        release.wait(30)
        raise StoppingError

    return check, reached, release


@pytest.mark.timeout(30)
def test_a_held_run_that_gets_its_loop_after_the_stop_began_is_stopped(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    table = RunTable()
    release = threading.Event()
    real = RunTable._run_on_thread

    def late(held: Any, body: Any) -> None:
        release.wait(30)
        real(held, body)

    monkeypatch.setattr(RunTable, "_run_on_thread", staticmethod(late))
    starter = threading.Thread(
        target=lambda: table.start(
            PARENT,
            "r_late",
            "build",
            [RunSession("s_r_late", "worker", str(tmp_path / "record"))],
            sleeping_topology(),
            tmp_path / "record",
        )
    )
    starter.start()
    try:
        assert until(table.in_flight)
        threading.Timer(1.2, release.set).start()
        table.stop_every_run(2.0)
        starter.join(10)
        assert not table.in_flight()
    finally:
        release.set()
        starter.join(10)
        table.stop_every_run(2.0)


@pytest.mark.timeout(30)
def test_an_application_run_that_gets_its_loop_after_the_stop_began_is_stopped(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    release = threading.Event()
    real = OneShotRuns._execute

    def late(self: OneShotRuns, *arguments: Any) -> Any:
        release.wait(30)
        return real(self, *arguments)

    monkeypatch.setattr(OneShotRuns, "_execute", late)
    runs = one_shot_runs(tmp_path, monkeypatch)
    runs.start("best_of_n_verified", INPUTS, await_completion=False)
    try:
        assert runs.in_flight()
        threading.Timer(0.5, release.set).start()
        runs.stop_every_run(2.0)
        assert not runs.in_flight()
    finally:
        release.set()
        runs.stop_every_run(2.0)


@pytest.mark.timeout(30)
def test_a_held_run_is_in_the_table_while_its_check_is_made_and_leaves_it_when_refused(
    tmp_path: Path,
) -> None:
    check, reached, release = held_in_the_check()
    table = RunTable(check)
    raised: list[BaseException] = []
    starter = threading.Thread(
        target=capture(
            raised,
            lambda: table.start(
                PARENT, "r_checked", "build", [], sleeping_topology(), tmp_path / "record"
            ),
        )
    )
    starter.start()
    try:
        assert reached.wait(10)
        assert table.in_flight()
    finally:
        release.set()
        starter.join(10)
    assert len(raised) == 1 and isinstance(raised[0], StoppingError)
    assert not table.in_flight()
    assert table.listing(PARENT) == []


@pytest.mark.timeout(30)
def test_an_application_run_is_in_the_table_while_its_check_is_made_and_leaves_it_when_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    check, reached, release = held_in_the_check()
    runs = one_shot_runs(tmp_path, monkeypatch, check)
    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    raised: list[BaseException] = []
    starter = threading.Thread(
        target=capture(
            raised, lambda: runs.start("best_of_n_verified", INPUTS, await_completion=False)
        )
    )
    starter.start()
    try:
        assert reached.wait(10)
        assert runs.in_flight()
    finally:
        release.set()
        starter.join(10)
    assert len(raised) == 1 and isinstance(raised[0], StoppingError)
    assert not runs.in_flight()
    assert set(state_folders.runs_dir().glob("s_topo_*.record")) == earlier


@pytest.mark.timeout(30)
def test_a_registered_run_is_live_until_its_done_event_is_set_and_is_not_forgotten_before(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = one_shot_runs(tmp_path, monkeypatch)
    done = threading.Event()
    runs.register(
        "s_topo_registered",
        {
            "record_root": tmp_path / "registered.record",
            "started_at": 0.0,
            "application": "best_of_n_verified",
            "done": done,
        },
    )
    assert runs.is_live("s_topo_registered")
    runs.start("best_of_n_verified", INPUTS, await_completion=False)
    try:
        assert runs.is_live("s_topo_registered")
        done.set()
        assert not runs.is_live("s_topo_registered")
        runs.start("best_of_n_verified", INPUTS, await_completion=False)
        with pytest.raises(UnknownRunError):
            runs.status("s_topo_registered")
    finally:
        runs.stop_every_run(2.0)
