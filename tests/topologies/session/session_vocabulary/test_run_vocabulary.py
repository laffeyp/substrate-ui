# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the events and constants of the runs a session starts."""

from __future__ import annotations

from topologies.session.events import ReportWritten
from topologies.session.events import SESSION_KINDS
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TopologyRunStarted
from topologies.session.session_vocabulary.kinds import RUN_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import RunOutcome
from topologies.session.session_vocabulary.kinds import RunRole


def test_the_outcomes_and_roles() -> None:
    assert [o.value for o in RunOutcome] == ["done", "failed", "stopped"]
    assert [r.value for r in RunRole] == ["worker", "reviewer"]
    assert RUN_SLASH_SOURCE == "run"
    assert {
        TopologyRunStarted.__name__,
        TopologyRunEnded.__name__,
        ReportWritten.__name__,
    } <= SESSION_KINDS
