# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`run_graph`, `replay`, `assert_replayable`, `view_at` and `decisions_between` read through
`Record`, on the parked-session fixture.

Each gives one result for an opened `Record`, a record path and an envelope list.
"""

from collections import Counter
from pathlib import Path

import pytest
from substrate import (
    KindCount,
    Record,
    assert_replayable,
    decisions_between,
    read_record,
    replay,
    run_graph,
    view_at,
)

RECORDS = [Path(__file__).resolve().parents[1] / "fixtures" / "parked_session.record"]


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
        for kind, n in counts.items():
            assert view_at(source, last, KindCount(kind)) == n
        mid = last // 2
        for kind in counts:
            expected = sum(1 for e in envs if e["kind"] == kind and e["seq"] <= mid)
            assert view_at(source, mid, KindCount(kind)) == expected


@pytest.mark.parametrize("path", RECORDS, ids=lambda p: p.name)
def test_replay_verdict_is_the_same_through_assert_replayable(path: Path) -> None:
    r2 = replay(Record.open(path), "2")
    assert r2.mismatches == () and r2.decisions_verified > 0
    assert assert_replayable(Record.open(path), "2") == r2
