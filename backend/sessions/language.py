# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view's route: the answers a session's language request gets."""

from __future__ import annotations

from pathlib import Path

from substrate import CRCMismatchError, RecordGapError

from backend.exchange import Exchange
from topologies.session.language_analysis.exceptions import ChildAbandonedError
from topologies.session.session_records.damage import damage_words
from topologies.session.language_analysis.views_cache import empty_language_view

LANGUAGE_WAIT_S = 0.25


def session_language(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    if not manifest.language:
        h.json(empty_language_view())
        return
    try:
        view = h.app.language_views.view(
            Path(manifest.record_root), h.client_hung_up, LANGUAGE_WAIT_S
        )
    except ChildAbandonedError:
        return
    except (RecordGapError, CRCMismatchError) as exc:
        h.record_torn(damage_words(exc))
        return
    h.json(view)
