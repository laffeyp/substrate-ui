# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Hands a task of one session to another: the `delegate` tool and the slice of record it gives."""

from topologies.session.child_session_delegation.delegate_tool import (
    make_delegate,
    prefix_context_slice,
)

__all__ = ["make_delegate", "prefix_context_slice"]
