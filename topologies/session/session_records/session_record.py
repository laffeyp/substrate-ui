# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session record as turns: `Turn`, `SessionRecord`, the rule for which reply a turn keeps as its
final reply (`is_final_reply`) and the rule for which stop reason closes a turn
(`is_closing_stop_reason`)."""

from __future__ import annotations

from collections.abc import Iterable, Iterator, Mapping, Sequence
from pathlib import Path
from typing import Any, cast

from msgspec import Struct

from substrate import Record, resolve_blob_payload
from topologies.session.events import FinalAnswer
from topologies.session.events import ModelReply
from topologies.session.events import ModelThinking
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import LanguagePairing as Pairing
from topologies.session.session_vocabulary.kinds import StopReason


def is_final_reply(kind: str | None, payload: Mapping[str, Any]) -> bool:
    return kind == FinalAnswer.__name__ or (
        kind == ModelReply.__name__
        and "stop_reason" in payload
        and payload["stop_reason"] != StopReason.TOOL_USE
    )


def is_closing_stop_reason(stop_reason: str | None) -> bool:
    return stop_reason in (StopReason.END_TURN, StopReason.WRAP_UP)


class Turn(Struct, frozen=True):
    index: int
    user_text: str = ""
    replies: tuple[tuple[int, str, str | None], ...] = ()
    thinking: tuple[str, ...] = ()
    final_reply_seq: int | None = None
    final_reply_text: str = ""

    @property
    def pairings(self) -> list[tuple[Pairing, str]]:
        return turn_pairings([(text, stop) for _seq, text, stop in self.replies])


_EVENTS_OF_A_TURN = (ModelReply.__name__, FinalAnswer.__name__, ModelThinking.__name__)


class _TurnBuilder:
    def __init__(self, index: int, user_text: str) -> None:
        self._index = index
        self._user_text = user_text
        self._replies: list[tuple[int, str, str | None]] = []
        self._thinking: list[str] = []
        self._final_seq: int | None = None
        self._final_text = ""

    def take(self, kind: str, seq: int, payload: Mapping[str, Any]) -> None:
        if kind == ModelThinking.__name__:
            self._thinking.append(str(payload.get("chunk", "")))
            return
        text = str(payload.get("text", ""))
        if kind == ModelReply.__name__:
            self._replies.append((seq, text, payload.get("stop_reason")))
        if is_final_reply(kind, payload):
            self._final_seq, self._final_text = seq, text

    def build(self) -> Turn:
        return Turn(
            index=self._index,
            user_text=self._user_text,
            replies=tuple(self._replies),
            thinking=tuple(self._thinking),
            final_reply_seq=self._final_seq,
            final_reply_text=self._final_text,
        )


class SessionRecord(Record):
    @classmethod
    def of(cls, source: Record | Path | str | Iterable[Mapping[str, Any]]) -> SessionRecord:
        if isinstance(source, Record) and not isinstance(source, cls):
            return cls(source.root, list(source.events_raw()))
        return cast(
            "SessionRecord",
            super().of(cast("Record | Path | str | Iterable[dict[str, Any]]", source)),
        )

    def _envelopes(self) -> Iterator[Mapping[str, Any]]:
        for env in self.events_raw():
            if self.root is None:
                yield env
            else:
                yield {**env, "payload": resolve_blob_payload(env.get("payload"), self.root)}

    def turns(self) -> list[Turn]:
        builders: list[_TurnBuilder] = []
        for envelope in self._envelopes():
            kind = str(envelope.get("kind"))
            held = envelope.get("payload")
            payload: Mapping[str, Any] = held if isinstance(held, Mapping) else {}
            if kind == UserMessage.__name__:
                index = int(payload.get("turn_index", len(builders)))
                builders.append(_TurnBuilder(index, str(payload.get("text", ""))))
            elif kind in _EVENTS_OF_A_TURN:
                if not builders:
                    builders.append(_TurnBuilder(0, ""))
                builders[-1].take(kind, int(envelope.get("seq", -1)), payload)
        return [builder.build() for builder in builders]


def turn_replies(events: Iterable[Mapping[str, Any]]) -> list[tuple[int, str]]:
    replies: list[tuple[int, str]] = []
    for turn in SessionRecord.of(events).turns():
        seq = turn.final_reply_seq
        if seq is not None:
            replies.append((seq, turn.final_reply_text))
    return replies


def turn_pairings(replies: Sequence[tuple[str, str | None]]) -> list[tuple[Pairing, str]]:
    finals = [text for text, stop in replies if is_closing_stop_reason(stop)]
    return [
        (Pairing.FINAL, (finals or [text for text, _ in replies])[-1]),
        (Pairing.TURN, "\n\n".join(text for text, _ in replies)),
    ]


__all__ = [
    "SessionRecord",
    "Turn",
    "is_closing_stop_reason",
    "is_final_reply",
    "turn_pairings",
    "turn_replies",
]
