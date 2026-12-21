# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""How a session is opened: from its manifest, or as the continuation of another program's."""

from topologies.session.session_management.session_creation.claude_code_transcript import (
    claude_code_continuation,
)
from topologies.session.session_management.session_creation.from_manifest import (
    SessionOpening,
    SessionOwners,
    topology_from_manifest,
)

__all__ = [
    "SessionOpening",
    "SessionOwners",
    "claude_code_continuation",
    "topology_from_manifest",
]
