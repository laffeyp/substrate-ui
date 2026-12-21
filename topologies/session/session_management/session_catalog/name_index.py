# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The name index: session names to ids, in memory and in `by-name.json` under its lock file."""

from __future__ import annotations

import fcntl
import json
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path

from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.manifest_file import atomic_write_json

BY_NAME_FILENAME = "by-name.json"
BY_NAME_LOCK_FILENAME = ".by-name.lock"


def _names_in(text: str) -> dict[str, str]:
    held = json.loads(text)
    return {str(name): str(owner) for name, owner in held.items()} if isinstance(held, dict) else {}


def _refuse_if_taken(index: dict[str, str], name: str, session_id: str) -> None:
    owner = index.get(name, session_id)
    if owner != session_id:
        raise NameCollisionError(name=name, existing_session_id=owner)


class NameIndex:
    def __init__(self, base: Path) -> None:
        self._path = base / BY_NAME_FILENAME
        self._lock_path = base / BY_NAME_LOCK_FILENAME
        self._by_name: dict[str, str] = {}

    def by_name(self, name: str) -> str | None:
        return self._by_name.get(name)

    def merge_from_disk(self) -> None:
        self._by_name = {**self._read(), **self._by_name}

    @contextmanager
    def claim(self, name: str, session_id: str) -> Iterator[None]:
        with self._changing() as index:
            _refuse_if_taken(index, name, session_id)
            index[name] = session_id
            yield

    def rename(self, session_id: str, old_name: str | None, new_name: str) -> None:
        with self._changing() as index:
            _refuse_if_taken(index, new_name, session_id)
            if old_name is not None:
                index.pop(old_name, None)
            index[new_name] = session_id

    def release(self, name: str, session_id: str) -> None:
        with self._changing() as index:
            if index.get(name) == session_id:
                del index[name]

    def prune(self, is_known: Callable[[str], bool]) -> None:
        with self._changing() as index:
            for name in [name for name, owner in index.items() if not is_known(owner)]:
                del index[name]

    @contextmanager
    def _changing(self) -> Iterator[dict[str, str]]:
        self._lock_path.parent.mkdir(parents=True, exist_ok=True)
        with self._lock_path.open("a", encoding="utf-8") as lock:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
            index = self._read()
            yield index
            self._by_name = dict(index)
            atomic_write_json(self._path, index)

    def _read(self) -> dict[str, str]:
        try:
            with self._path.open("r", encoding="utf-8") as file:
                fcntl.flock(file.fileno(), fcntl.LOCK_SH)
                return _names_in(file.read())
        except (OSError, json.JSONDecodeError):
            return {}
