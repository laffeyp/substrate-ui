# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view's route, and the one computation its requests for a record share."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any, cast

from daemon.exchange import Exchange
from language_child import ChildAbandoned


class _LanguageFlight:
    def __init__(self) -> None:
        self.done = threading.Event()
        self.view: dict[str, Any] | None = None
        self.error: BaseException | None = None
        self.joiners = 0


class LanguageFlights:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._flying: dict[tuple[str, int], _LanguageFlight] = {}

    def claim(
        self, cache: dict[str, tuple[int, dict[str, Any]]], session_id: str, size: int
    ) -> tuple[_LanguageFlight, bool]:
        with self._lock:
            cached = cache.get(session_id)
            if cached is not None and cached[0] == size:
                hit = _LanguageFlight()
                hit.view = cached[1]
                hit.done.set()
                return hit, False
            flight = self._flying.get((session_id, size))
            if flight is not None:
                flight.joiners += 1
                return flight, False
            flight = self._flying[(session_id, size)] = _LanguageFlight()
            return flight, True

    def leave(self, flight: _LanguageFlight) -> None:
        with self._lock:
            flight.joiners -= 1

    def abandon(self, session_id: str, size: int, flight: _LanguageFlight) -> bool:
        with self._lock:
            if flight.joiners > 0 or self._flying.get((session_id, size)) is not flight:
                return False
            del self._flying[(session_id, size)]
            return True

    def settle(
        self,
        cache: dict[str, tuple[int, dict[str, Any]]],
        session_id: str,
        size: int,
        flight: _LanguageFlight,
        view: dict[str, Any] | None,
        error: BaseException | None,
    ) -> None:
        with self._lock:
            if view is not None:
                cache[session_id] = (size, view)
            if self._flying.get((session_id, size)) is flight:
                del self._flying[(session_id, size)]
        flight.view = view
        flight.error = error
        flight.done.set()


LANGUAGE_WAIT_S = 0.25


def _empty_language_view() -> dict[str, Any]:
    return {"lines": [], "lanes": {}, "shifts": [], "changes": [], "last_seq": -1}


def _record_bytes(record_root: Path) -> int:
    if not record_root.is_dir():
        return -1
    return sum(f.stat().st_size for f in record_root.glob("*") if f.is_file())


def _wait_for_flight(h: Exchange, flights: LanguageFlights, flight: _LanguageFlight) -> bool:
    while not flight.done.wait(LANGUAGE_WAIT_S):
        if h.client_hung_up():
            flights.leave(flight)
            return False
    return True


def session_language(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.sessions.catalog.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    if not manifest.language:
        h.json(_empty_language_view())
        return
    record_root = Path(manifest.record_root)
    size = _record_bytes(record_root)
    cache = h.app.language_cache
    flights = h.app.language_flights
    flight, computes = flights.claim(cache, session_id, size)
    if computes:
        try:
            view = (
                _empty_language_view()
                if size < 0
                else h.app.language_children.compute(
                    record_root,
                    lambda: h.client_hung_up() and flights.abandon(session_id, size, flight),
                )
            )
        except ChildAbandoned:
            flights.settle(cache, session_id, size, flight, None, None)
            return
        except BaseException as exc:
            flights.settle(cache, session_id, size, flight, None, exc)
            raise
        flights.settle(cache, session_id, size, flight, view, None)
    else:
        if not _wait_for_flight(h, flights, flight):
            return
        if flight.error is not None:
            raise flight.error
        view = cast(dict[str, Any], flight.view)
    h.json(view)
