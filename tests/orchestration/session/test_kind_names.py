# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 107, repurposed in sprint 513: a kind is its event struct's class name.

The per-kind string constants are gone; consumers compare `Struct.__name__`. What stays pinned here
is the three frozensets in `vocabulary/events.py`: each must enumerate exactly the Structs named
below, and `TOOL_RESULT` and its siblings in `app` must equal their Structs' names.
"""

from __future__ import annotations

import warnings
from pathlib import Path

from substrate_boundary import DeterministicResponder, RunSpec, session_topology
from substrate.agents.tool_loop.events import (
    FINAL_ANSWER,
    TOOL_CALL,
    TOOL_RESULT,
    FinalAnswer,
    ToolCall,
    ToolResult,
)
from orchestration.vocabulary import events as s


def test_session_kinds_enumerate_the_session_structs() -> None:
    structs = (
        s.SessionStarted,
        s.UserMessage,
        s.ModelReply,
        s.Park,
        s.Returned,
        s.SessionEnded,
        s.SessionEndRequested,
        s.TranscriptCompacted,
        s.SessionWarning,
        s.PromptFragment,
        s.PromptComposed,
        s.BackgroundTaskEnded,
        s.InterruptRequested,
        s.SessionChanged,
        s.HarnessToolCall,
        s.HarnessToolResult,
        s.FileWritten,
        s.ModelThinking,
        s.ModelReplyFragment,
        s.LanguageProfile,
        s.LanguageDrift,
        s.TopologyRunStarted,
        s.TopologyRunEnded,
        s.ReportWritten,
    )
    assert s.SESSION_KINDS == frozenset({c.__name__ for c in structs})
    assert len(s.SESSION_KINDS) == 24


def test_turn_end_and_legacy_kinds_enumerate_their_structs() -> None:
    assert s.TURN_END_KINDS == frozenset({s.Returned.__name__, s.Park.__name__})
    assert s.LEGACY_SESSION_KINDS == frozenset({s.Park.__name__, FinalAnswer.__name__})


def test_app_kind_strings_are_their_struct_names() -> None:
    assert s.MODEL_REPLY == s.ModelReply.__name__
    assert TOOL_CALL == ToolCall.__name__
    assert TOOL_RESULT == ToolResult.__name__
    assert FINAL_ANSWER == FinalAnswer.__name__


def test_the_topology_writes_only_declared_kinds_and_declares_what_it_injects() -> None:
    for run in (None, RunSpec(worktree=Path("/none"), base="", first_message="first")):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            registration = session_topology(
                driver=DeterministicResponder(0),
                driver_name="deterministic",
                driver_context_tokens=32768,
                seed="",
                tools={},
                session_id="s_kinds",
                workspace_path="/none",
                bundle="session",
                language=True,
                run=run,
            ).to_registration()
        written = {kind for kind in registration.producer_kinds.values() for kind in kind.schemas}
        assert written - s.SESSION_KINDS == {ToolCall.__name__, ToolResult.__name__}
        assert "ToolProgress" in registration.external_kinds
