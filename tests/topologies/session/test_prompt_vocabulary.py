# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Session-vocabulary v0.2 lock — PromptFragment + PromptComposed + PromptSource StrEnum.

Locks the Struct field shape, msgspec round-trip, and the kind-name/enum
integrity. The composer at `session/composer.py` emits PromptComposed;
the six fragment producers under `session/*_producer.py` emit PromptFragment.
"""

from __future__ import annotations

import msgspec

from topologies.session.events import PromptComposed
from topologies.session.events import PromptFragment
from topologies.session.events import BackgroundTaskEnded
from topologies.session.events import FileWritten
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import InterruptRequested
from topologies.session.events import LanguageDrift
from topologies.session.events import LanguageProfile
from topologies.session.events import ModelReply
from topologies.session.events import ModelReplyFragment
from topologies.session.events import ModelThinking
from topologies.session.events import Park
from topologies.session.events import ReportWritten
from topologies.session.events import Returned
from topologies.session.events import SessionChanged
from topologies.session.events import SessionEnded
from topologies.session.events import SessionEndRequested
from topologies.session.events import SessionStarted
from topologies.session.events import SessionWarning
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TopologyRunStarted
from topologies.session.events import TranscriptCompacted
from topologies.session.events import UserMessage
from topologies.session.events import SESSION_KINDS
from topologies.session.events import is_session_kind
from topologies.session.session_vocabulary.prompt_sources import PromptSource
from topologies.session import events


def test_prompt_fragment_round_trips_through_msgspec() -> None:
    f = PromptFragment(
        source=PromptSource.ROLE,
        text="You are a code reviewer.",
        precedence=0,
        provenance={"role_name": "reviewer", "resolved_from": "/tmp/prompts/reviewer.md"},
    )
    raw = msgspec.to_builtins(f)
    assert raw == {
        "source": "role",
        "text": "You are a code reviewer.",
        "precedence": 0,
        "provenance": {"role_name": "reviewer", "resolved_from": "/tmp/prompts/reviewer.md"},
    }
    rebuilt = msgspec.convert(raw, PromptFragment)
    assert rebuilt == f


def test_prompt_composed_round_trips_through_msgspec() -> None:
    c = PromptComposed(
        text="alpha\n\nbravo\n\ncharlie",
        fragment_seqs=(3, 7, 12),
        total_tokens=6,
        strategy="precedence_join",
    )
    encoded = msgspec.json.encode(c)
    rebuilt = msgspec.json.decode(encoded, type=PromptComposed)
    assert rebuilt == c
    raw = msgspec.to_builtins(c)
    assert raw["text"] == "alpha\n\nbravo\n\ncharlie"
    assert tuple(raw["fragment_seqs"]) == (3, 7, 12)
    assert raw["total_tokens"] == 6
    assert raw["strategy"] == "precedence_join"


def test_prompt_composed_empty_cohort_shape() -> None:
    c = PromptComposed(text="", fragment_seqs=(), total_tokens=0, strategy="precedence_join")
    raw = msgspec.to_builtins(c)
    assert tuple(raw["fragment_seqs"]) == ()
    assert raw["text"] == ""
    assert raw["total_tokens"] == 0
    encoded = msgspec.json.encode(c)
    rebuilt = msgspec.json.decode(encoded, type=PromptComposed)
    assert rebuilt.fragment_seqs == ()


def test_kind_name_constants_match_struct_qualnames() -> None:
    expected = {
        "SessionStarted": SessionStarted,
        "UserMessage": UserMessage,
        "ModelReply": ModelReply,
        "Park": Park,
        "Returned": Returned,
        "SessionEnded": SessionEnded,
        "SessionEndRequested": SessionEndRequested,
        "TranscriptCompacted": TranscriptCompacted,
        "SessionWarning": SessionWarning,
        "PromptFragment": PromptFragment,
        "PromptComposed": PromptComposed,
        "BackgroundTaskEnded": BackgroundTaskEnded,
        "InterruptRequested": InterruptRequested,
        "SessionChanged": SessionChanged,
        "HarnessToolCall": HarnessToolCall,
        "HarnessToolResult": HarnessToolResult,
        "FileWritten": FileWritten,
        "ModelThinking": ModelThinking,
        "ModelReplyFragment": ModelReplyFragment,
        "LanguageProfile": LanguageProfile,
        "LanguageDrift": LanguageDrift,
        "TopologyRunStarted": TopologyRunStarted,
        "TopologyRunEnded": TopologyRunEnded,
        "ReportWritten": ReportWritten,
    }
    for kind, struct in expected.items():
        assert kind == struct.__name__
        assert kind in SESSION_KINDS


def test_session_kinds_frozenset_includes_the_two_v02_names() -> None:
    assert PromptFragment.__name__ in SESSION_KINDS
    assert PromptComposed.__name__ in SESSION_KINDS
    assert is_session_kind(PromptFragment.__name__)
    assert is_session_kind(PromptComposed.__name__)
    assert "SessionStarted" in SESSION_KINDS
    assert "UserMessage" in SESSION_KINDS


def test_session_kinds_is_exactly_the_session_structs() -> None:
    payload_parts = {"Attachment", "RunSession"}
    structs = {
        name
        for name, obj in vars(events).items()
        if isinstance(obj, type)
        and issubclass(obj, msgspec.Struct)
        and obj.__module__ == events.__name__
        and name not in payload_parts
    }
    assert structs == set(SESSION_KINDS)
    assert is_session_kind("BackgroundTaskEnded")
