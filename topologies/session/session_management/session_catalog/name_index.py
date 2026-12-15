# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The name index: session names to ids, in memory and in `by-name.json` under its lock file."""

from __future__ import annotations

import fcntl
import json
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from topologies.session.session_management.session_catalog.manifest_file import atomic_write_json

BY_NAME_FILENAME = "by-name.json"
BY_NAME_LOCK_FILENAME = ".by-name.lock"


class NameCollision(Exception):
    def __init__(self, name: str, existing_session_id: str) -> None:
        super().__init__(f"session name {name!r} already taken by {existing_session_id!r}")
        self.name = name
        self.existing_session_id = existing_session_id


class _FlockedIndex:
    def __init__(self, index_path: Path, lock_path: Path) -> None:
        self._index_path = index_path
        self._lock_path = lock_path
        self._index: dict[str, str] = {}
        self._lock_fp: Any = None

    def __enter__(self) -> dict[str, str]:
        self._lock_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock_fp = self._lock_path.open("a", encoding="utf-8")
        fcntl.flock(self._lock_fp.fileno(), fcntl.LOCK_EX)
        if self._index_path.exists():
            try:
                with self._index_path.open("r", encoding="utf-8") as fp:
                    data = json.load(fp)
                if isinstance(data, dict):
                    self._index = {str(k): str(v) for k, v in data.items()}
            except (OSError, json.JSONDecodeError):
                self._index = {}
        return self._index

    def __exit__(self, exc_type: Any, exc: Any, tb: Any) -> None:
        try:
            if exc is None:
                atomic_write_json(self._index_path, dict(self._index))
        finally:
            fcntl.flock(self._lock_fp.fileno(), fcntl.LOCK_UN)
            self._lock_fp.close()


def _flocked(index_path: Path) -> _FlockedIndex:
    lock_path = index_path.parent / BY_NAME_LOCK_FILENAME
    return _FlockedIndex(index_path=index_path, lock_path=lock_path)


class NameIndex:
    def __init__(self, base: Path) -> None:
        self._base = base
        self._by_name: dict[str, str] = {}

    def by_name(self, name: str) -> str | None:
        return self._by_name.get(name)

    def merge_from_disk(self) -> None:
        self._by_name = {**self._read_index(), **self._by_name}

    @contextmanager
    def claim(self, name: str, session_id: str) -> Iterator[None]:
        with _flocked(self._base / BY_NAME_FILENAME) as index:
            if name in index and index[name] != session_id:
                raise NameCollision(name=name, existing_session_id=index[name])
            index[name] = session_id
            yield
            self._by_name = dict(index)

    def rename(self, session_id: str, old_name: str | None, new_name: str) -> None:
        with _flocked(self._base / BY_NAME_FILENAME) as index:
            if new_name in index and index[new_name] != session_id:
                raise NameCollision(name=new_name, existing_session_id=index[new_name])
            if old_name is not None and old_name in index:
                del index[old_name]
            index[new_name] = session_id
            self._by_name = dict(index)

    def release(self, name: str, session_id: str) -> None:
        with _flocked(self._base / BY_NAME_FILENAME) as index:
            if index.get(name) == session_id:
                del index[name]
            self._by_name = dict(index)

    def prune(self, is_known: Callable[[str], bool]) -> None:
        with _flocked(self._base / BY_NAME_FILENAME) as index:
            for name in [n for n, sid in index.items() if not is_known(sid)]:
                del index[name]
            self._by_name = dict(index)

    def _read_index(self) -> dict[str, str]:
        path = self._base / BY_NAME_FILENAME
        if not path.exists():
            return {}
        try:
            with path.open("r", encoding="utf-8") as fp:
                fcntl.flock(fp.fileno(), fcntl.LOCK_SH)
                try:
                    data = json.load(fp)
                finally:
                    fcntl.flock(fp.fileno(), fcntl.LOCK_UN)
        except (OSError, json.JSONDecodeError):
            return {}
        return {str(k): str(v) for k, v in data.items()} if isinstance(data, dict) else {}
