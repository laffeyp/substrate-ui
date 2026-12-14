# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A model's class (session vocabulary § P.7; sprints K278, K288).

Four classes say how much of a harness a model brings:

- `harness_agent`: a CLI that brings its own harness (`claude`, `codex`, `cursor-agent`).
- `large`: an Ollama model of 70 billion parameters or more, or of unreported size. Substrate is
  its whole harness.
- `medium`: an Ollama model from 14 to under 70 billion parameters.
- `small`: an Ollama model under 14 billion parameters. Its window is small (8,192 tokens for
  `llama3:8b`), so it reads `default-small` and `dellm-small` in place of the full role prompt and
  skill.

Ollama reports parameter size two ways: `"8.0B"` for `llama3:8b`, `"1042000000000"` for
`kimi-k2.6:cloud`. A size Ollama does not report leaves the model `large`.
"""

from __future__ import annotations

import re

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
    m = _SIZE.match(str(reported or ""))
    if not m:
        return None
    return int(float(m.group(1)) * _SUFFIX[m.group(2).upper()])


def classify(*, is_cli: bool, parameter_size: object = None) -> str:
    if is_cli:
        return HARNESS_AGENT
    count = parameter_count(parameter_size)
    if count is None:
        return LARGE
    if count < SMALL_BELOW_PARAMETERS:
        return SMALL
    if count < MEDIUM_BELOW_PARAMETERS:
        return MEDIUM
    return LARGE


def class_variant(name: str, model_class: str) -> str:
    return f"{name}-small" if model_class == SMALL else name


__all__ = [
    "HARNESS_AGENT",
    "LARGE",
    "MEDIUM",
    "MEDIUM_BELOW_PARAMETERS",
    "SMALL",
    "SMALL_BELOW_PARAMETERS",
    "class_variant",
    "classify",
    "parameter_count",
]
