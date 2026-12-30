# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a run session is given: its driver, its worktree, the commit it starts from and its first
message."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from substrate_language_models.model_call import Responder
from topologies.session.events import UserMessage
from topologies.session.model_drivers.context_window import ContextWindow
from topologies.session.session_vocabulary.kinds import RUN_SLASH_SOURCE


class RunDriver:
    def __init__(
        self,
        name: str,
        window: ContextWindow,
        for_worktree: Callable[[Path], Responder],
        tools_withheld: str,
    ) -> None:
        self.name = name
        self.window = window
        self.for_worktree = for_worktree
        self.tools_withheld = tools_withheld


@dataclass(frozen=True)
class RunSpec:
    worktree: Path
    base: str
    first_message: str
    expected_branch: str | None = None


def first_message(spec: RunSpec) -> UserMessage:
    return UserMessage(
        text=spec.first_message, turn_index=0, assembled_prompt="", slash_source=RUN_SLASH_SOURCE
    )
