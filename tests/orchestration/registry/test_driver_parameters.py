# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Tests that each driver parameter is taken or refused, and in which words."""

from __future__ import annotations

from pathlib import Path

import pytest

from support.registry_build import make_registry
from topologies.session.session_management.sessions import Sessions

SESSION = "s_driver"


@pytest.fixture
def sessions(tmp_path: Path) -> Sessions:
    registry = make_registry(base=tmp_path / "sessions")
    registry.catalog.create(
        session_id=SESSION,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    return registry


@pytest.mark.parametrize(
    "given",
    [
        {},
        {"think": False, "cache_layout": True},
        {"max_tokens": 0, "num_ctx": 1, "timeout": 0.5},
        {"timeout": 30, "driver_version": ""},
        {"script": []},
        {"script": [["bash", []]], "reasoning_effort": "x-high"},
    ],
)
def test_a_good_parameter_is_kept_as_given(sessions: Sessions, given: dict[str, object]) -> None:
    kept = sessions.manifest_edits.set_driver_params(SESSION, given)

    assert kept.driver_params == given


@pytest.mark.parametrize(
    ("given", "words"),
    [
        ({"think": 1}, "driver_params.think must be a bool; got int"),
        ({"cache_layout": "on"}, "driver_params.cache_layout must be a bool; got str"),
        ({"max_tokens": True}, "driver_params.max_tokens must be numeric, not bool"),
        ({"max_tokens": 1.5}, "driver_params.max_tokens must be int; got float"),
        ({"max_tokens": -1}, "driver_params.max_tokens must be ≥ 0; got -1"),
        ({"num_ctx": 0}, "driver_params.num_ctx must be ≥ 1; got 0"),
        ({"timeout": "9"}, "driver_params.timeout must be int|float; got str"),
        ({"timeout": 0}, "driver_params.timeout must be > 0; got 0"),
        ({"driver_version": True}, "driver_params.driver_version must be str; got bool"),
        ({"script": True}, "driver_params.script must be numeric, not bool"),
        ({"script": "bash"}, "driver_params.script must be list; got str"),
        ({"script": [["bash"]]}, "driver_params.script must be a list of [tool, args] pairs"),
        ({"reasoning_effort": 3}, "driver_params.reasoning_effort must be str; got int"),
        (
            {"reasoning_effort": "High"},
            "driver_params.reasoning_effort must match [a-z][a-z0-9-]{0,15}; got 'High'",
        ),
        ({"think": 1, "max_tokens": -1}, "driver_params.think must be a bool; got int"),
    ],
)
def test_a_bad_parameter_is_refused_in_its_words(
    sessions: Sessions, given: dict[str, object], words: str
) -> None:
    with pytest.raises(ValueError) as refused:  # noqa: PT011 — the whole text is compared below
        sessions.manifest_edits.set_driver_params(SESSION, given)

    assert str(refused.value) == words


def test_an_unknown_key_is_refused_before_a_bad_value(sessions: Sessions) -> None:
    with pytest.raises(ValueError, match=r"driver_params: unknown keys \['speed'\]; allowed: \["):
        sessions.manifest_edits.set_driver_params(SESSION, {"think": 1, "speed": 2})


def test_an_unknown_session_is_refused_before_its_values(sessions: Sessions) -> None:
    with pytest.raises(KeyError, match="unknown session_id 's_none'"):
        sessions.manifest_edits.set_driver_params("s_none", {"think": 1})
