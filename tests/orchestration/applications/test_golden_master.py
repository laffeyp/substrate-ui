# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Golden Master over the committed CI-mode records of the `session` and `daily` topologies.

A fresh `ci_mode` run is `first_divergence`-equivalent to the record committed under
`fixtures/records/<name>/ci_mode.record`. Equivalence is the comparator with an empty name map;
it is asserted to agree with `first_divergence` alongside every comparison.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from substrate import all_divergences, first_divergence
from substrate.agents.testing.time_budget import run_as_recorded
from support.ci_session import calculator_ci_session

_RECORDS = Path(__file__).resolve().parents[1] / "fixtures" / "records"
_EXPECTED_2 = frozenset({"daily", "session"})


def _record_directories() -> list[str]:
    return sorted(p.parent.name for p in _RECORDS.glob("*/ci_mode.record"))


_RECORD_DIRS: list[str] = _record_directories()


def test_exactly_two_session_topologies_with_committed_records() -> None:
    assert len(_RECORD_DIRS) == 2, (
        f"expected 2 committed ci_mode.record directories under {_RECORDS}, "
        f"found {len(_RECORD_DIRS)}: {_RECORD_DIRS}"
    )
    assert set(_RECORD_DIRS) == _EXPECTED_2, (
        f"committed record directories differ from the card's 2 names; "
        f"missing {_EXPECTED_2 - set(_RECORD_DIRS)}, extra {set(_RECORD_DIRS) - _EXPECTED_2}"
    )


@pytest.mark.parametrize("topology", _RECORD_DIRS)
async def test_fresh_ci_run_matches_committed_record(topology: str, tmp_path: Path) -> None:
    committed = _RECORDS / topology / "ci_mode.record"
    assert committed.exists(), f"{topology}: committed record missing at {committed}"

    fresh = tmp_path / f"{topology}-fresh"
    envelopes = await run_as_recorded(fresh, calculator_ci_session)

    diffs = all_divergences(envelopes, committed, {})
    first = first_divergence(envelopes, committed)
    assert (diffs == []) == (first is None), (
        f"{topology}: comparator and first_divergence disagree — "
        f"all_divergences={[(d.seq, d.field) for d in diffs]}, first_divergence={first}"
    )
    assert diffs == [], (
        f"{topology}: fresh ci_mode run diverges from its committed record at "
        f"{[(d.seq, d.field) for d in diffs]} (first at seq {first})"
    )
