# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Every scene by name, in the order they are played."""

from __future__ import annotations

from scene import SceneFunction
from scenes_agent import agent_turns
from scenes_attachments import attachments
from scenes_fields import every_field
from scenes_records import event_streams, record_views
from scenes_refusals import refusals
from scenes_runs import application_runs, pair
from scenes_session import damaged_record, session_deleted, session_life
from scenes_shutdown import sigterm_with_application_runs, sigterm_with_turns, sigterm_with_work
from scenes_work import (
    delegate_child,
    held_run,
    held_run_deleted,
    held_run_ended,
    interrupts,
    tree_deleted,
    tree_ended,
)

SCENES: dict[str, SceneFunction] = {
    "session_life": session_life,
    "session_deleted": session_deleted,
    "damaged_record": damaged_record,
    "delegate_child": delegate_child,
    "held_run": held_run,
    "held_run_ended": held_run_ended,
    "held_run_deleted": held_run_deleted,
    "tree_ended": tree_ended,
    "tree_deleted": tree_deleted,
    "interrupts": interrupts,
    "application_runs": application_runs,
    "pair": pair,
    "refusals": refusals,
    "agent_turns": agent_turns,
    "record_views": record_views,
    "event_streams": event_streams,
    "every_field": every_field,
    "attachments": attachments,
    "sigterm_with_turns": sigterm_with_turns,
    "sigterm_with_work": sigterm_with_work,
    "sigterm_with_application_runs": sigterm_with_application_runs,
}
