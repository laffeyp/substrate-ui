# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Session termination policies and validation."""

from __future__ import annotations

from substrate import (
    RegistrationError,
    TerminationPolicy,
    any_of,
    finalise_on,
    pause_await_input,
)
from topologies.session.topology_configuration import SessionConfig
from topologies.session.events import ReportWritten
from topologies.session.events import SessionEnded
from topologies.session.events import UserMessage
from topologies.session.predicates import turn_has_returned


def refuse_all_completed(policy: TerminationPolicy) -> None:
    if any(not leaf.resumable for leaf in policy.leaves()):
        raise RegistrationError(
            "session_topology termination policy contains `all_completed` "
            f"(name={policy.name!r}). A pausable topology on all_completed hangs on "
            "resume — the paused Producer's ProducerStarted has no durable end, so "
            "started > ended forever. See kernel/policies.py::all_completed. Compose "
            "with quiescence or threshold_count instead."
        )


def session_termination(config: SessionConfig) -> TerminationPolicy:
    if config.termination is not None:
        return config.termination
    if config.run is not None:
        return any_of(finalise_on(ReportWritten.__name__), finalise_on(SessionEnded.__name__))
    return any_of(
        pause_await_input(when=turn_has_returned, resume_condition=UserMessage.__name__),
        finalise_on(SessionEnded.__name__),
    )
