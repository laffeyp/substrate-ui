# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view's route: the answers a session's language request gets."""

from __future__ import annotations

from pathlib import Path

from substrate import CRCMismatchError, RecordGapError

from backend.exchange import Exchange
from topologies.session.language_analysis.exceptions import ChildAbandonedError
from topologies.session.language_analysis.views_cache import empty_language_view
from topologies.session.session_records.damage import damage_words

LANGUAGE_WAIT_S = 0.25


def session_language(exchange: Exchange, session_id: str) -> None:
    manifest = exchange.app.sessions.catalog.get(session_id)
    if manifest is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    if not manifest.language:
        exchange.json(empty_language_view())
        return
    try:
        view = exchange.app.language_views.view(
            Path(manifest.record_root), exchange.client_hung_up, LANGUAGE_WAIT_S
        )
    except ChildAbandonedError:
        return
    except (RecordGapError, CRCMismatchError) as exc:
        exchange.record_torn(damage_words(exc))
        return
    exchange.json(view)
