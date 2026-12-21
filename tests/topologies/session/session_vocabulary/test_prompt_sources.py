# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the sources a prompt is made of: their names, the old name one had, and which of them
open a session."""

from __future__ import annotations

from topologies.session.session_vocabulary.prompt_sources import PROMPT_SOURCES
from topologies.session.session_vocabulary.prompt_sources import SESSION_OPEN_SOURCES
from topologies.session.session_vocabulary.prompt_sources import TURN_SCOPED_SOURCES
from topologies.session.session_vocabulary.prompt_sources import PromptSource
from topologies.session.session_vocabulary.prompt_sources import is_prompt_source
from topologies.session.session_vocabulary.prompt_sources import parse_prompt_source


def test_prompt_source_enum_has_all_v02_plus_interrupt_values() -> None:
    expected = {
        PromptSource.PER_TURN,
        PromptSource.ROLE,
        PromptSource.BUNDLE_METHODOLOGY,
        PromptSource.BUNDLE_STYLE,
        PromptSource.BASELINE,
        PromptSource.MEMORY,
        PromptSource.SKILL,
        PromptSource.PARENT_CONTEXT,
        PromptSource.CONTINUED_SESSION,
        PromptSource.TOOLS_SUITE,
        PromptSource.CONTROL,
        PromptSource.USER_MESSAGE,
        PromptSource.INTERRUPT,
    }
    assert PROMPT_SOURCES == expected
    for source in expected:
        assert is_prompt_source(source)
    assert not is_prompt_source("bogus_source_name")
    assert not is_prompt_source("")


def test_prompt_source_string_values_are_the_documented_values() -> None:
    assert PromptSource.PER_TURN == "per_turn"
    assert PromptSource.ROLE == "role"
    assert PromptSource.BUNDLE_METHODOLOGY == "bundle_methodology"
    assert PromptSource.BUNDLE_STYLE == "bundle_style"
    assert is_prompt_source("bundle_personality")
    assert PromptSource.PARENT_CONTEXT == "parent_context"
    assert PromptSource.TOOLS_SUITE == "tools_suite"
    assert PromptSource.USER_MESSAGE == "user_message"


def test_session_open_and_turn_scoped_partition_prompt_sources() -> None:
    assert SESSION_OPEN_SOURCES == {
        PromptSource.PER_TURN,
        PromptSource.ROLE,
        PromptSource.BUNDLE_METHODOLOGY,
        PromptSource.BUNDLE_STYLE,
        PromptSource.BASELINE,
        PromptSource.MEMORY,
        PromptSource.SKILL,
        PromptSource.TOOLS_SUITE,
        PromptSource.PARENT_CONTEXT,
        PromptSource.CONTINUED_SESSION,
        PromptSource.CONTROL,
    }
    assert TURN_SCOPED_SOURCES == {
        PromptSource.USER_MESSAGE,
        PromptSource.INTERRUPT,
    }
    assert SESSION_OPEN_SOURCES.isdisjoint(TURN_SCOPED_SOURCES)
    assert SESSION_OPEN_SOURCES | TURN_SCOPED_SOURCES == PROMPT_SOURCES


def test_parse_prompt_source_maps_the_old_name() -> None:
    assert parse_prompt_source("bundle_personality") == "bundle_style"
    assert parse_prompt_source("bogus") is None
