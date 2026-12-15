# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The prompt sources a session composes, and the sets that group them."""

from __future__ import annotations

from enum import StrEnum
from typing import Final


class PromptSource(StrEnum):
    PER_TURN = "per_turn"
    ROLE = "role"
    BUNDLE_METHODOLOGY = "bundle_methodology"
    BUNDLE_STYLE = "bundle_style"
    BASELINE = "baseline"
    MEMORY = "memory"
    SKILL = "skill"
    PARENT_CONTEXT = "parent_context"
    CONTINUED_SESSION = "continued_session"
    TOOLS_SUITE = "tools_suite"
    CONTROL = "control"
    USER_MESSAGE = "user_message"
    INTERRUPT = "interrupt"


SESSION_OPEN_SOURCES: Final[frozenset[PromptSource]] = frozenset(
    {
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
)


TURN_SCOPED_SOURCES: Final[frozenset[PromptSource]] = frozenset(
    {
        PromptSource.USER_MESSAGE,
        PromptSource.INTERRUPT,
    }
)


PROMPT_SOURCES: Final[frozenset[PromptSource]] = frozenset(PromptSource)


SYSTEM_SOURCES: Final[frozenset[PromptSource]] = frozenset(
    {PromptSource.BUNDLE_STYLE, PromptSource.CONTROL, PromptSource.BASELINE}
)


CACHE_LAYOUT_SOURCES: Final[frozenset[PromptSource]] = frozenset(
    {
        PromptSource.ROLE,
        PromptSource.BUNDLE_METHODOLOGY,
        PromptSource.MEMORY,
        PromptSource.TOOLS_SUITE,
    }
)


LEGACY_PROMPT_SOURCES: Final[dict[str, PromptSource]] = {
    "bundle_personality": PromptSource.BUNDLE_STYLE,
}


def parse_prompt_source(raw: str) -> PromptSource | None:
    legacy = LEGACY_PROMPT_SOURCES.get(raw)
    if legacy is not None:
        return legacy
    try:
        return PromptSource(raw)
    except ValueError:
        return None


def is_prompt_source(source: str) -> bool:
    return parse_prompt_source(source) is not None


__all__ = [
    "PromptSource",
    "PROMPT_SOURCES",
    "SYSTEM_SOURCES",
    "CACHE_LAYOUT_SOURCES",
    "SESSION_OPEN_SOURCES",
    "TURN_SCOPED_SOURCES",
    "is_prompt_source",
    "parse_prompt_source",
    "LEGACY_PROMPT_SOURCES",
]
