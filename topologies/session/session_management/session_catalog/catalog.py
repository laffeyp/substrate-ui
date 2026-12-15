# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The catalog of sessions: every session's manifest, its write lock and the session folders."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.session_catalog.manifest import WorkspaceShape
from topologies.session.session_management.session_catalog.manifest import check_controls
from topologies.session.session_management.session_catalog.manifest import manifest_from_dict
from topologies.session.session_management.session_catalog.manifest import manifest_to_dict
from topologies.session.session_management.session_catalog.manifest import replace
from topologies.session.session_management.session_catalog.manifest_file import MANIFEST_FILENAME
from topologies.session.session_management.session_catalog.manifest_file import atomic_write_json
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.session_management.session_catalog.record_status import scan_record_status
from topologies.session.workspace_access.git_rules import ensure_repository
from topologies.session.workspace_access.git_rules import make_worktree


class SessionCatalog:
    def __init__(
        self, base: Path, names: NameIndex, on_created: Callable[[SessionManifest], None]
    ) -> None:
        self._base = base
        self._on_created = on_created
        self._names = names
        self._manifests: dict[str, SessionManifest] = {}
        self._manifest_write_lock = threading.Lock()

    def boot_scan(self) -> list[str]:
        skipped: list[str] = []
        with self._manifest_write_lock:
            self._names.merge_from_disk()
        for session_dir in sorted(self._base.iterdir()):
            if not session_dir.is_dir():
                continue
            if session_dir.name == "wt":
                continue
            manifest_path = session_dir / MANIFEST_FILENAME
            if not manifest_path.exists():
                continue
            seen = self._manifests.get(session_dir.name)
            try:
                raw = json.loads(manifest_path.read_text(encoding="utf-8"))
                manifest = manifest_from_dict(raw)
            except (OSError, json.JSONDecodeError, KeyError, TypeError, ValueError):
                skipped.append(session_dir.name)
                continue
            if manifest.status == SessionStatus.ENDED:
                true_status = SessionStatus.ENDED
            else:
                true_status = scan_record_status(Path(manifest.record_root))
            with self._manifest_write_lock:
                if self._manifests.get(manifest.session_id) is not seen:
                    continue
                if true_status != manifest.status:
                    manifest = replace(manifest, status=true_status)
                    atomic_write_json(manifest_path, manifest_to_dict(manifest))
                self._manifests[manifest.session_id] = manifest
        with self._manifest_write_lock:
            self._names.prune(lambda session_id: session_id in self._manifests)
        return skipped

    def create(
        self,
        *,
        session_id: str,
        name: str | None,
        driver: str,
        workspace: str,
        workspace_shape: str,
        bundle: str | None,
        seed: str,
        role: str = "default",
        tools: tuple[str, ...] | None = None,
        parent: ParentLink | None = None,
        created_at: float | None = None,
        driver_params: dict[str, Any] | None = None,
        length: str | None = None,
        tone: str | None = None,
        branch: str | None = None,
        handoff: str | None = None,
        continued_session: str | None = None,
        make_repository: bool = True,
    ) -> SessionManifest:
        check_controls(length, tone, handoff)
        if make_repository:
            ensure_repository(Path(workspace))
        elif branch is not None:
            raise ValueError("a branch needs a repository; make_repository=False names none")
        if branch is not None:
            workspace = str(make_worktree(Path(workspace), branch, self._base / "wt" / session_id))
            workspace_shape = WorkspaceShape.WORKTREE
        manifest = SessionManifest(
            session_id=session_id,
            name=name,
            created_at=created_at if created_at is not None else time.time(),
            driver=driver,
            workspace=workspace,
            workspace_shape=workspace_shape,
            record_root=str(self._base / session_id / "record"),
            status=SessionStatus.RUNNING,
            bundle=bundle,
            seed=seed,
            role=role,
            tools=tools,
            parent=parent,
            driver_params=driver_params,
            length=length,
            tone=tone,
            handoff=handoff,
            continued_session=continued_session,
        )
        session_dir = self._base / session_id
        if name is not None:
            with self._names.claim(name, session_id):
                session_dir.mkdir(parents=True, exist_ok=True)
                atomic_write_json(session_dir / MANIFEST_FILENAME, manifest_to_dict(manifest))
                self._manifests[session_id] = manifest
        else:
            session_dir.mkdir(parents=True, exist_ok=True)
            atomic_write_json(session_dir / MANIFEST_FILENAME, manifest_to_dict(manifest))
            self._manifests[session_id] = manifest
        self._on_created(manifest)
        return manifest

    def set_name(self, session_id: str, name: str) -> SessionManifest:
        if session_id not in self._manifests:
            raise KeyError(f"unknown session_id {session_id!r}")
        with self._manifest_write_lock:
            manifest = self._manifests.get(session_id)
            if manifest is None:
                raise KeyError(f"unknown session_id {session_id!r}")
            self._names.rename(session_id, manifest.name, name)
            updated = replace(manifest, name=name)
            atomic_write_json(
                self._base / session_id / MANIFEST_FILENAME, manifest_to_dict(updated)
            )
            self._manifests[session_id] = updated
        return updated

    def get(self, session_id: str) -> SessionManifest | None:
        return self._manifests.get(session_id)

    def list_all(self) -> list[SessionManifest]:
        with self._manifest_write_lock:
            return list(self._manifests.values())

    def has_session_dir(self, session_id: str) -> bool:
        return (self._base / session_id).exists()

    def remove(self, session_id: str) -> SessionManifest:
        with self._manifest_write_lock:
            manifest = self._manifests.get(session_id)
            if manifest is None:
                raise KeyError(f"unknown session_id {session_id!r}")
            if manifest.name is not None:
                self._names.release(manifest.name, session_id)
            manifest_path = self._base / session_id / MANIFEST_FILENAME
            try:
                manifest_path.unlink()
            except FileNotFoundError:
                pass
            self._manifests.pop(session_id, None)
            return manifest

    def update(self, session_id: str, **fields: Any) -> SessionManifest:
        with self._manifest_write_lock:
            manifest = self._manifests.get(session_id)
            if manifest is None:
                raise KeyError(f"unknown session_id {session_id!r}")
            updated = replace(manifest, **fields)
            atomic_write_json(
                self._base / session_id / MANIFEST_FILENAME, manifest_to_dict(updated)
            )
            self._manifests[session_id] = updated
            return updated
