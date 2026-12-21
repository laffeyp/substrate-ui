# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A run that sleeps, and a check that holds its start, for the windows a stop can open on a run."""

from __future__ import annotations

import asyncio
import threading
from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any

import pytest
from msgspec import Struct
from backend.applications.builders import APP_BUILDERS
from backend.applications.catalog import load_manifests
from backend.applications.one_shot_runs import OneShotRuns
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.exceptions import StoppingError
from substrate import Initial, Producer, Topology, quiescence

PARENT = ParentLink("s_00000000000000d1")
INPUTS = {"task": "held", "drafter_model": "deterministic", "verify_model": "deterministic"}


class Slept(Struct, frozen=True):
    value: int


def sleeping_topology() -> Topology:
    async def sleep_a_minute(_input: object) -> AsyncIterator[Slept]:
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


def capture(raised: list[BaseException], work: Callable[[], object]) -> Callable[[], None]:
    def run() -> None:
        try:
            work()
        except BaseException as exc:  # noqa: BLE001 — a thread: the test asserts on it
            raised.append(exc)

    return run


def waiting_check() -> tuple[Callable[[], None], threading.Event, threading.Event]:
    reached, release = threading.Event(), threading.Event()

    def check() -> None:
        reached.set()
        release.wait(30)

    return check, reached, release


def held_in_the_check() -> tuple[Callable[[], None], threading.Event, threading.Event]:
    wait, reached, release = waiting_check()

    def check() -> None:
        wait()
        raise StoppingError

    return check, reached, release
