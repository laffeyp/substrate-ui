# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Kernel sprint 309: session vocabulary v0.11 (§ W) as types. Written before the types existed."""

from __future__ import annotations

import msgspec

from topologies.session.language_analysis.text_measurement import drift
from topologies.session.language_analysis.text_measurement.profile import profile
from topologies.session.language_analysis.text_measurement.profile import LIBRARY_VERSION
from topologies.session.events import LanguageDrift
from topologies.session.events import LanguageProfile
from topologies.session.session_vocabulary.kinds import LanguagePairing
from topologies.session.session_vocabulary.kinds import LanguageStream
from topologies.session.session_vocabulary.kinds import SESSION_PRODUCER_KINDS
from topologies.session.session_vocabulary.kinds import SESSION_TRIGGER_IDS
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_vocabulary.kinds import SessionTriggerId
from topologies.session.session_vocabulary import kinds


def test_the_kinds_producer_and_triggers_are_in_the_vocabulary() -> None:
    assert (LanguageProfile.__name__, LanguageDrift.__name__) == (
        "LanguageProfile",
        "LanguageDrift",
    )
    assert (
        SessionProducerKind.LANGUAGE == "language"
        and SessionProducerKind.LANGUAGE in SESSION_PRODUCER_KINDS
    )
    assert SessionTriggerId.LANGUAGE_ON_REPLY == "language-on-reply"
    assert SessionTriggerId.RETURN_ON_LANGUAGE == "return-on-language"
    assert {
        SessionTriggerId.LANGUAGE_ON_REPLY,
        SessionTriggerId.RETURN_ON_LANGUAGE,
    } <= SESSION_TRIGGER_IDS
    assert [s.value for s in LanguageStream] == [
        "user",
        "delegate",
        "model",
        "relation",
        "composed",
    ]
    assert [p.value for p in LanguagePairing] == ["final", "turn"]
    for name in (
        "SessionProducerKind",
        "LanguageStream",
        "LanguagePairing",
    ):
        assert name in kinds.__all__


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


def test_command_lines_carry_the_same_instrument_digest() -> None:
    from pathlib import Path

    from topologies.session.language_analysis.lines import language_lines

    record = Path(__file__).resolve().parents[3] / "fixtures/records/daily/ci_mode.record"
    lines = list(language_lines(record))
    assert lines and {x["instrument_sha256"] for x in lines} == {profile("").instrument_sha256}
