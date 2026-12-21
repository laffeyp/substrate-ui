# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The /api/agent bridge: one turn on a session found or made by its name."""

from __future__ import annotations

import uuid
from functools import partial
from pathlib import Path

from signals_gen import Signal

from backend.exchange import Exchange
from backend.sessions.routes_turn import answer_turn_refusal
from backend.trace import TRACE
from topologies.session.events import UserMessage
from topologies.session.exceptions import StoppingError
from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.session_management import state_folders
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_records.catalog import SAFE_RECORD_NAME
from topologies.session.turn_execution.exceptions import SessionEndedMidTurnError
from topologies.session.workspace_access.folder import resolve_workspace_argument

_DEFAULT_TASK = "Use the available tools to help."


def _new_workspace(exchange: Exchange, session_name: str, named_workspace: str) -> str | None:
    if not named_workspace:
        folder = session_name or f"adhoc-{uuid.uuid4().hex[:8]}"
        return str(state_folders.sessions_base() / folder)
    try:
        return resolve_workspace_argument(named_workspace)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return None


def _driver_for(exchange: Exchange, query: dict[str, list[str]], model: str) -> str | None:
    if model == "ollama":
        driver = query.get("name", [""])[0]
        if not driver:
            exchange.error(400, "model=ollama needs name=<ollama tag>")
            return None
        return driver
    if model == "deterministic" or model in KNOWN_CLI_ADAPTERS:
        return model
    choices = ", ".join(["deterministic", "ollama", *sorted(KNOWN_CLI_ADAPTERS)])
    exchange.error(400, f"unknown model {model!r}; one of: {choices}")
    return None


def _make_session(sessions: Sessions, session_name: str, driver: str, workspace: str) -> str:
    session_id = f"s_{uuid.uuid4().hex[:24]}"
    Path(workspace).mkdir(parents=True, exist_ok=True)
    try:
        sessions.catalog.create(
            session_id=session_id,
            name=session_name or None,
            driver=driver,
            workspace=workspace,
            workspace_shape="flat",
            bundle=None,
            seed="",
        )
    except NameCollisionError as exc:
        return exc.existing_session_id
    return session_id


def _task_message(
    sessions: Sessions,
    session_id: str,
    task: str,
    _manifest: SessionManifest,
    _record_root: Path,
) -> UserMessage:
    turn_index = sessions.turn_queue.next_turn_index(session_id)
    TRACE.emit(
        Signal.TURN_ACCEPTED,
        {"session_id": session_id, "turn_index": turn_index, "attachments": 0},
    )
    return UserMessage(text=task, turn_index=turn_index, assembled_prompt="", slash_source="daemon")


def agent_turn(exchange: Exchange, query: dict[str, list[str]]) -> None:
    sessions = exchange.app.sessions
    session_name = query.get("session", [""])[0]
    if session_name and not SAFE_RECORD_NAME.match(session_name):
        exchange.error(400, f"session must be one path component, got {session_name!r}")
        return
    driver = _driver_for(exchange, query, query.get("model", ["deterministic"])[0].lower())
    if driver is None:
        return
    session_id = sessions.names.by_name(session_name) if session_name else None
    if session_id is None:
        workspace = _new_workspace(exchange, session_name, query.get("workspace", [""])[0])
        if workspace is None:
            return
        session_id = _make_session(sessions, session_name, driver, workspace)
    task = query.get("task", [_DEFAULT_TASK])[0]
    try:
        updated, record_root = sessions.dispatcher.turn_sync(
            session_id, resume_event_builder=partial(_task_message, sessions, session_id, task)
        )
    except (StoppingError, SessionEndedMidTurnError) as refusal:
        answer_turn_refusal(exchange, refusal)
        return
    except Exception as exc:  # noqa: BLE001 — any other fault of a turn is a 500 that names its type
        exchange.fault(exc)
        return
    exchange.json(
        {
            "ok": True,
            "session_id": updated.session_id,
            "record": str(record_root),
            "status": updated.status,
        }
    )
