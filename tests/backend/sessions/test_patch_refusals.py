# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a change to a session answers when it cannot be made, text by text, and what it leaves."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from support.serving import call, serving

import server

NO_SYSTEM_FLAG = (
    "driver_params.cache_layout needs a driver with a system channel flag; 'deterministic' has none"
)


@pytest.fixture
def base(app: server.App) -> Iterator[str]:
    with serving(app) as url:
        yield f"{url}/api/session"


def _created(base: str, name: str) -> str:
    return str(call("POST", base, {"name": name})[1]["session_id"])


@pytest.mark.parametrize(
    ("body", "refusal"),
    [
        (
            {"seed": "a", "workspace": "b", "colour": "c", "driver": 5},
            "fields ['seed', 'workspace'] are not PATCH-able yet; "
            "SessionManifest schema growth needed (piece-B follow-up)",
        ),
        ({"colour": "c", "age": 1, "driver": 5}, "unknown PATCH fields: ['age', 'colour']"),
        ({}, "PATCH body has no mutable fields"),
        ({"driver": ""}, "driver must be a non-empty string"),
        ({"name": 5, "tools": 5}, "name must be a non-empty string"),
        ({"tools": ["bash", ""], "per_turn": 5}, "tools must be a list of non-empty strings"),
        ({"tools": None}, "tools must be a list of non-empty strings"),
        ({"per_turn": 5, "bundle": 5}, "per_turn must be a string or null; got int"),
        ({"bundle": 5, "guidance": 5}, "bundle must be a string or null; got int"),
        ({"guidance": "", "language": 5}, "guidance must be a level name; got ''"),
        (
            {"guidance": "loud"},
            "unknown guidance level 'loud'; one of auto, harness, low, medium, high",
        ),
        ({"language": 1, "length": 5}, "language must be a boolean"),
        ({"tone": 5, "length": []}, "length must be a string or null; got list"),
        ({"handoff": 5, "driver_params": 5}, "handoff must be a string or null; got int"),
        ({"length": "endless"}, "length must be one of ['terse', 'normal', 'full']; got 'endless'"),
        ({"driver_params": 5}, "driver_params must be an object or null; got int"),
        ({"driver_params": {"cache_layout": True}}, NO_SYSTEM_FLAG),
        (
            {"driver_params": {"think": 1}},
            "driver_params: driver_params.think must be a bool; got int",
        ),
    ],
)
def test_a_change_names_what_it_cannot_take(base: str, body: dict[str, Any], refusal: str) -> None:
    session = f"{base}/{_created(base, 'one')}"
    before = call("GET", session)[1]
    assert call("PATCH", session, body) == (400, {"error": refusal})
    assert call("GET", session)[1] == before


def test_an_unknown_bundle_is_named(base: str) -> None:
    status, answer = call("PATCH", f"{base}/{_created(base, 'one')}", {"bundle": "absent"})
    assert status == 400
    assert answer["error"].startswith("unknown bundle 'absent': ")


def test_a_taken_name_names_the_session_that_has_it(base: str) -> None:
    holder, other = _created(base, "held"), _created(base, "other")
    before = call("GET", f"{base}/{other}")[1]
    body = {"driver": "claude", "tools": ["bash"], "name": "held"}
    assert call("PATCH", f"{base}/{other}", body) == (
        409,
        {"error": "name already taken", "existing_session_id": holder},
    )
    assert call("GET", f"{base}/{other}")[1] == before


def test_a_later_refusal_leaves_every_field_unchanged(base: str) -> None:
    session = f"{base}/{_created(base, 'one')}"
    before = call("GET", session)[1]
    body = {"language": 5, "tools": ["bash"], "driver": "claude", "name": "two"}
    assert call("PATCH", session, body) == (400, {"error": "language must be a boolean"})
    assert call("GET", session)[1] == before


def test_a_refused_model_switch_keeps_the_driver(base: str) -> None:
    body = {"driver": "claude", "driver_params": {"cache_layout": True}}
    session = f"{base}/{call('POST', base, body)[1]['session_id']}"
    before = call("GET", session)[1]
    switch = {"driver": "codex", "driver_params": {"cache_layout": True}}
    status, answer = call("PATCH", session, switch)
    assert (status, answer["error"]) == (
        400,
        "driver_params.cache_layout needs a driver with a system channel flag; 'codex' has none",
    )
    assert call("GET", session)[1] == before


def test_the_settings_are_read_against_the_driver_of_the_same_request(base: str) -> None:
    session = f"{base}/{_created(base, 'one')}"
    body = {"driver_params": {"cache_layout": True}, "driver": "claude"}
    status, answer = call("PATCH", session, body)
    assert (status, answer["driver_params"]) == (200, {"cache_layout": True})


def test_names_that_cannot_be_read_are_a_fault_and_no_refusal(app: server.App, base: str) -> None:
    session = f"{base}/{_created(base, 'one')}"
    (app.sessions.base / "by-name.json").write_bytes(b'{"one": "\xff"}')
    status, answer = call("PATCH", session, {"name": "two"})
    assert status == 500
    assert answer["error"].startswith("UnicodeDecodeError: ")
