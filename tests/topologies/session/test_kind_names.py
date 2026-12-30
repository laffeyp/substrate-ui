# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that each kind of event is named for its class, and that each set of kinds names every one
of its classes."""

from __future__ import annotations

import warnings
from pathlib import Path

import msgspec
import pytest

from substrate import read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.topology import SessionTopology
from topologies.session.configuration import SessionConfig
from topologies.session import events as s
from topologies.session.events import FinalAnswer, ToolCall, ToolProgress, ToolResult

_OLD_RECORD = (
    Path(__file__).resolve().parents[3]
    / "harness/fixtures/golden_master/records/scripted-session/record"
)


def test_turn_end_and_legacy_kinds_enumerate_their_structs() -> None:
    assert s.TURN_END_KINDS == frozenset({s.Returned.__name__, s.Park.__name__})
    assert s.LEGACY_SESSION_KINDS == frozenset({s.Park.__name__, FinalAnswer.__name__})


def test_the_kind_of_a_model_reply_is_its_struct_name() -> None:
    assert s.MODEL_REPLY == s.ModelReply.__name__


def test_the_topology_writes_only_declared_kinds() -> None:
    for run in (None, RunSpec(worktree=Path("/none"), base="", first_message="first")):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            session = SessionTopology(
                config=SessionConfig(
                    driver=DeterministicResponder(0),
                    driver_name="deterministic",
                    context_window=32768,
                    max_output_tokens=16384,
                    seed="",
                    tools={},
                    session_id="s_kinds",
                    workspace_path="/none",
                    bundle="session",
                    language=True,
                    run=run,
                )
            )
        written = {
            event_type.__name__ for producer in session.producers for event_type in producer.emits
        }
        assert written <= s.SESSION_KINDS
        assert {ToolCall.__name__, ToolProgress.__name__, ToolResult.__name__} <= written


@pytest.mark.parametrize("event_type", [ToolCall, ToolResult, ToolProgress])
def test_a_tool_event_of_an_old_record_reads_as_the_sessions_own(
    event_type: type[msgspec.Struct],
) -> None:
    recorded = [
        event["payload"]
        for event in read_record(_OLD_RECORD, resolve_blobs=True)
        if event["kind"] == event_type.__name__
    ]

    read = [msgspec.convert(payload, event_type) for payload in recorded]

    assert recorded
    assert [msgspec.to_builtins(event) for event in read] == recorded
