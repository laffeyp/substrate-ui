# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a plain reply reaches the next prompt once, and that a final answer that differs from
it is there too."""

from __future__ import annotations

from typing import Any

from topologies.session.prompt_assembly import model_prompt as t


def _turn(*events: tuple[str, dict[str, Any]]) -> list[dict[str, Any]]:
    return [{"kind": kind, "payload": payload} for kind, payload in events]


def test_a_plain_answer_renders_once() -> None:
    turn = _turn(
        (t.KIND_USER_MESSAGE, {"text": "hello", "turn_index": 0}),
        (t.KIND_MODEL_REPLY, {"text": "hi there"}),
        (t.KIND_FINAL_ANSWER, {"text": "hi there"}),
    )
    prompt = "\n".join(t.render_turns([turn]))
    assert prompt.count("hi there") == 1, prompt


def test_a_final_answer_that_differs_still_renders() -> None:
    turn = _turn(
        (t.KIND_USER_MESSAGE, {"text": "sum", "turn_index": 0}),
        (t.KIND_MODEL_REPLY, {"text": '{"final": "42"}'}),
        (t.KIND_FINAL_ANSWER, {"text": "42"}),
    )
    prompt = "\n".join(t.render_turns([turn]))
    assert "FINAL: 42" in prompt, prompt
