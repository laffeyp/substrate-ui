# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 217e — POST /api/session/<id>/turn body accepts `context`.

Shape: `{"text": "...", "context": {"parent_seq_range": [lo, hi], "kinds": [str, ...]}?}`
Malformed context returns 400. Well-formed context prefixes a slice of this
session's own record to `UserMessage.assembled_prompt`; `UserMessage.text`
stays raw. Missing context works unchanged (backwards-compat).

"""

from __future__ import annotations

from pathlib import Path

import pytest
from _serving import call, serving  # noqa: E402
from substrate_boundary import api  # noqa: E402

import server  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base


def _post_json(url: str, body: dict, timeout: float = 30) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=timeout)
    return status, payload


def _create(base: str, workspace: Path) -> str:
    _s, body = _post_json(
        base + "/api/session",
        {"driver": "deterministic", "workspace": str(workspace)},
    )
    return body["session_id"]


def test_turn_without_context_unchanged(base: str, tmp_path: Path) -> None:
    """Backwards compat: a turn body with no `context` field works exactly as before."""
    sid = _create(base, tmp_path / "wsp")
    status, body = _post_json(base + f"/api/session/{sid}/turn", {"text": "hello"})
    assert status == 200
    assert body["status"] == "parked"


def test_turn_with_context_prefixes_assembled_prompt(
    app: server.App, base: str, tmp_path: Path
) -> None:
    """First turn builds record history. Second turn with `context` reads a
    slice of THIS session's record and prefixes it to `assembled_prompt`.
    The record's second UserMessage envelope carries the prefixed text.
    """
    sid = _create(base, tmp_path / "wsp")
    # Turn 1: populate the record with envelopes to slice from.
    _post_json(base + f"/api/session/{sid}/turn", {"text": "compute (2+3)*4"})
    manifest = app.registry.get(sid)
    record_root = Path(manifest.record_root)
    # Turn 2: pass context selecting turn 1's reply (a FinalAnswer filter takes v0.3 replies).
    envs = list(api.read_record(record_root))
    max_seq = max(int(e["seq"]) for e in envs)
    status, _body = _post_json(
        base + f"/api/session/{sid}/turn",
        {
            "text": "continue that thought",
            "context": {"parent_seq_range": [0, max_seq], "kinds": ["FinalAnswer"]},
        },
    )
    assert status == 200
    # The second UserMessage on the record carries a prefixed assembled_prompt;
    # `text` stays as the raw user text.
    envs = list(api.read_record(record_root))
    user_msgs = [e for e in envs if e["kind"] == "UserMessage"]
    assert len(user_msgs) == 2
    turn_2 = user_msgs[1]["payload"]
    assert turn_2["text"] == "continue that thought"
    assert "context from parent record" in turn_2["assembled_prompt"]
    assert "continue that thought" in turn_2["assembled_prompt"]


def test_turn_malformed_context_returns_400(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _post_json(
        base + f"/api/session/{sid}/turn",
        {"text": "hi", "context": "not-an-object"},
    )
    assert status == 400
    assert "context" in body["error"]


def test_turn_context_missing_seq_range_returns_400(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _post_json(
        base + f"/api/session/{sid}/turn",
        {"text": "hi", "context": {"kinds": ["UserMessage"]}},  # no seq_range
    )
    assert status == 400
    assert "parent_seq_range" in body["error"]
