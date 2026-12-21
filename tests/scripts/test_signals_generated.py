# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the generated names of the vocabulary match it. `scripts/generate/gen_signals.py`
writes them again."""

from __future__ import annotations

import gen_signals


def test_generated_signal_files_are_current() -> None:
    stale = [str(p) for p, text in gen_signals.outputs().items() if p.read_text() != text]
    assert not stale, f"stale: {stale}; run `python3 scripts/generate/gen_signals.py`"
