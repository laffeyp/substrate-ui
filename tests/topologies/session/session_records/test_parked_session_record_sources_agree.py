# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record projections give one result for an opened `Record`, a path and an envelope list, on
the parked session."""

from collections import Counter
from pathlib import Path

import pytest
from substrate import (
    Event,
    Record,
    View,
    ViewName,
    assert_replayable,
    decisions_between,
    read_record,
    replay,
    run_graph,
    view_at,
)
from substrate.event import (
    ProducerCompleted,
    ProducerStarted,
    RunStarted,
    TerminationMatched,
    TriggerFired,
)
from topologies.session.events import (
    ModelReply,
    PromptComposed,
    PromptFragment,
    Returned,
    SessionStarted,
    UserMessage,
)

RECORDS = [Path(__file__).resolve().parents[3] / "fixtures" / "parked_session.record"]

HEARD = (
    ModelReply,
    ProducerCompleted,
    ProducerStarted,
    PromptComposed,
    PromptFragment,
    Returned,
    RunStarted,
    SessionStarted,
    TerminationMatched,
    TriggerFired,
    UserMessage,
)


def _counted(counts: Counter[str], event: Event) -> Counter[str]:
    return counts + Counter([event.kind])


def _count_of_each_kind() -> View[Counter[str]]:
    return View(ViewName("kinds"), Counter, Counter, on=HEARD, fold=_counted)


@pytest.mark.parametrize("path", RECORDS, ids=lambda p: p.name)
def test_every_projection_agrees_across_record_path_and_envelope_list(path: Path) -> None:
    envs = list(read_record(path))
    last = envs[-1]["seq"]
    counts = Counter(e["kind"] for e in envs)
    for source in (Record.open(path), path, str(path), envs):
        assert run_graph(source) == run_graph(path)
        for level in ("1", "2", "3a"):
            assert replay(source, level) == replay(path, level)  # type: ignore[arg-type]
        assert replay(source, "1").counts == dict(counts)
        assert replay(source, "1").frame_count == len(envs)
        got = decisions_between(source, 0, last)
        assert [(e.seq, e.kind, e.payload) for e in got] == [
            (e["seq"], e["kind"], e["payload"]) for e in envs if e["kind"].startswith("substrate.")
        ]
        assert [e.seq for e in decisions_between(source, 1, 5)] == [
            e["seq"] for e in envs if 1 <= e["seq"] <= 5 and e["kind"].startswith("substrate.")
        ]
        assert view_at(source, last, _count_of_each_kind()) == counts
        mid = last // 2
        expected = Counter(e["kind"] for e in envs if e["seq"] <= mid)
        assert view_at(source, mid, _count_of_each_kind()) == expected


@pytest.mark.parametrize("path", RECORDS, ids=lambda p: p.name)
def test_replay_verdict_is_the_same_through_assert_replayable(path: Path) -> None:
    r2 = replay(Record.open(path), "2")
    assert r2.mismatches == () and r2.decisions_verified > 0
    assert assert_replayable(Record.open(path), "2") == r2
