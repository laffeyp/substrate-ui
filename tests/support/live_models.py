# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Skips a test with a live model when the local Ollama is out of reach or lacks the model."""

from __future__ import annotations

import httpx
import pytest

OLLAMA_MODELS = "http://localhost:11434/v1/models"


def require_models(*names: str) -> None:
    try:
        listed = httpx.get(OLLAMA_MODELS, timeout=4).raise_for_status().json()["data"]
    except (httpx.HTTPError, ValueError, KeyError) as error:
        pytest.skip(f"Ollama not reachable ({type(error).__name__})")
    absent = sorted(set(names) - {model["id"] for model in listed or ()})
    if absent:
        pytest.skip(f"model absent: {', '.join(absent)}")
