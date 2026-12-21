# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a record with style fragments, written before styles had the system channel, still
gives its prompt."""

from __future__ import annotations

from topologies.session.events import PromptFragment
from topologies.session.views.projections import FRAGMENT_COHORT
from topologies.session.session_vocabulary.prompt_sources import parse_prompt_source
from substrate import Event


def _fragment(seq: int, source: str) -> Event:
    return Event(
        seq=seq,
        kind=PromptFragment.__name__,
        schema="",
        producer=None,
        t=0.0,
        payload={"source": source, "text": f"t{seq}", "precedence": 3, "provenance": {}},
    )


def test_a_pre_v04_style_fragment_stays_in_the_cohort() -> None:
    cohort = FRAGMENT_COHORT.for_new_run()
    cohort.update(_fragment(4, "bundle_personality"))
    assert [seq for seq, _ in cohort.value()] == [4]


def test_parse_prompt_source_maps_the_old_name() -> None:
    assert parse_prompt_source("bundle_personality") == "bundle_style"
    assert parse_prompt_source("bogus") is None
