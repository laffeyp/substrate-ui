# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the kinds written for the window are those substrate and the session register.
`scripts/generate/gen_kinds.py` writes them again."""

from __future__ import annotations


import gen_kinds  # noqa: E402


def test_generated_kinds_file_is_current() -> None:
    assert gen_kinds.OUT.read_text() == gen_kinds.render(gen_kinds.session_kinds()), (
        "src/renderer/vocabulary/envelope_kinds.gen.ts is stale: run `python scripts/generate/gen_kinds.py`"
    )


def test_generated_statuses_file_is_current() -> None:
    assert gen_kinds.STATUS_OUT.read_text() == gen_kinds.render_statuses(), (
        "src/renderer/vocabulary/statuses.gen.ts is stale: run `python scripts/generate/gen_kinds.py`"
    )


def test_generated_controls_file_is_current() -> None:
    assert gen_kinds.CONTROLS_OUT.read_text() == gen_kinds.render_controls(), (
        "src/renderer/vocabulary/controls.gen.ts is stale: run `python scripts/generate/gen_kinds.py`"
    )


def test_lifecycle_kinds_carry_the_reserved_prefix() -> None:
    kinds = gen_kinds.session_kinds()
    assert "substrate.RunFinalised" in kinds
    assert "RunFinalised" not in kinds
    assert "ToolProgress" in kinds


def test_language_measures_gen_is_current() -> None:
    assert gen_kinds.LANGUAGE_OUT.read_text() == gen_kinds.render_language_measures(), (
        "src/renderer/vocabulary/language_measures.gen.ts is stale: run `python scripts/generate/gen_kinds.py`"
    )
