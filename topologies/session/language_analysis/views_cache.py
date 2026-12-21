# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view of a record root, computed again only when the record grew, with one
computation for each record root and size shared by every request that asks for it."""

from __future__ import annotations

import threading
from collections.abc import Callable
from concurrent.futures import Future, wait
from pathlib import Path
from typing import Any

from topologies.session.language_analysis.child_process import LanguageChildren
from topologies.session.language_analysis.exceptions import ChildAbandonedError

type View = dict[str, Any]
type FlightKey = tuple[Path, int]


class _LanguageFlight:
    def __init__(self) -> None:
        self.view: Future[View] = Future()
        self.joiners = 0


def empty_language_view() -> View:
    return {"lines": [], "lanes": {}, "shifts": [], "changes": [], "last_seq": -1}


def record_bytes(record_root: Path) -> int:
    if not record_root.is_dir():
        return -1
    return sum(f.stat().st_size for f in record_root.glob("*") if f.is_file())


class LanguageViews:
    def __init__(self, children: LanguageChildren) -> None:
        self._children = children
        self._lock = threading.Lock()
        self._cache: dict[Path, tuple[int, View]] = {}
        self._flying: dict[FlightKey, _LanguageFlight] = {}

    def view(self, record_root: Path, abandoned: Callable[[], bool], wait_seconds: float) -> View:
        key = (record_root, record_bytes(record_root))
        with self._lock:
            cached_size, cached = self._cache.get(record_root, (None, {}))
            if cached_size == key[1]:
                return cached
            joined = self._flying.get(key)
            if joined is not None:
                joined.joiners += 1
            else:
                started = self._flying[key] = _LanguageFlight()
        if joined is not None:
            return self._wait_for(joined, abandoned, wait_seconds)
        return self._compute(key, started, abandoned)

    def stop(self) -> int:
        return self._children.stop_all()

    def _wait_for(
        self, flight: _LanguageFlight, abandoned: Callable[[], bool], wait_seconds: float
    ) -> View:
        while not wait([flight.view], wait_seconds).done:
            if abandoned():
                with self._lock:
                    flight.joiners -= 1
                raise ChildAbandonedError("the request for the language view is gone")
        return flight.view.result()

    def _compute(
        self, key: FlightKey, flight: _LanguageFlight, abandoned: Callable[[], bool]
    ) -> View:
        record_root, size = key
        try:
            view = (
                empty_language_view()
                if size < 0
                else self._children.compute(
                    record_root, lambda: abandoned() and self._leave(key, flight)
                )
            )
        except BaseException as error:
            self._land(key, flight)
            flight.view.set_exception(error)
            raise
        with self._lock:
            self._cache[record_root] = (size, view)
        self._land(key, flight)
        flight.view.set_result(view)
        return view

    def _leave(self, key: FlightKey, flight: _LanguageFlight) -> bool:
        with self._lock:
            if flight.joiners > 0 or self._flying.get(key) is not flight:
                return False
            del self._flying[key]
            return True

    def _land(self, key: FlightKey, flight: _LanguageFlight) -> None:
        with self._lock:
            if self._flying.get(key) is flight:
                del self._flying[key]
