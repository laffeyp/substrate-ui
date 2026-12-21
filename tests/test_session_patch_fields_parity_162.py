# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each field of a session that a person may change is taken by the route and is changed by it. A
field the route took as known and did not handle, or handled and did not know, fails here."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from support.serving import call, serving

import server


@pytest.fixture
def base(app: server.App) -> Iterator[str]:
    with serving(app) as url:
        yield f"{url}/api/session"


@pytest.mark.parametrize(
    ("field", "value", "attribute", "kept"),
    [
        ("driver", "claude", "driver", "claude"),
        ("name", "renamed", "name", "renamed"),
        ("tools", ["bash"], "tools", ("bash",)),
        ("per_turn", "be brief", "per_turn", "be brief"),
        ("bundle", "harness", "bundle", "harness"),
        ("guidance", "low", "bundle", "standard-low"),
        ("language", False, "language", False),
        ("length", "terse", "length", "terse"),
        ("tone", "blunt", "tone", "blunt"),
        ("handoff", "rare", "handoff", "rare"),
        ("driver_params", {"max_tokens": 5}, "driver_params", {"max_tokens": 5}),
    ],
)
def test_every_handled_field_is_patchable_and_every_patchable_field_is_handled(
    app: server.App, base: str, field: str, value: object, attribute: str, kept: object
) -> None:
    session_id = call("POST", base, {"bundle": None})[1]["session_id"]
    before = app.sessions.catalog.get(session_id)
    status, answer = call("PATCH", f"{base}/{session_id}", {field: value})
    assert status == 200, answer
    after = app.sessions.catalog.get(session_id)
    assert getattr(before, attribute) != kept
    assert getattr(after, attribute) == kept
