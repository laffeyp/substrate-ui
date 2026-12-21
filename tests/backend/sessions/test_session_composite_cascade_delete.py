# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the deletion of a parent session deletes its children, and that every record
stays."""

from __future__ import annotations

from pathlib import Path

import server
from session_pair import create_pair
from support.serving import call_raw, post_accepted


def test_delete_parent_cascades_to_child_and_preserves_records(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, store = base_and_store
    pair = create_pair(app.sessions, str(store / "ws"))
    for session_id in pair:
        post_accepted(f"{url}/api/session/{session_id}/turn", {"text": "seed"})
    records = [Path(app.sessions.catalog.get(session_id).record_root) for session_id in pair]

    parent_id, _child_id = pair
    status, answer = call_raw("DELETE", f"{url}/api/session/{parent_id}", timeout=15)
    assert status == 204, answer

    for session_id, record in zip(pair, records, strict=True):
        assert app.sessions.catalog.get(session_id) is None
        assert record.is_dir()
