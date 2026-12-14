# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A fresh `ci_mode` run of each application topology equals its committed record."""

from __future__ import annotations

from pathlib import Path

import pytest
from application_ci_topologies import APPLICATION_CI_TOPOLOGIES, RECORDS, record_path
from substrate import all_divergences, first_divergence
from substrate.testing_support.time_budget import run_as_recorded

_EXPECTED_3 = frozenset({"best_of_n_verified", "fanout_review", "research_sweep"})


def _record_directories() -> list[str]:
    return sorted(p.parent.name for p in RECORDS.glob("*/ci_mode.record"))


_RECORD_DIRS: list[str] = _record_directories()


def test_exactly_three_applications_with_committed_records() -> None:
    assert set(_RECORD_DIRS) == _EXPECTED_3, (
        f"committed record directories differ from the three applications; "
        f"missing {_EXPECTED_3 - set(_RECORD_DIRS)}, extra {set(_RECORD_DIRS) - _EXPECTED_3}"
    )
    assert set(_RECORD_DIRS) == set(APPLICATION_CI_TOPOLOGIES), (
        f"record directories and CI factories disagree; "
        f"directories without a factory {set(_RECORD_DIRS) - set(APPLICATION_CI_TOPOLOGIES)}, "
        f"factories without a directory {set(APPLICATION_CI_TOPOLOGIES) - set(_RECORD_DIRS)}"
    )


@pytest.mark.parametrize("topology", _RECORD_DIRS)
async def test_fresh_ci_run_matches_committed_record(topology: str, tmp_path: Path) -> None:
    committed = record_path(topology)
    assert committed.exists(), f"{topology}: committed record missing at {committed}"

    fresh = tmp_path / f"{topology}-fresh"
    envelopes = await run_as_recorded(fresh, APPLICATION_CI_TOPOLOGIES[topology])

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
