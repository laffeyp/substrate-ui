# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Test construction of the session owners: one place that builds them."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_management.sessions import Sessions
from topologies.session.turn_execution.dispatcher import SessionTopologyFactory
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from support.session_build import session_config
from substrate import Topology
from substrate_language_models.model_call import Responder


def make_registry(
    base: Path,
    session_topology_factory: SessionTopologyFactory | None = None,
    **construction: object,
) -> Sessions:
    return Sessions(
        base=base,
        session_topology_factory=session_topology_factory,
        on_session_created=lambda manifest: None,
        **construction,
    )


def delegate_owners(sessions: Sessions) -> dict[str, Any]:
    return {
        "catalog": sessions.catalog,
        "names": sessions.names,
        "dispatcher": sessions.dispatcher,
        "interrupter": sessions.interrupter,
    }


def build_registry(tmp_path: Path, responder: Responder, **config_overrides: object) -> Sessions:
    def factory(
        manifest: SessionManifest, first_turn_user_message: UserMessage | None = None
    ) -> Topology:
        continued = (
            json.loads(Path(manifest.continued_session).read_text(encoding="utf-8"))
            if manifest.continued_session
            else None
        )
        return SessionTopology(
            config=session_config(
                driver=responder,
                seed=manifest.seed,
                tools={},
                turn_max_steps=4,
                session_id=manifest.session_id,
                workspace_path=manifest.workspace,
                first_turn_user_message=first_turn_user_message,
                continued_session=continued,
                **config_overrides,
            )
        )

    return make_registry(tmp_path / "sessions", factory)


def run_turn(
    registry: Sessions,
    session_id: str,
    text: str,
    timeout: float | None = None,
    **turn_kwargs: object,
) -> tuple[SessionManifest, Path]:
    def build(_m: SessionManifest, _root: Path) -> UserMessage:
        return UserMessage(
            text=text,
            turn_index=registry.turn_queue.next_turn_index(session_id),
            assembled_prompt=text,
            slash_source="user",
        )

    return registry.dispatcher.turn_sync(
        session_id, resume_event_builder=build, timeout_seconds=timeout, **turn_kwargs
    )


def scratch_ws(name: str) -> str:
    return os.path.join(os.environ["SUBSTRATE_HOME"], "workspaces", name)


def open_with_one_turn(registry: Sessions, workspace: Path, session_id: str) -> None:
    registry.catalog.create(
        session_id=session_id,
        name=None,
        driver="deterministic",
        workspace=str(workspace),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    message = UserMessage(text="hi", turn_index=0, assembled_prompt="hi", slash_source="user")
    registry.dispatcher.turn_sync(session_id, message)
