# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K278, K288: model classes (session vocabulary § P.7).

A CLI is a harness agent; an Ollama model is small below 14B parameters, medium below 70B, and
large otherwise. A small model also reads `default-small` and `dellm-small`.
"""

from __future__ import annotations

from topologies.session.model_drivers.model_class import HARNESS_AGENT
from topologies.session.model_drivers.model_class import LARGE
from topologies.session.model_drivers.model_class import MEDIUM
from topologies.session.model_drivers.model_class import SMALL
from topologies.session.model_drivers.model_class import class_variant
from topologies.session.model_drivers.model_class import classify
from topologies.session.model_drivers.model_class import parameter_count


def test_both_reported_forms_parse() -> None:
    assert parameter_count("8.0B") == 8_000_000_000
    assert parameter_count("1042000000000") == 1_042_000_000_000
    assert parameter_count("494.03M") == 494_030_000
    assert parameter_count("") is None and parameter_count(None) is None


def test_the_four_classes() -> None:
    assert classify(is_cli=True) == HARNESS_AGENT
    assert classify(is_cli=False, parameter_size="8.0B") == SMALL
    assert classify(is_cli=False, parameter_size="13.9B") == SMALL
    assert classify(is_cli=False, parameter_size="14B") == MEDIUM
    assert classify(is_cli=False, parameter_size="32.8B") == MEDIUM
    assert classify(is_cli=False, parameter_size="70B") == LARGE
    assert classify(is_cli=False, parameter_size="1042000000000") == LARGE
    assert classify(is_cli=False) == LARGE


def test_class_variant_is_for_role_prompts_and_skills() -> None:
    assert class_variant("default", SMALL) == "default-small"
    assert class_variant("default", MEDIUM) == "default"
    assert class_variant("default", LARGE) == "default"
