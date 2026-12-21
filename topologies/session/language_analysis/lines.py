# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Language lines: every text of a session record, measured, as canonical JSON."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable, Iterator, Mapping
from pathlib import Path
from typing import Any

from substrate import RUN_STARTED, read_record
from topologies.session.events import ModelReply
from topologies.session.events import PromptComposed
from topologies.session.events import SessionChanged
from topologies.session.events import SessionStarted
from topologies.session.events import UserMessage
from topologies.session.language_analysis.text_measurement import parse
from topologies.session.language_analysis.text_measurement import relation
from topologies.session.language_analysis.text_measurement import words
from topologies.session.language_analysis.text_measurement.measures import MIN_WORDS_ENTROPY
from topologies.session.language_analysis.text_measurement.measures import MIN_WORDS_LSM
from topologies.session.language_analysis.text_measurement.profile import profile
from topologies.session.session_records.session_record import turn_pairings
from topologies.session.session_vocabulary.controls import SESSION_CHANGE_FIELDS
from topologies.session.session_vocabulary.kinds import DELEGATE_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import LanguageStream

WINDOW_WORDS = MIN_WORDS_ENTROPY

type RecordedEvent = Mapping[str, Any]
type Line = dict[str, Any]


class _Window:
    def __init__(self) -> None:
        self._texts: list[tuple[str, int]] = []

    def add(self, text: str) -> None:
        self._texts.append((text, len(words(parse(text)))))
        total = 0
        for at in range(len(self._texts) - 1, -1, -1):
            total += self._texts[at][1]
            if total >= WINDOW_WORDS:
                self._texts = self._texts[at:]
                return

    def joined(self) -> str:
        return "\n\n".join(text for text, _ in self._texts)

    def measures(self) -> dict[str, Any]:
        return {
            **profile(self.joined()).measures,
            "window_words": sum(count for _, count in self._texts),
            "window_texts": len(self._texts),
        }


class _Turn:
    def __init__(self, index: int, message: str) -> None:
        self.index = index
        self.message = message
        self.replies: list[tuple[str, str | None]] = []


class _LineReader:
    def __init__(self) -> None:
        self._keys: dict[str, Any] = {}
        self._settings: dict[str, Any] = {}
        self._guidance: str | None = None
        self._user_window = _Window()
        self._model_window = _Window()
        self._turn: _Turn | None = None
        self._relation_head: Line | None = None
        self._changes = {
            RUN_STARTED: self._take_run,
            SessionStarted.__name__: self._take_session,
            SessionChanged.__name__: self._take_setting,
        }
        self._measured = {
            PromptComposed.__name__: self._prompt_line,
            UserMessage.__name__: self._message_line,
            ModelReply.__name__: self._reply_line,
        }

    def read(self, event: RecordedEvent) -> Iterator[Line]:
        kind = event["kind"]
        if kind == UserMessage.__name__:
            yield from self.relation_lines()
        if kind in self._changes:
            self._changes[kind](event["payload"])
        elif kind in self._measured:
            yield self._measured[kind](event)

    def relation_lines(self) -> Iterator[Line]:
        turn, head = self._turn, self._relation_head
        if turn is None or head is None:
            return
        self._relation_head = None
        window_style = relation.lsm(
            parse(self._user_window.joined()), parse(self._model_window.joined()), MIN_WORDS_LSM
        )
        for pairing, reply in turn_pairings(turn.replies):
            yield {
                **head,
                **profile("").provenance(),
                "turn": turn.index,
                "pairing": str(pairing),
                "values": {
                    **relation_values(turn.message, reply),
                    **{f"window_{name}": value for name, value in window_style.items()},
                },
            }

    def _take_run(self, payload: Mapping[str, Any]) -> None:
        self._keys["topology"] = payload.get("name")

    def _take_session(self, payload: Mapping[str, Any]) -> None:
        self._keys.update(
            session_id=payload["session_id"],
            driver_model=payload["driver_model"],
            model_class=payload.get("model_class", ""),
            workspace_shape=payload["workspace_shape"],
        )
        self._settings.update(
            {field: payload[field] for field in SESSION_CHANGE_FIELDS if field in payload}
        )
        self._settings["driver"] = payload["driver_model"]

    def _take_setting(self, payload: Mapping[str, Any]) -> None:
        if payload["field"] in SESSION_CHANGE_FIELDS:
            self._settings[payload["field"]] = payload["new"]

    def _prompt_line(self, event: RecordedEvent) -> Line:
        payload = event["payload"]
        system = payload.get("system", "")
        self._guidance = hashlib.sha256(system.encode("utf-8")).hexdigest()
        text = profile(payload["text"])
        return {
            **self._head(event, LanguageStream.COMPOSED),
            **text.provenance(),
            "values": {"text": text.measures, "system": profile(system).measures},
        }

    def _message_line(self, event: RecordedEvent) -> Line:
        payload = event["payload"]
        self._turn = _Turn(payload["turn_index"], payload["text"])
        source = payload.get("slash_source")
        if source == DELEGATE_SLASH_SOURCE:
            line = _text_line(self._head(event, LanguageStream.DELEGATE), payload["text"])
        else:
            self._user_window.add(payload["text"])
            line = _text_line(
                self._head(event, LanguageStream.USER), payload["text"], self._user_window
            )
        return {**line, "turn": payload["turn_index"], "slash_source": source}

    def _reply_line(self, event: RecordedEvent) -> Line:
        payload = event["payload"]
        self._model_window.add(payload["text"])
        if self._turn is None:
            self._turn = _Turn(payload["turn_index"], "")
        self._turn.replies.append((str(payload["text"]), payload.get("stop_reason")))
        self._relation_head = self._head(event, LanguageStream.RELATION)
        usage = payload.get("usage") or payload.get("model_usage") or {}
        return {
            **_text_line(
                self._head(event, LanguageStream.MODEL), payload["text"], self._model_window
            ),
            "turn": payload["turn_index"],
            "step": payload.get("step"),
            "stop_reason": payload.get("stop_reason"),
            "reply_model": usage.get("model"),
        }

    def _head(self, event: RecordedEvent, stream: LanguageStream) -> Line:
        return {
            **self._keys,
            **{f"setting_{name}": value for name, value in sorted(self._settings.items())},
            "seq": event["seq"],
            "t": event["t"],
            "stream": str(stream),
            "guidance_sha256": self._guidance,
        }


def language_lines(record: Path | Iterable[RecordedEvent]) -> Iterator[Line]:
    events = read_record(record, resolve_blobs=True) if isinstance(record, Path) else record
    reader = _LineReader()
    for event in events:
        yield from reader.read(event)
    yield from reader.relation_lines()


def relation_values(user_text: str, reply_text: str) -> dict[str, float | None]:
    user, reply = parse(user_text), parse(reply_text)
    return {
        "length_ratio": relation.length_ratio(user, reply),
        "lexical_echo": relation.lexical_echo(user, reply),
        **{
            f"phrase_copy_{name}": value
            for name, value in relation.phrase_copy(user, reply).items()
        },
        "ncd": relation.ncd(user_text, reply_text),
        **relation.lsm(user, reply),
    }


def _text_line(head: Line, text: str, window: _Window | None = None) -> Line:
    own = profile(text)
    values: dict[str, Any] = {"text": own.measures}
    if window is not None:
        values["window"] = window.measures()
    return {**head, **own.provenance(), "values": values, "partials": own.partials}


def line_json(line: Mapping[str, Any]) -> str:
    return json.dumps(
        line, sort_keys=True, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    )
