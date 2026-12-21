# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 213a/b — path 1 (child_session_name) routes into a standing session through the
registry. Kernel K323 made the registry a required argument of `make_delegate`, so the
"no registry" refusal no longer exists."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from pathlib import Path
from typing import Any


from substrate import Initial, Runtime, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from support.session_build import session_config
from substrate_testing.tool_arguments import run_decoded
from support.registry_build import delegate_owners, make_registry


def _reviewer_factory(
    manifest: SessionManifest, first_turn_user_message: UserMessage | None = None
) -> Callable[[Any], None]:
    del first_turn_user_message
    return SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            seed="reviewer",
            tools={},
            turn_max_steps=2,
            session_id=manifest.session_id,
            workspace_path=manifest.workspace,
        )
    )


def test_path_1_routes_into_standing_session_with_real_registry(tmp_path: Path) -> None:
    sessions_base = tmp_path / "sessions"
    sessions_base.mkdir()
    reviewer_workspace = tmp_path / "reviewer_ws"
    reviewer_workspace.mkdir()
    registry = make_registry(base=sessions_base, session_topology_factory=_reviewer_factory)
    registry.catalog.create(
        session_id="s_reviewer",
        name="reviewer",
        driver="deterministic",
        workspace=str(reviewer_workspace),
        workspace_shape="flat",
        bundle=None,
        seed="reviewer",
    )
    reviewer_record = sessions_base / "s_reviewer" / "record"

    asyncio.run(
        Runtime(reviewer_record, persistent=True).resume_with(
            _reviewer_factory(registry.catalog.get("s_reviewer")),
            Initial(
                SESSION_INPUT,
                UserMessage(
                    text="hello",
                    turn_index=0,
                    assembled_prompt="hello",
                    slash_source="chat",
                ),
            ),
        )
    )

    parent_workspace = tmp_path / "parent_ws"
    parent_workspace.mkdir()
    d = make_delegate(
        **delegate_owners(registry),
        parent_session_id="s_parent",
    )
    result = run_decoded(d, [{"task": "please review", "child_session_name": "reviewer"}])

    assert result["via"] == "standing_session:reviewer", result
    assert Path(result["child_root"]) == reviewer_record, result
    assert "answer" in result and result["answer"], result

    envelopes = list(read_record(reviewer_record))
    delegated = [
        e
        for e in envelopes
        if e["kind"] == "UserMessage" and (e["payload"] or {}).get("slash_source") == "delegate"
    ]
    assert len(delegated) == 1, f"expected one delegated UserMessage; got {len(delegated)}"
    assert "please review" in delegated[0]["payload"]["text"]
