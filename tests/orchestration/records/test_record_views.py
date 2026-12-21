# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Tests where the baseline of a record is read: the session's start, or the run's in an old one."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest

from substrate import (
    BLOB_THRESHOLD_BYTES,
    RUN_STARTED,
    Initial,
    Producer,
    Topology,
    read_record,
)
from topologies.session.events import SessionStarted
from topologies.session.session_records.views import PROJECTIONS, read_events_for

MORE_THAN_A_LINE_HOLDS = "+" * (BLOB_THRESHOLD_BYTES + 1)


def _start_of_a_session(baseline: dict[str, Any]) -> SessionStarted:
    return SessionStarted(
        session_id="s_baseline",
        seed="",
        driver_model="deterministic",
        driver_context_tokens=4096,
        tool_suite=(),
        workspace_path="/none",
        workspace_shape="flat",
        bundle=None,
        baseline=baseline,
        parent_session_id=None,
        parent_seq_at_call=None,
    )


async def _start(given: SessionStarted) -> AsyncIterator[SessionStarted]:
    yield given


async def _recorded(baseline: dict[str, Any], record_root: Path) -> None:
    starter = Producer(_start, (SessionStarted,))
    topology = Topology(
        producers=(starter,), initial=(Initial(starter, _start_of_a_session(baseline)),)
    )
    await topology.run(record_root)


@pytest.mark.parametrize("projection", ["topology_graph", "io"])
@pytest.mark.parametrize("diff", ["", MORE_THAN_A_LINE_HOLDS])
async def test_the_baseline_is_the_one_the_session_recorded(
    tmp_path: Path, projection: str, diff: str
) -> None:
    baseline = {"date": "2026-12-19", "git_diff": diff}
    await _recorded(baseline, tmp_path)

    shown = PROJECTIONS[projection](read_events_for(projection, tmp_path))

    assert shown["baseline"] == baseline


async def test_a_long_baseline_is_kept_in_the_blob_store(tmp_path: Path) -> None:
    await _recorded({"git_diff": MORE_THAN_A_LINE_HOLDS}, tmp_path)

    (started,) = [e for e in read_record(tmp_path) if e["kind"] == SessionStarted.__name__]

    assert "$blob" in started["payload"]


def test_the_baseline_of_an_old_record_is_the_runs() -> None:
    started = {"seq": 0, "kind": RUN_STARTED, "payload": {"baseline": {"seed": 7}}}

    assert PROJECTIONS["io"]([started])["baseline"] == {"seed": 7}
