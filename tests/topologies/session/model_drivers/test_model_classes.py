# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the class of each model: a command-line driver, or a small, medium or large one by its
parameters."""

from __future__ import annotations

import pytest

from topologies.session.model_drivers.model_class import ModelClass
from topologies.session.model_drivers.model_class import class_variant
from topologies.session.model_drivers.model_class import classify
from topologies.session.model_drivers.model_class import parameter_count
from topologies.session.model_drivers.ollama_probe import OllamaProbe


@pytest.mark.parametrize(
    ("reported", "count"),
    [
        ("8.0B", 8_000_000_000),
        ("1042000000000", 1_042_000_000_000),
        ("494.03M", 494_030_000),
        ("", None),
        (None, None),
    ],
)
def test_a_size_is_read_in_both_forms_ollama_reports(
    reported: str | None, count: int | None
) -> None:
    assert parameter_count(reported) == count


@pytest.mark.parametrize(
    ("reported", "model_class"),
    [
        ("8.0B", ModelClass.SMALL),
        ("13.9B", ModelClass.SMALL),
        ("14B", ModelClass.MEDIUM),
        ("32.8B", ModelClass.MEDIUM),
        ("70B", ModelClass.LARGE),
        ("1042000000000", ModelClass.LARGE),
        (None, ModelClass.LARGE),
    ],
)
def test_an_ollama_model_is_classed_by_its_size(
    reported: str | None, model_class: ModelClass
) -> None:
    assert classify(reported) is model_class


def test_a_driver_brings_its_own_harness() -> None:
    assert OllamaProbe().model_class("claude") == ModelClass.HARNESS_AGENT


def test_a_small_model_alone_reads_the_small_variant() -> None:
    variants = {model_class: class_variant("default", model_class) for model_class in ModelClass}

    assert variants.pop(ModelClass.SMALL) == "default-small"
    assert set(variants.values()) == {"default"}
