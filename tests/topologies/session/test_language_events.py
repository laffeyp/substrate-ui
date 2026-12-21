# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the events of the language measures are read back as they were written."""

from __future__ import annotations

import msgspec

from topologies.session.language_analysis.text_measurement import drift
from topologies.session.language_analysis.text_measurement.profile import profile
from topologies.session.language_analysis.text_measurement.profile import LIBRARY_VERSION
from topologies.session.events import LanguageDrift
from topologies.session.events import LanguageProfile
from topologies.session.session_vocabulary.kinds import LanguageStream


def test_the_events_round_trip() -> None:
    measures = profile("The port is 8080. It is set in the config.").measures
    lp = LanguageProfile(
        stream=LanguageStream.MODEL,
        turn_index=0,
        source_seq=12,
        step=0,
        pairing=None,
        library=LIBRARY_VERSION,
        preprocessing="substrate-text-1",
        instrument_sha256="0" * 64,
        measures=measures,
    )
    back = msgspec.json.decode(msgspec.json.encode(lp), type=LanguageProfile)
    assert back.measures["words"] == measures["words"] and back.stream is LanguageStream.MODEL
    ld = LanguageDrift(
        stream=LanguageStream.USER,
        measure="words",
        direction=drift.Direction.UP,
        statistic=11.5,
        source_seq=300,
        series_length=24,
        delta=0.25,
        threshold=10.0,
        warmup=20,
    )
    assert msgspec.json.decode(msgspec.json.encode(ld), type=LanguageDrift) == ld
