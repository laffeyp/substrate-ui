# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session topology's configuration as one frozen object.

`SessionConfig` is the Parameter Object for `session_topology`. It is a build-time argument and
never reaches a record, so its field annotations resolve lazily and the type-only imports below stay
under `TYPE_CHECKING`.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Protocol

from msgspec import Struct

if TYPE_CHECKING:
    from pathlib import Path

    from substrate_language_models.model_call import Responder
    from substrate import TerminationPolicy
    from topologies.session.build_and_review_runs.run_specification import RunSpec
    from substrate_tools.background_tasks import TaskTable
    from substrate_tools.tool import Tool
    from topologies.session.session_records.run_lineage.run_record import ParentLink
    from topologies.session.events import TopologyRunEnded
    from topologies.session.events import UserMessage
    from topologies.session.model_drivers.mcp_channel import McpChannels


class RunEndings(Protocol):
    def drain_ended(self, parent: ParentLink) -> list[TopologyRunEnded]: ...


class SessionConfig(Struct, frozen=True):
    driver: Responder
    driver_name: str
    driver_context_tokens: int
    seed: str
    tools: dict[str, Tool]
    session_id: str
    workspace_path: str
    per_turn: str = ""
    max_turns: int = 200
    turn_max_steps: int = 200
    workspace_shape: str = "flat"
    bundle: str | None = None
    parent_session_id: str | None = None
    parent_seq_at_call: int | None = None
    script: list[tuple[str, list[Any]]] | None = None
    driver_headroom_frac: float = 0.6
    first_turn_user_message: UserMessage | None = None
    role: str | None = None
    role_repo_root: Path | None = None
    parent_context: dict[str, Any] | None = None
    baseline: dict[str, Any] | None = None
    cache_layout: bool = False
    memory: bool = False
    model_class: str = ""
    mcp: bool = False
    driver_context_source: str = ""
    length: str | None = None
    tone: str | None = None
    handoff: str | None = None
    language: bool = False
    run: RunSpec | None = None
    continued_session: dict[str, Any] | None = None
    channels: McpChannels | None = None
    tasks: TaskTable | None = None
    runs: RunEndings | None = None
    termination: TerminationPolicy | None = None
