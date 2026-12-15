# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A command names its model as `--model X`, `--model=X` or `-m X`; the baseline reads all three."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import pytest

from topologies.session.prompt_assembly.baseline import render_baseline
from topologies.session.prompt_assembly.baseline import session_baseline

DAY = dt.date(2026, 10, 10)

FORMS = {
    "model_then_value": ("codex", "exec", "--model", "gpt-5"),
    "model_equals_value": ("codex", "exec", "--model=gpt-5"),
    "short_flag": ("codex", "exec", "-m", "gpt-5"),
}


@pytest.mark.parametrize("command", FORMS.values(), ids=FORMS.keys())
def test_each_form_gives_the_model_id_in_the_baseline(
    tmp_path: Path, command: tuple[str, ...]
) -> None:
    baseline = session_baseline(tmp_path, "codex", command, today=DAY)
    assert baseline["model_id"] == "gpt-5"
    assert "- Model: gpt-5" in render_baseline(baseline)


def test_a_command_without_the_flag_is_told_the_driver_name(tmp_path: Path) -> None:
    baseline = session_baseline(tmp_path, "codex", ("codex", "exec"), today=DAY)
    assert baseline["model_id"] == "codex"
