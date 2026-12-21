# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The catalog of sessions: each one's manifest, its name, its status and what may change."""

from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.manifest import (
    SessionManifest,
    SessionStatus,
    WorkspaceShape,
)
from topologies.session.session_management.session_catalog.manifest_edits import ManifestEdits
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.session_management.session_catalog.record_status import (
    RecordState,
    next_turn_index_from_record,
    record_state,
    scan_record_status,
)
from topologies.session.session_management.session_catalog.status_buckets import (
    STATUS_ORDER,
    by_workspace,
    sessions_by_status,
)

__all__ = [
    "STATUS_ORDER",
    "EndCallbacks",
    "ManifestEdits",
    "NameCollisionError",
    "NameIndex",
    "RecordState",
    "SessionCatalog",
    "SessionManifest",
    "SessionStatus",
    "WorkspaceShape",
    "by_workspace",
    "next_turn_index_from_record",
    "record_state",
    "scan_record_status",
    "sessions_by_status",
]
