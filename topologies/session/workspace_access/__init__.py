# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The folder a session works in: its path, its git repository, and the folders used lately."""

from topologies.session.workspace_access.exceptions import WorkspaceEscapeError
from topologies.session.workspace_access.folder import (
    resolve_workspace_argument,
    workspace_target,
)
from topologies.session.workspace_access.git_rules import (
    ensure_repository,
    make_detached_worktree,
    make_worktree,
    session_worktree_diff,
)
from topologies.session.workspace_access.recent_workspaces import (
    canonical_workspace,
    is_per_session_sandbox,
    remember_workspace,
)

__all__ = [
    "WorkspaceEscapeError",
    "canonical_workspace",
    "ensure_repository",
    "is_per_session_sandbox",
    "make_detached_worktree",
    "make_worktree",
    "remember_workspace",
    "resolve_workspace_argument",
    "session_worktree_diff",
    "workspace_target",
]
