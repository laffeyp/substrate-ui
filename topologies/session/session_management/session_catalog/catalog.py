# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The catalog of sessions: every session's manifest, its write lock and the session folders."""

from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable
from contextlib import AbstractContextManager, nullcontext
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
from topologies.session.session_management.state_folders import WORKTREES_FOLDER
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
        for folder in sorted(self._base.iterdir()):
            path = folder / MANIFEST_FILENAME
            if folder.name == WORKTREES_FOLDER or not path.exists():
                continue
            if not self._load(folder.name, path):
                skipped.append(folder.name)
        with self._manifest_write_lock:
            self._names.prune(lambda session_id: session_id in self._manifests)
        return skipped

    def _load(self, folder_name: str, path: Path) -> bool:
        seen = self._manifests.get(folder_name)
        try:
            manifest = manifest_from_dict(json.loads(path.read_text(encoding="utf-8")))
        except (OSError, KeyError, TypeError, ValueError):
            return False
        status = manifest.status
        if status is not SessionStatus.ENDED:
            status = scan_record_status(Path(manifest.record_root))
        with self._manifest_write_lock:
            if self._manifests.get(manifest.session_id) is not seen:
                return True
            if status is not manifest.status:
                manifest = replace(manifest, status=status)
                atomic_write_json(path, manifest_to_dict(manifest))
            self._manifests[manifest.session_id] = manifest
        return True

    def _known(self, session_id: str) -> SessionManifest:
        manifest = self._manifests.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return manifest

    def _keep(self, manifest: SessionManifest) -> SessionManifest:
        path = self._base / manifest.session_id / MANIFEST_FILENAME
        atomic_write_json(path, manifest_to_dict(manifest))
        self._manifests[manifest.session_id] = manifest
        return manifest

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
            place = self._base / WORKTREES_FOLDER / session_id
            workspace = str(make_worktree(Path(workspace), branch, place))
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
        claimed: AbstractContextManager[None] = nullcontext()
        if name is not None:
            claimed = self._names.claim(name, session_id)
        with claimed:
            self._keep(manifest)
        self._on_created(manifest)
        return manifest

    def set_name(self, session_id: str, name: str) -> SessionManifest:
        with self._manifest_write_lock:
            manifest = self._known(session_id)
            self._names.rename(session_id, manifest.name, name)
            return self._keep(replace(manifest, name=name))

    def get(self, session_id: str) -> SessionManifest | None:
        return self._manifests.get(session_id)

    def list_all(self) -> list[SessionManifest]:
        with self._manifest_write_lock:
            return list(self._manifests.values())

    def has_session_dir(self, session_id: str) -> bool:
        return (self._base / session_id).exists()

    def remove(self, session_id: str) -> SessionManifest:
        with self._manifest_write_lock:
            manifest = self._known(session_id)
            if manifest.name is not None:
                self._names.release(manifest.name, session_id)
            (self._base / session_id / MANIFEST_FILENAME).unlink(missing_ok=True)
            del self._manifests[session_id]
            return manifest

    def update(self, session_id: str, **fields: object) -> SessionManifest:
        with self._manifest_write_lock:
            return self._keep(replace(self._known(session_id), **fields))
