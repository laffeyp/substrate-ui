# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the history's scale comes from what the first model call of a command-line driver
reports."""

from __future__ import annotations

from substrate import Event
from topologies.session.views.projections import TURN_HISTORY


def test_the_history_view_scales_by_the_first_call() -> None:
    view = TURN_HISTORY.for_new_run()
    view.update(
        Event(
            seq=1,
            kind="PromptComposed",
            schema="",
            producer=None,
            t=0.0,
            payload={"total_tokens": 1000},
        )
    )
    view.update(
        Event(
            seq=2,
            schema="",
            producer=None,
            t=0.0,
            kind="ModelReply",
            payload={
                "usage": {
                    "estimated": False,
                    "prompt_tokens": 50_000,
                    "first_call_prompt_tokens": 2000,
                }
            },
        )
    )
    state = view.value()
    assert state.first_call_scale == 2.0
    assert (state.reported_tokens, state.counted_tokens) == (50_000, 1000)
