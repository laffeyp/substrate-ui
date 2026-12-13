# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The /api/agent bridge: one turn on a session found or made by its name."""

from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any, cast

from signals_gen import Signal, SessionCreatedContinuedFrom, SessionCreatedWorkspaceShape
from orchestration.registry.name_index import NameCollision
from orchestration.turns.dispatcher import SessionEndedMidTurn
from daemon.exchange import Exchange
from daemon.sessions.lifecycle import DaemonStopping, refuse_turn_while_stopping
from daemon.sessions.routes_turn import answer_turn_refusal
from daemon.trace import TRACE
from orchestration import state_folders
from orchestration.drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from orchestration.records.catalog import SAFE_RECORD_NAME
from orchestration.sessions import Sessions
from orchestration.workspace.folder import resolve_workspace_argument


def _new_workspace(exchange: Exchange, session_name: str, named_workspace: str) -> str | None:
    if not named_workspace:
        return str(
            state_folders.sessions_base() / (session_name or f"adhoc-{uuid.uuid4().hex[:8]}")
        )
    try:
        return resolve_workspace_argument(named_workspace)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return None


def _driver_for(exchange: Exchange, q: dict[str, list[str]], model: str) -> str | None:
    if model == "ollama":
        driver = q.get("name", [""])[0]
        if not driver:
            exchange.error(400, "model=ollama needs name=<ollama tag>")
            return None
        return driver
    if model == "deterministic" or model in KNOWN_CLI_ADAPTERS:
        return model
    choices = ", ".join(["deterministic", "ollama", *sorted(KNOWN_CLI_ADAPTERS)])
    exchange.error(400, f"unknown model {model!r}; one of: {choices}")
    return None


def agent_turn(h: Exchange, q: dict[str, list[str]]) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return

    session_name = q.get("session", [""])[0] or ""
    task = q.get("task", [""])[0] or "Use the available tools to help."
    model = (q.get("model", ["deterministic"])[0] or "deterministic").lower()
    ws_arg = q.get("workspace", [""])[0]
    if session_name and not SAFE_RECORD_NAME.match(session_name):
        h.error(400, f"session must be one path component, got {session_name!r}")
        return
    driver = _driver_for(h, q, model)
    if driver is None:
        return

    session_id: str | None = None
    if session_name:
        session_id = h.app.sessions.names.by_name(session_name)

    if session_id is None:
        session_id = f"s_{uuid.uuid4().hex[:24]}"
        workspace = _new_workspace(h, session_name, ws_arg)
        if workspace is None:
            return
        Path(workspace).mkdir(parents=True, exist_ok=True)
        try:
            h.app.sessions.catalog.create(
                session_id=session_id,
                name=session_name or None,
                driver=driver,
                workspace=workspace,
                workspace_shape="flat",
                bundle=None,
                seed="",
            )
            TRACE.emit(
                Signal.SESSION_CREATED,
                {
                    "session_id": session_id,
                    "driver": str(driver),
                    "workspace_shape": SessionCreatedWorkspaceShape.FLAT,
                    "continued_from": SessionCreatedContinuedFrom.NONE,
                },
            )
        except NameCollision as exc:
            session_id = exc.existing_session_id

    from substrate_boundary import UserMessage as SessionUserMessage

    def _build(_manifest: Any, _record_root: Path) -> Any:
        refuse_turn_while_stopping(h.app)
        next_turn_index = cast(Sessions, h.app.sessions).turn_queue.next_turn_index(session_id)
        TRACE.emit(
            Signal.TURN_ACCEPTED,
            {"session_id": session_id, "turn_index": next_turn_index, "attachments": 0},
        )
        return SessionUserMessage(
            text=task,
            turn_index=next_turn_index,
            assembled_prompt="",
            slash_source="daemon",
        )

    try:
        updated_manifest, root_after = h.app.sessions.dispatcher.turn_sync(
            session_id, resume_event_builder=_build
        )
    except (DaemonStopping, SessionEndedMidTurn) as refusal:
        answer_turn_refusal(h, refusal)
        return
    except Exception as exc:  # noqa: BLE001 — bridge surfaces the class + text
        h.fault(exc)
        return

    h.json(
        {
            "ok": True,
            "session_id": updated_manifest.session_id,
            "record": str(root_after),
            "status": updated_manifest.status,
        }
    )
