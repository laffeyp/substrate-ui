# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each refusal of a one-shot run carries its own words, which the route and the tool both read."""

from __future__ import annotations

from topologies.session.exceptions import BuilderFailedError
from topologies.session.exceptions import MissingInputError
from topologies.session.exceptions import NoBuilderError
from topologies.session.exceptions import SessionApplicationError
from topologies.session.exceptions import UnknownApplicationError
from topologies.session.exceptions import UnknownRunError


def test_each_refusal_says_what_it_refused() -> None:
    assert str(UnknownApplicationError("nothing")) == "unknown application 'nothing'"
    assert str(SessionApplicationError("daily")) == (
        "application 'daily' has runs='session'; open it via POST /api/session "
        "(session-shape apps do not dispatch through /run)"
    )
    assert str(NoBuilderError("fanout")) == (
        "application 'fanout' has no dispatch builder in APP_BUILDERS; "
        "the manifest parses but no runner is wired"
    )
    assert str(NoBuilderError("pair", composite=True)) == (
        "composite application 'pair' has no builder in COMPOSITE_APP_BUILDERS"
    )
    assert (
        str(UnknownRunError("r_1")) == "unknown run_id 'r_1' (started via await_completion=false?)"
    )
    assert (
        str(MissingInputError("missing required input 'task'")) == "missing required input 'task'"
    )
    assert str(BuilderFailedError("ValueError: bad")) == "ValueError: bad"
