# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A model's class, which says how much of a harness the model brings.

A driver's program brings its own. An Ollama model brings none, and is large, medium or small by its
number of parameters; one whose size Ollama does not report is large. A small model has a small
window, and reads the `-small` variant of a role prompt and of a skill.
"""

from __future__ import annotations

import re
from enum import StrEnum


class ModelClass(StrEnum):
    HARNESS_AGENT = "harness_agent"
    LARGE = "large"
    MEDIUM = "medium"
    SMALL = "small"


SMALL_BELOW_PARAMETERS = 14_000_000_000
MEDIUM_BELOW_PARAMETERS = 70_000_000_000

_SUFFIX = {"": 1, "K": 1e3, "M": 1e6, "B": 1e9, "T": 1e12}
_SIZE = re.compile(r"^\s*([0-9]+(?:\.[0-9]+)?)\s*([KMBT]?)\s*$", re.IGNORECASE)


def parameter_count(reported: object) -> int | None:
    if isinstance(reported, (int, float)):
        return int(reported)
    size = _SIZE.match(str(reported or ""))
    if size is None:
        return None
    return int(float(size.group(1)) * _SUFFIX[size.group(2).upper()])


def classify(reported_size: object) -> ModelClass:
    count = parameter_count(reported_size)
    if count is None or count >= MEDIUM_BELOW_PARAMETERS:
        return ModelClass.LARGE
    return ModelClass.SMALL if count < SMALL_BELOW_PARAMETERS else ModelClass.MEDIUM


def class_variant(name: str, model_class: str) -> str:
    return f"{name}-small" if model_class == ModelClass.SMALL else name


__all__ = [
    "MEDIUM_BELOW_PARAMETERS",
    "SMALL_BELOW_PARAMETERS",
    "ModelClass",
    "class_variant",
    "classify",
    "parameter_count",
]
