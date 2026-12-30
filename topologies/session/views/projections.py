# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Views of a session: what its Triggers read of the events so far.

`TURN_HISTORY` keeps each turn's span of seqs and its size, for the window of the model step.

`FRAGMENT_COHORT` holds the prompt fragments of the next model call. Those written when the session
opens (the role, the bundle, the tools, the parent's context) are in every prompt. A fragment of one
turn, such as an interrupt's directive, is in the next prompt only: each `PromptComposed`, which the
model step records before its call, ends it.
"""

from __future__ import annotations

from collections.abc import Callable
from enum import StrEnum
from typing import Any, NamedTuple

from substrate import (
    Event,
    ProducerCompleted,
    ProducerFailed,
    RunStarted,
    View,
    ViewName,
    kind_count,
)
from substrate.event import ProducerStarted
from topologies.session.events import BackgroundTaskEnded
from topologies.session.events import FinalAnswer
from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReply
from topologies.session.events import Park
from topologies.session.events import PromptComposed
from topologies.session.events import PromptFragment
from topologies.session.events import Returned
from topologies.session.events import SessionChanged
from topologies.session.events import SessionEnded
from topologies.session.events import SessionStarted
from topologies.session.events import ToolCall
from topologies.session.events import ToolResult
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TranscriptCompacted
from topologies.session.events import UserMessage
from topologies.session.prompt_assembly.history_window import event_cost
from topologies.session.prompt_assembly.history_window import event_saving
from topologies.session.prompt_assembly.history_window import turn_header_cost
from topologies.session.prompt_assembly.model_prompt import TurnRender
from topologies.session.prompt_assembly.model_prompt import is_driver_turn
from topologies.session.views.turn_state import INITIAL_TURN_STATE
from topologies.session.views.turn_state import TurnState
from topologies.session.views.turn_state import advance
from topologies.session.session_vocabulary.controls import CONTROL_DEFAULTS
from topologies.session.session_vocabulary.prompt_sources import SESSION_OPEN_SOURCES
from topologies.session.session_vocabulary.prompt_sources import TURN_SCOPED_SOURCES
from topologies.session.session_vocabulary.prompt_sources import PromptSource
from topologies.session.session_vocabulary.prompt_sources import parse_prompt_source
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE


class SessionViewName(StrEnum):
    RESULTS = "results"
    USER_TURNS = "user_turns"
    USER_MESSAGES = "user_messages"
    RETURNED_TURNS = "returned_turns"
    FRAGMENT_COHORT = "fragment_cohort"
    SESSION_SETTINGS = "session_settings"
    TURN_HISTORY = "turn_history"
    TURN_STATE = "turn_state"


class HistoryState(NamedTuple):
    turns: list[tuple[int, int, int, list[tuple[int, int]]]]
    cleared_through: int | None
    dropped: tuple[int, int] | None
    reported_tokens: int
    counted_tokens: int
    first_call_tokens: int = 0
    first_call_counted_tokens: int = 0


def _payload_of(event: Event) -> dict[str, Any]:
    return event.payload if isinstance(event.payload, dict) else {}


def _append_payload(payloads: list[dict[str, Any]], event: Event) -> list[dict[str, Any]]:
    payloads.append(event.payload)
    return payloads


def _count_live_message(turns: int, message: Event) -> int:
    is_continued = _payload_of(message).get("slash_source") == CONTINUED_SLASH_SOURCE
    return turns if is_continued else turns + 1


class CountedTurn:
    def __init__(self, message: dict[str, Any]) -> None:
        self._is_driver_turn = is_driver_turn([message])
        self._render = TurnRender()
        self._tools: dict[str, str] = {}
        self._first_seq = message["seq"]
        self._last_seq = message["seq"]
        self._cost = 0 if self._is_driver_turn else turn_header_cost([message])
        self._savings: list[tuple[int, int]] = []
        self.add(message)

    def add(self, event: dict[str, Any]) -> None:
        self._last_seq = event["seq"]
        if not self._is_driver_turn:
            self._cost += event_cost(event, self._render)
        saving = event_saving(event, self._tools)
        if saving is not None:
            self._savings.append(saving)

    def counted(self) -> tuple[int, int, int, list[tuple[int, int]]]:
        return self._first_seq, self._last_seq, self._cost, list(self._savings)


class TurnHistory:
    def __init__(self) -> None:
        self._turns: list[CountedTurn] = []
        self._cleared_through: int | None = None
        self._dropped: tuple[int, int] | None = None
        self._composed_tokens = 0
        self._reported_tokens = 0
        self._counted_tokens = 0
        self._first_call_tokens = 0
        self._first_call_counted_tokens = 0

    def prompt_composed(self, payload: dict[str, Any]) -> None:
        self._composed_tokens = int(payload.get("total_tokens") or 0)

    def transcript_compacted(self, payload: dict[str, Any]) -> None:
        cleared = payload.get("cleared_through_seq")
        dropped = payload.get("dropped_seq_range")
        self._cleared_through = int(cleared) if isinstance(cleared, int) else None
        self._dropped = (int(dropped[0]), int(dropped[1])) if dropped else None

    def model_replied(self, payload: dict[str, Any]) -> None:
        usage = payload.get("usage")
        if not isinstance(usage, dict):
            return
        if not usage.get("estimated", True) and usage.get("prompt_tokens"):
            self._reported_tokens = int(usage["prompt_tokens"])
            self._counted_tokens = self._composed_tokens
        if usage.get("first_call_prompt_tokens"):
            self._first_call_tokens = int(usage["first_call_prompt_tokens"])
            self._first_call_counted_tokens = self._composed_tokens

    def session_changed(self, payload: dict[str, Any]) -> None:
        if payload.get("field") != "driver":
            return
        self._reported_tokens = 0
        self._counted_tokens = 0
        self._first_call_tokens = 0
        self._first_call_counted_tokens = 0

    def add_to_a_turn(self, event: Event) -> None:
        shown = {"seq": event.seq, "kind": event.kind, "payload": event.payload}
        if event.kind == UserMessage.__name__:
            self._turns.append(CountedTurn(shown))
        elif self._turns:
            self._turns[-1].add(shown)

    def state(self) -> HistoryState:
        return HistoryState(
            turns=[turn.counted() for turn in self._turns],
            cleared_through=self._cleared_through,
            dropped=self._dropped,
            reported_tokens=self._reported_tokens,
            counted_tokens=self._counted_tokens,
            first_call_tokens=self._first_call_tokens,
            first_call_counted_tokens=self._first_call_counted_tokens,
        )


_HISTORY_READS: dict[str, Callable[[TurnHistory, dict[str, Any]], None]] = {
    PromptComposed.__name__: TurnHistory.prompt_composed,
    TranscriptCompacted.__name__: TurnHistory.transcript_compacted,
    ModelReply.__name__: TurnHistory.model_replied,
    SessionChanged.__name__: TurnHistory.session_changed,
}


def _history_after(history: TurnHistory, event: Event) -> TurnHistory:
    read = _HISTORY_READS.get(event.kind)
    if read is not None:
        read(history, _payload_of(event))
    if event.kind != PromptComposed.__name__:
        history.add_to_a_turn(event)
    return history


class FragmentCohort:
    def __init__(self) -> None:
        self._session_open: list[tuple[int, dict[str, Any]]] = []
        self._of_the_turn: list[tuple[int, dict[str, Any]]] = []

    def add(self, seq: int, fragment: dict[str, Any]) -> None:
        source = parse_prompt_source(str(fragment.get("source")))
        if source in SESSION_OPEN_SOURCES:
            self._session_open.append((seq, dict(fragment)))
        elif source in TURN_SCOPED_SOURCES:
            self._of_the_turn.append((seq, dict(fragment)))

    def end_the_turns_fragments(self) -> None:
        self._of_the_turn.clear()

    def fragments(self) -> list[tuple[int, dict[str, Any]]]:
        held = _newest_generation(self._session_open) + self._of_the_turn
        return sorted(held, key=lambda numbered: numbered[0])


def _generation(payload: dict[str, Any]) -> int:
    provenance = payload.get("provenance")
    raw = provenance.get("generation") if isinstance(provenance, dict) else None
    return int(raw) if isinstance(raw, int) else -1


def _newest_generation(
    entries: list[tuple[int, dict[str, Any]]],
) -> list[tuple[int, dict[str, Any]]]:
    newest: dict[str, int] = {}
    for _seq, payload in entries:
        source = str(payload.get("source", ""))
        newest[source] = max(newest.get(source, -1), _generation(payload))
    return [
        (seq, payload)
        for seq, payload in entries
        if _generation(payload) == newest[str(payload.get("source", ""))]
    ]


def _cohort_after(cohort: FragmentCohort, event: Event) -> FragmentCohort:
    if event.kind == PromptComposed.__name__:
        cohort.end_the_turns_fragments()
    else:
        cohort.add(event.seq, _payload_of(event))
    return cohort


def _settings_at_the_start(settings: dict[str, str], started: dict[str, Any]) -> dict[str, str]:
    baseline = started.get("baseline")
    date = baseline.get("date") if isinstance(baseline, dict) else None
    return {
        "per_turn": "",
        **settings,
        "driver": str(started.get("driver_model") or ""),
        "bundle": str(started.get("bundle") or ""),
        **({"date": str(date)} if date else {}),
        **{
            str(control): str(started.get(control) or default)
            for control, default in CONTROL_DEFAULTS.items()
        },
    }


def _settings_with_the_fragment(
    settings: dict[str, str], fragment: dict[str, Any]
) -> dict[str, str]:
    if parse_prompt_source(str(fragment.get("source", ""))) is not PromptSource.PER_TURN:
        return settings
    return {**settings, "per_turn": str(fragment.get("text", ""))}


def _settings_with_the_change(settings: dict[str, str], change: dict[str, Any]) -> dict[str, str]:
    return {**settings, str(change.get("field", "")): str(change.get("new", ""))}


_SETTINGS_READS: dict[str, Callable[[dict[str, str], dict[str, Any]], dict[str, str]]] = {
    SessionStarted.__name__: _settings_at_the_start,
    PromptFragment.__name__: _settings_with_the_fragment,
    SessionChanged.__name__: _settings_with_the_change,
}


def _settings_after(settings: dict[str, str], event: Event) -> dict[str, str]:
    return _SETTINGS_READS[event.kind](settings, _payload_of(event))


RESULTS: View[list[dict[str, Any]]] = View(
    ViewName(SessionViewName.RESULTS.value), list, list, on=ToolResult, fold=_append_payload
)
USER_TURNS: View[int] = View(
    ViewName(SessionViewName.USER_TURNS.value), int, int, on=UserMessage, fold=_count_live_message
)
USER_MESSAGES: View[list[dict[str, Any]]] = View(
    ViewName(SessionViewName.USER_MESSAGES.value), list, list, on=UserMessage, fold=_append_payload
)
RETURNED_TURNS: View[int] = kind_count(Returned, name=SessionViewName.RETURNED_TURNS)
FRAGMENT_COHORT: View[list[tuple[int, dict[str, Any]]]] = View(
    ViewName(SessionViewName.FRAGMENT_COHORT.value),
    FragmentCohort,
    FragmentCohort.fragments,
    on=(PromptFragment, PromptComposed),
    fold=_cohort_after,
)
SESSION_SETTINGS: View[dict[str, str]] = View(
    ViewName(SessionViewName.SESSION_SETTINGS.value),
    dict,
    dict,
    on=(SessionStarted, PromptFragment, SessionChanged),
    fold=_settings_after,
)
TURN_HISTORY: View[HistoryState] = View(
    ViewName(SessionViewName.TURN_HISTORY.value),
    TurnHistory,
    TurnHistory.state,
    on=(
        PromptComposed,
        UserMessage,
        ModelReply,
        ToolCall,
        ToolResult,
        HarnessToolCall,
        HarnessToolResult,
        FinalAnswer,
        Park,
        Returned,
        SessionChanged,
        BackgroundTaskEnded,
        TopologyRunEnded,
        TranscriptCompacted,
    ),
    fold=_history_after,
)
TURN_STATE: View[TurnState] = View(
    ViewName(SessionViewName.TURN_STATE.value),
    lambda: INITIAL_TURN_STATE,
    lambda state: state,
    on=(
        RunStarted,
        UserMessage,
        ProducerStarted,
        ProducerCompleted,
        ProducerFailed,
        ModelReply,
        ToolResult,
        Returned,
        SessionEnded,
    ),
    fold=advance,
)

SESSION_VIEWS: tuple[View[Any], ...] = (
    RESULTS,
    USER_TURNS,
    USER_MESSAGES,
    RETURNED_TURNS,
    FRAGMENT_COHORT,
    SESSION_SETTINGS,
    TURN_HISTORY,
    TURN_STATE,
)
