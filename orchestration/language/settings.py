# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program's language settings: the group each measure answers to, the relation lanes, the
watched measures, and the sentence that names a setting, each joined to the library's catalog by
measure name."""

from __future__ import annotations

from enum import StrEnum
from typing import Final


class Group(StrEnum):
    LENGTH = "length"
    TONE = "tone"
    GUIDANCE = "guidance"
    OTHER = "other"


GROUPS: Final[dict[str, Group]] = {
    "words": Group.LENGTH,
    "sentence_length_mean": Group.LENGTH,
    "rate_padding_restatement_opening": Group.LENGTH,
    "rate_padding_offer_of_more_closing": Group.LENGTH,
    "rate_hedges_hyland": Group.TONE,
    "rate_boosters_hyland": Group.TONE,
    "rate_contractions": Group.TONE,
    "rate_liwc_positive_emotion": Group.TONE,
    "format_exclamations": Group.TONE,
    "rate_kobak_style": Group.GUIDANCE,
    "format_em_dashes": Group.GUIDANCE,
    "format_bold_spans": Group.GUIDANCE,
    "format_list_items": Group.GUIDANCE,
}

RELATION_LANES: Final[tuple[str, ...]] = (
    "length_ratio",
    "lexical_echo",
    "phrase_copy_share",
    "phrase_copy_longest_run",
    "ncd",
    "window_lsm",
)

WATCHED: Final[tuple[str, ...]] = (
    "words",
    "sentence_length_mean",
    "rate_padding_restatement_opening",
    "rate_padding_offer_of_more_closing",
    "rate_hedges_hyland",
    "rate_boosters_hyland",
    "rate_contractions",
    "rate_liwc_positive_emotion",
    "format_exclamations",
    "rate_kobak_style",
    "format_em_dashes",
    "format_bold_spans",
    "format_list_items",
)

SETTING_SENTENCES: Final[dict[str, str]] = {
    "words": "The length setting is meant to move it.",
    "sentence_length_mean": "The length and guidance settings can move it.",
    "format_list_items": "The guidance texts prefer prose to lists.",
    "format_bold_spans": "The guidance texts ask for bold only where it marks something.",
    "format_em_dashes": "The guidance texts ask for them sparingly.",
    "format_exclamations": "The dry tone asks for none.",
    "rate_kobak_style": "The guidance texts ask the model to avoid them.",
    "rate_hedges_hyland": (
        "The blunt tone asks the model to hedge only where the evidence is uncertain."
    ),
    "rate_boosters_hyland": "Tone moves how often a claim is pressed this way.",
    "rate_contractions": "The formal tone asks the model to write them out.",
    "rate_liwc_positive_emotion": "The dry tone asks for no enthusiasm.",
    "rate_padding_restatement_opening": "The terse length asks the model to leave them out.",
    "rate_padding_background_opening": "The terse length asks the model to leave out background.",
    "rate_padding_offer_of_more_closing": "The terse length asks the model to leave them out.",
}


def group_of(measure: str) -> Group:
    return GROUPS.get(measure, Group.OTHER)


def full_explanation(measure: str, counted: str) -> str:
    sentence = SETTING_SENTENCES.get(measure)
    return counted if sentence is None else f"{counted} {sentence}"
