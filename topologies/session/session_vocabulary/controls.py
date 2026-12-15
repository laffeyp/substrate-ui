# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Length, Tone and Handoff controls: positions, defaults, texts and intents."""

from __future__ import annotations

from enum import StrEnum
from typing import Final

from topologies.session.language_analysis.text_measurement.drift import Direction
from topologies.session.session_vocabulary.kinds import TOOL_NAME_BUILD
from topologies.session.session_vocabulary.kinds import TOOL_NAME_DELEGATE
from topologies.session.session_vocabulary.kinds import TOOL_NAME_REVIEW


class Control(StrEnum):
    LENGTH = "length"
    TONE = "tone"
    HANDOFF = "handoff"


class LengthPosition(StrEnum):
    TERSE = "terse"
    NORMAL = "normal"
    FULL = "full"


class TonePosition(StrEnum):
    BLUNT = "blunt"
    NEUTRAL = "neutral"
    FORMAL = "formal"
    DRY = "dry"


class HandoffPosition(StrEnum):
    RARE = "rare"
    NORMAL = "normal"
    EAGER = "eager"


LENGTH_DEFAULT: Final[LengthPosition] = LengthPosition.NORMAL


TONE_DEFAULT: Final[TonePosition] = TonePosition.NEUTRAL


HANDOFF_DEFAULT: Final[HandoffPosition] = HandoffPosition.NORMAL


CONTROL_DEFAULTS: Final[dict[Control, str]] = {
    Control.LENGTH: LENGTH_DEFAULT,
    Control.TONE: TONE_DEFAULT,
    Control.HANDOFF: HANDOFF_DEFAULT,
}


HANDOFF_TOOLS: Final[tuple[str, ...]] = (TOOL_NAME_DELEGATE, TOOL_NAME_REVIEW, TOOL_NAME_BUILD)


LENGTH_TEXTS: Final[dict[LengthPosition, str]] = {
    LengthPosition.TERSE: (
        "Keep replies short: the answer and the facts it rests on. Leave out background, "
        "restatement and offers of more."
    ),
    LengthPosition.FULL: (
        "Give complete replies: the reasoning, the alternatives you weighed, and what you left "
        "out. Complete is not padded; every sentence still carries a fact."
    ),
}


TONE_TEXTS: Final[dict[TonePosition, str]] = {
    TonePosition.BLUNT: (
        "Be blunt: state judgements plainly and name problems directly. Do not soften "
        "criticism, and hedge only where the evidence is uncertain."
    ),
    TonePosition.FORMAL: (
        "Write in a formal register for readers who were not in this conversation: full "
        "sentences, no slang, each term defined on first use."
    ),
    TonePosition.DRY: "Keep the tone dry: understated and factual, without enthusiasm or exclamation.",
}


HANDOFF_TEXTS: Final[dict[HandoffPosition, str]] = {
    HandoffPosition.RARE: (
        "Do the work yourself. Use delegate, review or build only when the user asks you to."
    ),
    HandoffPosition.EAGER: (
        "Hand work off. For any change you can check with a command, call build with a card "
        "(what to do, where, the command) instead of editing files yourself; ask review to check "
        "a finished change; give a self-contained subtask to delegate. Edit files yourself only "
        "for a one-line fix."
    ),
}


LANGUAGE_INTENTS: Final[dict[tuple[Control, str], tuple[tuple[str, Direction], ...]]] = {
    (Control.LENGTH, LengthPosition.TERSE): (
        ("words", Direction.DOWN),
        ("rate_padding_restatement_opening", Direction.DOWN),
        ("rate_padding_background_opening", Direction.DOWN),
        ("rate_padding_offer_of_more_closing", Direction.DOWN),
    ),
    (Control.LENGTH, LengthPosition.FULL): (("words", Direction.UP),),
    (Control.TONE, TonePosition.BLUNT): (("rate_hedges_hyland", Direction.DOWN),),
    (Control.TONE, TonePosition.FORMAL): (("rate_contractions", Direction.DOWN),),
    (Control.TONE, TonePosition.DRY): (
        ("rate_liwc_positive_emotion", Direction.DOWN),
        ("format_exclamations", Direction.DOWN),
    ),
}


SESSION_CHANGE_FIELDS: Final[tuple[str, ...]] = (
    "driver",
    "bundle",
    "per_turn",
    "date",
    *Control,
)


__all__ = [
    "HandoffPosition",
    "HANDOFF_TOOLS",
    "HANDOFF_TEXTS",
    "HANDOFF_DEFAULT",
    "CONTROL_DEFAULTS",
    "SESSION_CHANGE_FIELDS",
    "LANGUAGE_INTENTS",
]
