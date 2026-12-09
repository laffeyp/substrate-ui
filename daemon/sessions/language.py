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
    """One language view being computed for a (session id, record size).

    The request that claimed it computes; the others wait on `done` and read `view` or `error`."""

    def __init__(self) -> None:
        self.done = threading.Event()
        self.view: dict[str, Any] | None = None
        self.error: BaseException | None = None
        # Requests waiting besides the computing one; guarded by `_LanguageFlights._lock`.
        self.joiners = 0


class _LanguageFlights:
    """Single-flight for `GET /api/session/<id>/language`: one computation per (session id, size).

    The lock covers table reads and writes, never the computation. A failed computation leaves no
    cache entry."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._flying: dict[tuple[str, int], _LanguageFlight] = {}

    def claim(
        self, cache: dict[str, tuple[int, dict[str, Any]]], session_id: str, size: int
    ) -> tuple[_LanguageFlight, bool]:
        """The flight to wait on, and whether the caller must compute it.

        A cached view for this size comes back as a flight already done."""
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
        """A request that joined `flight` is gone before its answer."""
        with self._lock:
            flight.joiners -= 1

    def abandon(self, session_id: str, size: int, flight: _LanguageFlight) -> bool:
        """Retire `flight` when its computing request is gone and no other waits on it.

        Returns True when retired (the caller stops the computation); a flight others wait on is
        left to finish."""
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
        """End a flight the caller computed: cache a view, retire the flight, wake the waiters."""
        with self._lock:
            if view is not None:
                cache[session_id] = (size, view)
            if self._flying.get((session_id, size)) is flight:
                del self._flying[(session_id, size)]
        flight.view = view
        flight.error = error
        flight.done.set()


# How often a request that waits for a language view asks whether its client hung up.
LANGUAGE_WAIT_S = 0.25


def _empty_language_view() -> dict[str, Any]:
    """The view of a session with no record, and of one whose language module is off."""
    return {"lines": [], "lanes": {}, "shifts": [], "changes": [], "last_seq": -1}


def _record_bytes(record_root: Path) -> int:
    """The size of a record's files on disk (the language view's cache key); -1 if none yet."""
    if not record_root.is_dir():
        return -1
    return sum(f.stat().st_size for f in record_root.glob("*") if f.is_file())


def _wait_for_flight(h: Exchange, flights: _LanguageFlights, flight: _LanguageFlight) -> bool:
    """Wait for the flight another request computes; False when this client hung up first
    (nothing is answered)."""
    while not flight.done.wait(LANGUAGE_WAIT_S):
        if h.client_hung_up():
            flights.leave(flight)
            return False
    return True


def _session_language(h: Exchange, session_id: str) -> None:
    """GET /api/session/<id>/language: the kernel's language view of the session's record
    (`language_view`: lines, lanes, shifts, changes), cached until the record grows. A session
    with no record yet answers an empty view. A child process (`language_child`) computes it,
    so this interpreter holds no lock while it runs."""
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    if not manifest.language:
        # The language module is off: answer the empty view without reading or profiling the
        # record.
        h.json(_empty_language_view())
        return
    record_root = Path(manifest.record_root)
    size = _record_bytes(record_root)
    cache = h.app.language_cache
    flights = h.app.language_flights
    flight, computes = flights.claim(cache, session_id, size)
    if computes:
        # This request computes for its (session, size); requests arriving meanwhile wait
        # below. The call sits in this method so a failure's SERVER_FAULTED.where names it. If
        # this client hangs up and no other request waits on the flight, the child is killed
        # and nothing is answered.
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
