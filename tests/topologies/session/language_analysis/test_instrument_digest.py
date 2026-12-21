# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the lines of a record name the instrument the measures come from."""

from __future__ import annotations

from pathlib import Path

from topologies.session.language_analysis.lines import language_lines
from topologies.session.language_analysis.text_measurement.profile import profile


def test_command_lines_carry_the_same_instrument_digest() -> None:
    record = Path(__file__).resolve().parents[3] / "fixtures/records/daily/ci_mode.record"
    lines = list(language_lines(record))
    assert lines and {x["instrument_sha256"] for x in lines} == {profile("").instrument_sha256}
