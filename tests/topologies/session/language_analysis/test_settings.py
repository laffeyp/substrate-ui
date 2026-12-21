# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language settings join the library's catalog by measure name; every name must hold."""

from __future__ import annotations

import re

from topologies.session.language_analysis.text_measurement.profile import profile
from topologies.session.language_analysis.text_measurement.catalog import CATALOG
from topologies.session.language_analysis.settings import GROUPS
from topologies.session.language_analysis.settings import RELATION_LANES
from topologies.session.language_analysis.settings import SETTING_SENTENCES
from topologies.session.language_analysis.settings import WATCHED
from topologies.session.language_analysis.settings import Group
from topologies.session.language_analysis.settings import full_explanation
from topologies.session.language_analysis.settings import group_of

MEMBERS = {
    Group.LENGTH: {
        "words",
        "sentence_length_mean",
        "rate_padding_restatement_opening",
        "rate_padding_offer_of_more_closing",
    },
    Group.TONE: {
        "rate_hedges_hyland",
        "rate_boosters_hyland",
        "rate_contractions",
        "rate_liwc_positive_emotion",
        "format_exclamations",
    },
    Group.GUIDANCE: {
        "rate_kobak_style",
        "format_em_dashes",
        "format_bold_spans",
        "format_list_items",
    },
}

NAMES_A_SETTING = re.compile(
    r"\b(terse|blunt|formal|dry) (length|tone)\b|guidance text|length setting|asks? the model",
    re.IGNORECASE,
)


def test_the_watched_measures_carry_their_groups_and_no_other_does() -> None:
    assert set().union(*MEMBERS.values()) == set(WATCHED)
    for group, names in MEMBERS.items():
        assert {name for name, held in GROUPS.items() if held is group} == names


def test_every_name_the_settings_hold_is_a_measure_of_the_catalog() -> None:
    held = {
        "GROUPS": set(GROUPS),
        "SETTING_SENTENCES": set(SETTING_SENTENCES),
        "WATCHED": set(WATCHED),
        "RELATION_LANES": set(RELATION_LANES),
    }
    missing = {table: sorted(names - set(CATALOG)) for table, names in held.items()}
    assert missing == {table: [] for table in held}, missing


def test_every_measure_has_a_group_or_falls_to_other() -> None:
    for name in CATALOG:
        assert group_of(name) is GROUPS.get(name, Group.OTHER), name
    assert {group_of(name) for name in CATALOG} == set(Group)


def test_the_watched_measures_are_profile_measures() -> None:
    names = set(profile("Some text here.").measures)
    assert WATCHED and set(WATCHED) <= names, sorted(set(WATCHED) - names)


def test_the_catalog_names_no_setting_and_the_settings_name_one_each() -> None:
    for measure in CATALOG.values():
        assert not NAMES_A_SETTING.search(measure.explanation), measure.name
    for name, sentence in SETTING_SENTENCES.items():
        assert full_explanation(name, CATALOG[name].explanation).endswith(f" {sentence}"), name
        assert sentence not in CATALOG[name].explanation, name


def test_a_measure_without_a_sentence_keeps_the_catalog_explanation() -> None:
    plain = next(name for name in CATALOG if name not in SETTING_SENTENCES)
    assert full_explanation(plain, CATALOG[plain].explanation) == CATALOG[plain].explanation
