# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The /api/agent bridge: one turn on a session found or made by its name."""

from __future__ import annotations

import re
import uuid
from pathlib import Path
from typing import Any, cast

from signals_gen import Signal, SessionCreatedContinuedFrom, SessionCreatedWorkspaceShape
from substrate_boundary import NameCollision, SessionEndedMidTurn, SessionRegistry
from daemon import paths
from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS
from daemon.exchange import Exchange
from daemon.sessions.lifecycle import DaemonStopping, refuse_turn_while_stopping
from daemon.sessions.routes_turn import answer_turn_refusal
from daemon.workspace.target import resolve_workspace_arg
from daemon.trace import TRACE


SESSION_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


def _new_workspace(exchange: Exchange, session_name: str, named_workspace: str) -> str | None:
    if not named_workspace:
        return str(paths.sessions_base() / (session_name or f"adhoc-{uuid.uuid4().hex[:8]}"))
    try:
        return resolve_workspace_arg(named_workspace)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return None


def _driver_for(exchange: Exchange, q: dict[str, list[str]], model: str) -> str | None:
    # `model=ollama` with `name=X` sets driver=X, the form PATCH of the driver uses.
    if model == "ollama":
        driver = q.get("name", [""])[0]
        if not driver:
            # No default tag: it would be a third model default beside `agent_models`'
            # preference list and the manifests'.
            exchange.error(400, "model=ollama needs name=<ollama tag>")
            return None
        return driver
    if model == "deterministic" or model in KNOWN_CLI_ADAPTERS:
        return model
    # Any other value is a 400: a real adapter missing from the known list (codex,
    # cursor-agent) would otherwise get the deterministic stub's canned replies.
    choices = ", ".join(["deterministic", "ollama", *sorted(KNOWN_CLI_ADAPTERS)])
    exchange.error(400, f"unknown model {model!r}; one of: {choices}")
    return None


def agent_turn(h: Exchange, q: dict[str, list[str]]) -> None:
    """`/api/agent`: find or create a session by name and run one turn through `turn_sync`.

    A repeated `session` name reuses that session; a new name creates one. Concurrent calls on
    a session serialize on the registry's per-session `threading.Lock`.

    Query params:
      - session: session name (find-or-create key). Missing → adhoc.
      - task: the user message text for this turn.
      - model: `deterministic` (default), `ollama` (with `name`), or a KNOWN_CLI_ADAPTERS key.
      - name: the Ollama model tag; required when model=ollama (400 without it).
      - workspace: an absolute path for the session's workspace.

    Response: `{record, session_id, ok: true}`.
    """
    if h.app.registry is None:
        # A caller reaching here without a registry is a real 503: main() installs the
        # registry before any request is served.
        h.error(503, "session registry not initialized (boot ordering)")
        return

    session_name = q.get("session", [""])[0] or ""
    task = q.get("task", [""])[0] or "Use the available tools to help."
    model = (q.get("model", ["deterministic"])[0] or "deterministic").lower()
    ws_arg = q.get("workspace", [""])[0]
    if session_name and not SESSION_NAME.match(session_name):
        h.error(400, f"session must be one path component, got {session_name!r}")
        return
    driver = _driver_for(h, q, model)
    if driver is None:
        return

    # Find or create by name: a free name creates, a hit resumes.
    session_id: str | None = None
    if session_name:
        session_id = h.app.registry.by_name(session_name)

    if session_id is None:
        session_id = f"s_{uuid.uuid4().hex[:24]}"
        workspace = _new_workspace(h, session_name, ws_arg)
        if workspace is None:
            return
        Path(workspace).mkdir(parents=True, exist_ok=True)
        try:
            h.app.registry.create(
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
            # Another caller created this name first; reuse that session.
            session_id = exc.existing_session_id

    # Route the task as a UserMessage through turn_sync, the seam POST /api/session/<id>/turn
    # uses; the per-session lock serializes.
    from substrate_boundary import UserMessage as SessionUserMessage

    def _build(_manifest: Any, _record_root: Path) -> Any:
        refuse_turn_while_stopping(h.app)
        next_turn_index = cast(SessionRegistry, h.app.registry).next_turn_index(session_id)
        # The turn is handed to the kernel now, under the session's lock.
        TRACE.emit(
            Signal.TURN_ACCEPTED,
            {"session_id": session_id, "turn_index": next_turn_index, "attachments": 0},
        )
        return SessionUserMessage(
            text=task,
            turn_index=next_turn_index,
            assembled_prompt="",  # per_turn reaches the prompt once, from the builder
            slash_source="daemon",
        )

    try:
        updated_manifest, root_after = h.app.registry.turn_sync(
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
