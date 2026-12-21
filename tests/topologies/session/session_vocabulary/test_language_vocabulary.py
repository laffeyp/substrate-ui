# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the events and constants of the language measures."""

from __future__ import annotations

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
