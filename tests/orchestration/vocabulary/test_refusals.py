# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each refusal of a one-shot run carries its own words, which the route and the tool both read."""

from __future__ import annotations

from topologies.session.session_vocabulary.refusals import BuilderFailed
from topologies.session.session_vocabulary.refusals import MissingInput
from topologies.session.session_vocabulary.refusals import NoBuilder
from topologies.session.session_vocabulary.refusals import SessionApplication
from topologies.session.session_vocabulary.refusals import UnknownApplication
from topologies.session.session_vocabulary.refusals import UnknownRun


def test_each_refusal_says_what_it_refused() -> None:
    assert str(UnknownApplication("nothing")) == "unknown application 'nothing'"
    assert str(SessionApplication("daily")) == (
        "application 'daily' has runs='session'; open it via POST /api/session "
        "(session-shape apps do not dispatch through /run)"
    )
    assert str(NoBuilder("fanout")) == (
        "application 'fanout' has no dispatch builder in APP_BUILDERS; "
        "the manifest parses but no runner is wired"
    )
    assert str(NoBuilder("pair", composite=True)) == (
        "composite application 'pair' has no builder in COMPOSITE_APP_BUILDERS"
    )
    assert str(UnknownRun("r_1")) == "unknown run_id 'r_1' (started via await_completion=false?)"
    assert str(MissingInput("missing required input 'task'")) == "missing required input 'task'"
    assert str(BuilderFailed("ValueError: bad")) == "ValueError: bad"
