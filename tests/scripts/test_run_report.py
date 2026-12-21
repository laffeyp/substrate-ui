# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""How a script that runs a topology reports the run, and where it puts the record."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from msgspec import Struct

from substrate import Initial, Producer, Topology, quiescence, threshold_count
from utils import exit_code, print_report, record_folder


class Finding(Struct, frozen=True):
    note: str


def _finding_line(finding: Finding) -> str:
    return f"  → {finding.note}"


async def _find(_input: None) -> AsyncIterator[Finding]:
    yield Finding(note="the cause")


async def _fail(_input: None) -> AsyncIterator[Finding]:
    yield Finding(note="the cause")
    raise RuntimeError("no model")


def test_a_run_is_reported_by_the_events_that_have_a_line(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    find = Producer(_find, (Finding,))
    topology = Topology(producers=(find,), initial=(Initial(find, None),), termination=quiescence())
    record = tmp_path / "found.record"
    result = asyncio.run(topology.run(record))

    print_report(result, {Finding: _finding_line})

    assert exit_code(result) == 0
    assert capsys.readouterr().out.splitlines() == [
        "status: finalised",
        "  → the cause",
        "",
        f"full replayable record: {record}",
        "view it: uv run --project . python server.py --port 8799  →  http://127.0.0.1:8799/",
    ]


def test_a_run_that_does_not_finalise_exits_1(tmp_path: Path) -> None:
    fail = Producer(_fail, (Finding,))
    topology = Topology(
        producers=(fail,),
        initial=(Initial(fail, None),),
        termination=threshold_count("Finding", 2),
    )

    result = asyncio.run(topology.run(tmp_path / "failed.record"))

    assert exit_code(result) == 1


def test_a_record_with_no_place_given_gets_a_folder_of_its_own() -> None:
    first, second = record_folder(None, "sweep"), record_folder(None, "sweep")

    assert first.name == second.name == "sweep"
    assert first != second and first.parent.is_dir()


def test_a_record_stands_where_it_is_asked_for(tmp_path: Path) -> None:
    assert record_folder(str(tmp_path / "kept"), "sweep") == tmp_path / "kept"
