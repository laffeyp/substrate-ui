# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Session-topology Views (piece A).

`TurnHistory` keeps each turn's seq span and size, for the model step's history window.

`FragmentCohort` owns turn-scoping for the model step's prompt. Session-open fragments (role,
bundle_*, tools_suite, parent_context), written once by `session_prompt`, land in every prompt.
Turn-scoped fragments (an interrupt directive) belong only to the next prompt: the cohort
clears its turn slice on every PromptComposed, which the model step records before each call.
"""

from __future__ import annotations

from enum import StrEnum
from typing import Any, NamedTuple

from substrate import (
    PRODUCER_COMPLETED,
    PRODUCER_FAILED,
    PRODUCER_STARTED,
    RUN_STARTED,
    Event,
    KindBuffer,
    KindCount,
    Subscription,
    View,
    ViewName,
)
from substrate.topologies.tool_loop.events import ToolResult
from topologies.session.events import ModelReply
from topologies.session.events import PromptComposed
from topologies.session.events import PromptFragment
from topologies.session.events import Returned
from topologies.session.events import SessionChanged
from topologies.session.events import SessionEnded
from topologies.session.events import SessionStarted
from topologies.session.events import TranscriptCompacted
from topologies.session.events import UserMessage
from topologies.session.prompt_assembly.history_window import event_cost
from topologies.session.prompt_assembly.history_window import event_saving
from topologies.session.prompt_assembly.history_window import measured_scale
from topologies.session.prompt_assembly.history_window import turn_header_cost
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.prompt_assembly.model_prompt import TurnRender
from topologies.session.prompt_assembly.model_prompt import is_driver_turn
from topologies.session.views.turn_state import INITIAL_TURN_STATE
from topologies.session.views.turn_state import TurnState
from topologies.session.views.turn_state import advance
from topologies.session.session_vocabulary.controls import CONTROL_DEFAULTS
from topologies.session.session_vocabulary.prompt_sources import SESSION_OPEN_SOURCES
from topologies.session.session_vocabulary.prompt_sources import TURN_SCOPED_SOURCES
from topologies.session.session_vocabulary.prompt_sources import parse_prompt_source
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE


class HistoryState(NamedTuple):
    turns: list[tuple[int, int, int, list[tuple[int, int]]]]
    cleared_through: int | None
    dropped: tuple[int, int] | None
    scale: float
    window: int | None
    first_call_scale: float | None = None


class LiveUserTurns:
    deterministic = True

    def __init__(self) -> None:
        self.subscription = Subscription(kinds=frozenset({UserMessage.__name__}))
        self._n = 0

    def update(self, event: Event) -> None:

        payload = event.payload if isinstance(event.payload, dict) else {}
        if payload.get("slash_source") != CONTINUED_SLASH_SOURCE:
            self._n += 1

    def value(self) -> int:
        return self._n


class TurnHistory:
    deterministic = True

    def __init__(self, kinds: frozenset[str]) -> None:
        self.subscription = Subscription(kinds=kinds | {PromptComposed.__name__})
        self._turns: list[list[Any]] = []
        self._render: Any = None
        self._tools: dict[str, str] = {}
        self._driver_turn = False
        self._cleared: int | None = None
        self._dropped: tuple[int, int] | None = None
        self._last_estimate = 0
        self._scale = 1.0
        self._first_call_scale: float | None = None
        self._window: int | None = None

    def update(self, event: Event) -> None:
        payload = event.payload if isinstance(event.payload, dict) else {}
        if event.kind == PromptComposed.__name__:
            self._last_estimate = int(payload.get("total_tokens") or 0)
            return
        if event.kind == TranscriptCompacted.__name__:
            cleared = payload.get("cleared_through_seq")
            dropped = payload.get("dropped_seq_range")
            self._cleared = int(cleared) if isinstance(cleared, int) else None
            self._dropped = (int(dropped[0]), int(dropped[1])) if dropped else None
        elif event.kind == ModelReply.__name__:
            usage = payload.get("usage")
            if isinstance(usage, dict) and isinstance(usage.get("context_window"), int):
                self._window = int(usage["context_window"])
            if isinstance(usage, dict) and not usage.get("estimated", True):
                self._scale = measured_scale(
                    int(usage.get("prompt_tokens") or 0), self._last_estimate
                )
            if isinstance(usage, dict) and isinstance(usage.get("first_call_prompt_tokens"), int):
                self._first_call_scale = measured_scale(
                    int(usage["first_call_prompt_tokens"]), self._last_estimate
                )
        env = {"seq": event.seq, "kind": event.kind, "payload": event.payload}
        if event.kind == UserMessage.__name__:
            self._render, self._tools = TurnRender(), {}
            self._driver_turn = is_driver_turn([env])
            header = 0 if self._driver_turn else turn_header_cost([env])
            self._turns.append([event.seq, event.seq, header, []])
        elif self._render is None:
            return
        self._turns[-1][1] = event.seq
        if not self._driver_turn:
            self._turns[-1][2] += event_cost(env, self._render)
        saving = event_saving(env, self._tools)
        if saving is not None:
            self._turns[-1][3].append(saving)

    def value(self) -> HistoryState:
        return HistoryState(
            turns=[(a, b, c, list(d)) for a, b, c, d in self._turns],
            cleared_through=self._cleared,
            dropped=self._dropped,
            scale=self._scale,
            window=self._window,
            first_call_scale=self._first_call_scale,
        )


class FragmentCohort:
    deterministic = True

    def __init__(self) -> None:
        self.subscription = Subscription(
            kinds=frozenset({PromptFragment.__name__, PromptComposed.__name__})
        )
        self._session_open: list[tuple[int, dict[str, Any]]] = []
        self._turn: list[tuple[int, dict[str, Any]]] = []

    def update(self, event: Event) -> None:
        payload = event.payload if isinstance(event.payload, dict) else {}
        if event.kind == PromptComposed.__name__:
            self._turn.clear()
            return
        raw_source = payload.get("source")
        if not isinstance(raw_source, str):
            return
        source = parse_prompt_source(raw_source)
        if source is None:
            return
        entry = (event.seq, dict(payload))
        if source in SESSION_OPEN_SOURCES:
            self._session_open.append(entry)
        elif source in TURN_SCOPED_SOURCES:
            self._turn.append(entry)

    def value(self) -> list[tuple[int, dict[str, Any]]]:
        merged = _newest_generation(self._session_open) + self._turn
        merged.sort(key=lambda item: item[0])
        return merged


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


class SessionSettings:
    deterministic = True

    def __init__(self) -> None:
        self.subscription = Subscription(
            kinds=frozenset(
                {SessionStarted.__name__, PromptFragment.__name__, SessionChanged.__name__}
            )
        )
        self._settings: dict[str, str] = {}

    def update(self, event: Event) -> None:
        payload = event.payload if isinstance(event.payload, dict) else {}
        if event.kind == SessionStarted.__name__:
            self._settings["driver"] = str(payload.get("driver_model") or "")
            self._settings["bundle"] = str(payload.get("bundle") or "")
            self._settings.setdefault("per_turn", "")
            baseline = payload.get("baseline")
            if isinstance(baseline, dict) and baseline.get("date"):
                self._settings["date"] = str(baseline["date"])
            for control, default in CONTROL_DEFAULTS.items():
                self._settings[control] = str(payload.get(control) or default)
        elif event.kind == PromptFragment.__name__:
            if parse_prompt_source(str(payload.get("source", ""))) == "per_turn":
                self._settings["per_turn"] = str(payload.get("text", ""))
        elif event.kind == SessionChanged.__name__:
            self._settings[str(payload.get("field", ""))] = str(payload.get("new", ""))

    def value(self) -> dict[str, str]:
        return dict(self._settings)


class TurnStateView:
    deterministic = True

    def __init__(self) -> None:
        self.subscription = Subscription(
            kinds=frozenset(
                {
                    RUN_STARTED,
                    UserMessage.__name__,
                    PRODUCER_STARTED,
                    PRODUCER_COMPLETED,
                    PRODUCER_FAILED,
                    ModelReply.__name__,
                    ToolResult.__name__,
                    Returned.__name__,
                    SessionEnded.__name__,
                }
            )
        )
        self._state = INITIAL_TURN_STATE

    def update(self, event: Event) -> None:
        self._state = advance(self._state, event)

    def value(self) -> TurnState:
        return self._state


class SessionViewName(StrEnum):
    RESULTS = "results"
    USER_TURNS = "user_turns"
    USER_MESSAGES = "user_messages"
    RETURNED_TURNS = "returned_turns"
    FRAGMENT_COHORT = "fragment_cohort"
    SESSION_SETTINGS = "session_settings"
    TURN_HISTORY = "turn_history"
    TURN_STATE = "turn_state"


RESULTS: View[list[dict[str, Any]]] = View(
    ViewName(SessionViewName.RESULTS.value),
    lambda: KindBuffer(ToolResult.__name__),
    lambda raw: list(raw),
)
USER_TURNS: View[int] = View(
    ViewName(SessionViewName.USER_TURNS.value), lambda: LiveUserTurns(), lambda raw: int(raw)
)
USER_MESSAGES: View[list[dict[str, Any]]] = View(
    ViewName(SessionViewName.USER_MESSAGES.value),
    lambda: KindBuffer(UserMessage.__name__),
    lambda raw: list(raw),
)
RETURNED_TURNS: View[int] = View(
    ViewName(SessionViewName.RETURNED_TURNS.value),
    lambda: KindCount(Returned.__name__),
    lambda raw: int(raw),
)
FRAGMENT_COHORT: View[list[tuple[int, dict[str, Any]]]] = View(
    ViewName(SessionViewName.FRAGMENT_COHORT.value), lambda: FragmentCohort(), lambda raw: list(raw)
)
SESSION_SETTINGS: View[dict[str, str]] = View(
    ViewName(SessionViewName.SESSION_SETTINGS.value),
    lambda: SessionSettings(),
    lambda raw: dict(raw),
)
TURN_HISTORY: View[Any] = View(
    ViewName(SessionViewName.TURN_HISTORY.value),
    lambda: TurnHistory(TURN_EVENT_KINDS),
    lambda raw: raw,
)
TURN_STATE: View[Any] = View(
    ViewName(SessionViewName.TURN_STATE.value), lambda: TurnStateView(), lambda raw: raw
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
