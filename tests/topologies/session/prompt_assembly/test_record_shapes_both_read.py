# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the older and the newer way of recording a turn give the same transcript."""

from __future__ import annotations


from topologies.session.prompt_assembly import model_prompt as t
from support.turn_shapes import NEW
from support.turn_shapes import OLD


def test_both_shapes_render_the_same_transcript() -> None:
    old = "\n".join(["SEED", *t.render_turns(t.group_by_turn(OLD))])
    new = "\n".join(["SEED", *t.render_turns(t.group_by_turn(NEW))])
    assert old == new, (old, new)
    assert old.count("It is 5.") == 1 and old.count("Any time.") == 1
