# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each application's CI-mode factory runs deterministic and finalises, and the record carries the
application's terminal envelope."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from application_ci_topologies import APPLICATION_CI_TOPOLOGIES
from substrate import RUN_FINALISED, RUN_STARTED, Runtime, read_record

APPLICATION_NAMES = ("fanout_review", "best_of_n_verified", "research_sweep")


@pytest.mark.parametrize("name", APPLICATION_NAMES)
def test_application_ci_factory_is_present(name: str) -> None:
    assert name in APPLICATION_CI_TOPOLOGIES, f"{name!r} missing from the CI factories"


@pytest.mark.parametrize("name", APPLICATION_NAMES)
def test_application_ci_factory_runs_to_finalised(name: str, tmp_path: Path) -> None:
    factory = APPLICATION_CI_TOPOLOGIES[name]
    record_root = tmp_path / name
    asyncio.run(Runtime(record_root).run(factory()))
    envelopes = list(read_record(record_root))
    assert envelopes, f"{name!r} produced an empty record"
    assert envelopes[0]["kind"] == RUN_STARTED
    assert envelopes[-1]["kind"] == RUN_FINALISED, (
        f"{name!r} did not finalise; tail was {envelopes[-1]['kind']!r}"
    )


def test_fanout_review_ci_emits_review_subject_and_verdict(tmp_path: Path) -> None:
    factory = APPLICATION_CI_TOPOLOGIES["fanout_review"]
    record_root = tmp_path / "fanout"
    asyncio.run(Runtime(record_root).run(factory()))
    kinds = {env["kind"] for env in read_record(record_root)}
    assert "ReviewSubject" in kinds
    assert "VerdictRendered" in kinds


def test_best_of_n_verified_ci_emits_solved_or_exhausted(tmp_path: Path) -> None:
    factory = APPLICATION_CI_TOPOLOGIES["best_of_n_verified"]
    record_root = tmp_path / "bon"
    asyncio.run(Runtime(record_root).run(factory()))
    kinds = {env["kind"] for env in read_record(record_root)}
    assert "Solved" in kinds or "Exhausted" in kinds
