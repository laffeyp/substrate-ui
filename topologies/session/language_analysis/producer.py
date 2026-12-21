# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `language` Producer: the profiles of a turn's texts, and an alarm when a measure drifts."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Iterator, Mapping, Sequence
from pathlib import Path
from typing import Any

import msgspec

from substrate import read_range
from topologies.session.events import LanguageDrift
from topologies.session.events import LanguageProfile
from topologies.session.events import ModelReply
from topologies.session.events import UserMessage
from topologies.session.language_analysis.lines import relation_values
from topologies.session.language_analysis.settings import WATCHED
from topologies.session.language_analysis.text_measurement import PREPROCESSING
from topologies.session.language_analysis.text_measurement.drift import DEFAULT_DRIFT
from topologies.session.language_analysis.text_measurement.drift import detect
from topologies.session.language_analysis.text_measurement.profile import profile
from topologies.session.session_records.session_record import turn_pairings
from topologies.session.session_vocabulary.kinds import DELEGATE_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import LanguagePairing
from topologies.session.session_vocabulary.kinds import LanguageStream

_TURN_INDEX = "turn_index"
_FROM_SEQ = "from_seq"
_TO_SEQ = "to_seq"

type LanguageBody = Callable[[Mapping[str, int]], AsyncIterator[LanguageProfile | LanguageDrift]]


class _TurnTexts:
    def __init__(self, turn: int, events: Sequence[Mapping[str, Any]]) -> None:
        self.turn = turn
        self.message_seq, self.message = _recorded(events, UserMessage)[0]
        self.replies = _recorded(events, ModelReply)


def _recorded[Recorded](
    events: Sequence[Mapping[str, Any]], event_type: type[Recorded]
) -> list[tuple[int, Recorded]]:
    return [
        (int(event["seq"]), msgspec.convert(event["payload"], event_type))
        for event in events
        if event["kind"] == event_type.__name__
    ]


def language_input(turn_index: int, from_seq: int, to_seq: int) -> dict[str, int]:
    return {_TURN_INDEX: turn_index, _FROM_SEQ: from_seq, _TO_SEQ: to_seq}


def language_producer_factory(own_record: Callable[[], Path]) -> Callable[[], LanguageBody]:
    async def _language(
        given: Mapping[str, int],
    ) -> AsyncIterator[LanguageProfile | LanguageDrift]:
        root, first = own_record(), given[_FROM_SEQ]
        events = list(read_range(root, first, given[_TO_SEQ], resolve_blobs=True))
        profiles = list(_profiles(_TurnTexts(given[_TURN_INDEX], events)))
        for measured in profiles:
            yield measured
        before = list(read_range(root, 0, first - 1))
        earlier = [measured for _, measured in _recorded(before, LanguageProfile)]
        for drift in _drifts(earlier, profiles):
            yield drift

    return lambda: _language


def _profiles(texts: _TurnTexts) -> Iterator[LanguageProfile]:
    delegated = texts.message.slash_source == DELEGATE_SLASH_SOURCE
    user = LanguageStream.DELEGATE if delegated else LanguageStream.USER
    measured = _text_profile(texts.turn, user, texts.message_seq, texts.message.text)
    yield measured
    for seq, reply in texts.replies:
        yield _text_profile(texts.turn, LanguageStream.MODEL, seq, reply.text, reply.step)
    replies = [(reply.text, reply.stop_reason) for _, reply in texts.replies]
    for pairing, reply_text in turn_pairings(replies):
        yield LanguageProfile(
            stream=LanguageStream.RELATION,
            turn_index=texts.turn,
            source_seq=texts.replies[-1][0],
            step=None,
            pairing=pairing,
            library=measured.library,
            preprocessing=PREPROCESSING,
            instrument_sha256=measured.instrument_sha256,
            measures=relation_values(texts.message.text, reply_text),
        )


def _text_profile(
    turn: int, stream: LanguageStream, seq: int, text: str, step: int | None = None
) -> LanguageProfile:
    measured = profile(text)
    return LanguageProfile(
        stream=stream,
        turn_index=turn,
        source_seq=seq,
        step=step,
        pairing=None,
        library=measured.library,
        preprocessing=PREPROCESSING,
        instrument_sha256=measured.instrument_sha256,
        measures=measured.measures,
    )


def _drifts(
    earlier: list[LanguageProfile], profiles: list[LanguageProfile]
) -> Iterator[LanguageDrift]:
    for stream in (LanguageStream.MODEL, LanguageStream.USER):
        of_the_turn = [measured for measured in profiles if measured.stream is stream]
        if not of_the_turn:
            continue
        series = [*_series(earlier, stream), of_the_turn[-1]]
        for measure in WATCHED:
            drift = _drift_at_the_end(series, measure)
            if drift is not None:
                yield drift


def _series(earlier: list[LanguageProfile], stream: LanguageStream) -> list[LanguageProfile]:
    if stream is not LanguageStream.MODEL:
        return [measured for measured in earlier if measured.stream is stream]
    finals = {
        measured.source_seq
        for measured in earlier
        if measured.stream is LanguageStream.RELATION and measured.pairing is LanguagePairing.FINAL
    }
    return [
        measured
        for measured in earlier
        if measured.stream is stream and measured.source_seq in finals
    ]


def _drift_at_the_end(series: list[LanguageProfile], measure: str) -> LanguageDrift | None:
    newest = series[-1]
    if newest.measures.get(measure) is None:
        return None
    values = [
        float(value) for measured in series if (value := measured.measures.get(measure)) is not None
    ]
    alarms = detect(values, DEFAULT_DRIFT)
    if not alarms or alarms[-1].index != len(values) - 1:
        return None
    return LanguageDrift(
        stream=newest.stream,
        measure=measure,
        direction=alarms[-1].direction,
        statistic=alarms[-1].statistic,
        source_seq=newest.source_seq,
        series_length=len(values),
        delta=DEFAULT_DRIFT.delta,
        threshold=DEFAULT_DRIFT.threshold,
        warmup=DEFAULT_DRIFT.warmup,
    )


__all__ = ["language_input", "language_producer_factory"]
