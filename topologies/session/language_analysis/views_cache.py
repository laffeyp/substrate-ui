# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view of a record root, computed again only when the record grew, with one
computation for each record root and size shared by every request that asks for it."""

from __future__ import annotations

import threading
from collections.abc import Callable
from pathlib import Path
from typing import Any, cast

from topologies.session.language_analysis.exceptions import ChildAbandonedError
from topologies.session.language_analysis.child_process import LanguageChildren


class _LanguageFlight:
    def __init__(self) -> None:
        self.done = threading.Event()
        self.view: dict[str, Any] | None = None
        self.error: BaseException | None = None
        self.joiners = 0


def empty_language_view() -> dict[str, Any]:
    return {"lines": [], "lanes": {}, "shifts": [], "changes": [], "last_seq": -1}


def record_bytes(record_root: Path) -> int:
    if not record_root.is_dir():
        return -1
    return sum(f.stat().st_size for f in record_root.glob("*") if f.is_file())


class LanguageViews:
    def __init__(self, children: LanguageChildren) -> None:
        self._children = children
        self._lock = threading.Lock()
        self._cache: dict[Path, tuple[int, dict[str, Any]]] = {}
        self._flying: dict[tuple[Path, int], _LanguageFlight] = {}

    def view(
        self, record_root: Path, abandoned: Callable[[], bool], wait_seconds: float
    ) -> dict[str, Any]:
        size = record_bytes(record_root)
        flight, computes = self._claim(record_root, size)
        if not computes:
            return self._join(record_root, flight, abandoned, wait_seconds)
        try:
            view = (
                empty_language_view()
                if size < 0
                else self._children.compute(
                    record_root,
                    lambda: abandoned() and self._abandon(record_root, size, flight),
                )
            )
        except ChildAbandonedError:
            self._settle(record_root, size, flight, None, None)
            raise
        except BaseException as exc:
            self._settle(record_root, size, flight, None, exc)
            raise
        self._settle(record_root, size, flight, view, None)
        return view

    def stop(self) -> int:
        return self._children.stop_all()

    def _join(
        self,
        record_root: Path,
        flight: _LanguageFlight,
        abandoned: Callable[[], bool],
        wait_seconds: float,
    ) -> dict[str, Any]:
        while not flight.done.wait(wait_seconds):
            if abandoned():
                with self._lock:
                    flight.joiners -= 1
                raise ChildAbandonedError("the request for the language view is gone")
        if flight.error is not None:
            raise flight.error
        return cast(dict[str, Any], flight.view)

    def _claim(self, record_root: Path, size: int) -> tuple[_LanguageFlight, bool]:
        with self._lock:
            cached = self._cache.get(record_root)
            if cached is not None and cached[0] == size:
                hit = _LanguageFlight()
                hit.view = cached[1]
                hit.done.set()
                return hit, False
            flight = self._flying.get((record_root, size))
            if flight is not None:
                flight.joiners += 1
                return flight, False
            flight = self._flying[(record_root, size)] = _LanguageFlight()
            return flight, True

    def _abandon(self, record_root: Path, size: int, flight: _LanguageFlight) -> bool:
        with self._lock:
            if flight.joiners > 0 or self._flying.get((record_root, size)) is not flight:
                return False
            del self._flying[(record_root, size)]
            return True

    def _settle(
        self,
        record_root: Path,
        size: int,
        flight: _LanguageFlight,
        view: dict[str, Any] | None,
        error: BaseException | None,
    ) -> None:
        with self._lock:
            if view is not None:
                self._cache[record_root] = (size, view)
            if self._flying.get((record_root, size)) is flight:
                del self._flying[(record_root, size)]
        flight.view = view
        flight.error = error
        flight.done.set()
