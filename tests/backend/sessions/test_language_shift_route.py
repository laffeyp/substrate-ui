# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a lasting change in the length of a model's replies reaches the language route. A
scripted driver gives 22 short replies and then long ones."""

from __future__ import annotations


from itertools import chain, cycle, islice, repeat

import pytest

import server
from support.scripted_replies import ScriptedReplies
from support.serving import call

SHORT = ["One two three four five.", "One two three four five six.", "One two three four."]
LONG = " ".join(["This reply is much longer than every reply before it."] * 6)


def test_a_reply_shift_reaches_the_route(
    app: server.App, base: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    scripted = ScriptedReplies(chain(islice(cycle(SHORT), 22), repeat(LONG)))
    real = app.responders.responder
    monkeypatch.setattr(
        app.responders,
        "responder",
        lambda name, params=None, workspace=None, session_id=None: (
            scripted if name == "scripted" else real(name, params, workspace=workspace)
        ),
    )
    _s, body = call("POST", base + "/api/session", {"driver": "scripted"})
    sid = body["session_id"]
    for i in range(24):
        call("POST", base + f"/api/session/{sid}/turn", {"text": f"Question {i}?"}, timeout=60)
    _s, view = call("GET", base + f"/api/session/{sid}/language")
    model = [s for s in view["shifts"] if s["stream"] == "model"]
    assert any(
        s["measure"] == "words" and s["direction"] == "up" and s["turn"] == 22 for s in model
    ), model
