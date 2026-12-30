# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the tokens a provider's prompt holds beyond Substrate's count of it, and the cut that
leaves room for them."""

from __future__ import annotations

from pathlib import Path

import pytest
from support.session_build import session_config

from substrate import Event
from substrate_language_models.command_line.responder import CommandLineResponder
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.triggers.inputs import extra_tokens
from topologies.session.triggers.inputs import history_ticket
from topologies.session.triggers.inputs import session_facts
from topologies.session.views.projections import TURN_HISTORY
from topologies.session.views.projections import HistoryState


CLAUDE = CommandLineResponder(["claude"], name="claude", stream_format="claude-stream-json")
CODEX = CommandLineResponder(["codex"], name="codex", stream_format="codex-json")
OLLAMA = OllamaResponder("llama3.2:1b")


def _after_one_reply(usage: dict[str, object]) -> HistoryState:
    view = TURN_HISTORY.for_new_run()
    for seq, kind, payload in (
        (1, "PromptComposed", {"total_tokens": 1000}),
        (2, "ModelReply", {"usage": usage}),
    ):
        view.update(Event(seq=seq, kind=kind, schema="", producer=None, t=0.0, payload=payload))
    return view.value()


@pytest.mark.parametrize(
    ("driver", "usage", "extra"),
    [
        (CLAUDE, {"prompt_tokens": 50_000, "first_call_prompt_tokens": 18_000}, 17_000),
        (CLAUDE, {"prompt_tokens": 500, "first_call_prompt_tokens": 500}, -500),
        (CODEX, {"prompt_tokens": 50_000}, 0),
        (OLLAMA, {"prompt_tokens": 1200}, 200),
    ],
    ids=["first_call", "below_the_count", "a_total_of_every_call", "one_call_a_turn"],
)
def test_the_extra_is_the_reported_prompt_less_substrates_count(
    tmp_path: Path, driver: object, usage: dict[str, int], extra: int
) -> None:
    config = session_config(driver=driver, tools={}, session_id="s", workspace_path=str(tmp_path))
    state = _after_one_reply({"estimated": False, **usage})
    assert extra_tokens(session_facts(config), state) == extra


@pytest.mark.parametrize("driver", [CLAUDE, OLLAMA], ids=["claude", "ollama"])
def test_there_is_no_extra_before_a_report(tmp_path: Path, driver: object) -> None:
    config = session_config(driver=driver, tools={}, session_id="s", workspace_path=str(tmp_path))
    state = _after_one_reply({"estimated": True, "prompt_tokens": 3})
    assert extra_tokens(session_facts(config), state) == 0


@pytest.mark.parametrize(("field", "extra"), [("driver", 0), ("bundle", 17_000)])
def test_a_change_of_driver_forgets_the_last_report(tmp_path: Path, field: str, extra: int) -> None:
    view = TURN_HISTORY.for_new_run()
    usage = {"estimated": False, "prompt_tokens": 18_000, "first_call_prompt_tokens": 18_000}
    for seq, kind, payload in (
        (1, "UserMessage", {"text": "hello", "turn_index": 0}),
        (2, "PromptComposed", {"total_tokens": 1000}),
        (3, "ModelReply", {"text": "hi", "usage": usage}),
        (4, "SessionChanged", {"field": field, "old": "a", "new": "b"}),
    ):
        view.update(Event(seq=seq, kind=kind, schema="", producer=None, t=0.0, payload=payload))
    after = OLLAMA if field == "driver" else CLAUDE
    config = session_config(driver=after, tools={}, session_id="s", workspace_path=str(tmp_path))
    assert extra_tokens(session_facts(config), view.value()) == extra


def test_a_long_next_message_keeps_every_turn_of_a_short_claude_session(tmp_path: Path) -> None:
    driver = CommandLineResponder(["claude"], name="claude", stream_format="claude-stream-json")
    config = session_config(
        driver=driver,
        context_window=1_000_000,
        max_output_tokens=128_000,
        tools={},
        session_id="s_measured",
        workspace_path=str(tmp_path),
    )
    usage = {"estimated": False, "prompt_tokens": 17_879, "first_call_prompt_tokens": 17_879}
    view = TURN_HISTORY.for_new_run()
    for seq, kind, payload in (
        (1, "UserMessage", {"text": "hello", "turn_index": 0}),
        (2, "PromptComposed", {"total_tokens": 200}),
        (3, "ModelReply", {"text": "hi", "usage": usage}),
        (4, "UserMessage", {"text": "word " * 10_000, "turn_index": 1}),
    ):
        view.update(Event(seq=seq, kind=kind, schema="", producer=None, t=0.0, payload=payload))
    ticket = history_ticket(session_facts(config), view.value(), [], [], 4)
    assert (ticket.from_seq, ticket.dropped) == (1, None)
