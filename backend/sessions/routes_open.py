# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Opening a session: the create route, which checks its body and registers the session."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from msgspec import Struct
from signals_gen import SessionCreatedContinuedFrom

from backend.exchange import Exchange
from topologies.session.model_drivers.cli_versions import cache_layout_refusal
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import (
    guidance_bundle,
    guidance_level,
)
from topologies.session.prompt_assembly.roles import resolve_role_prompt
from topologies.session.session_management import state_folders
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_creation.claude_code_transcript import (
    claude_code_continuation,
)
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_vocabulary.controls import Control
from topologies.session.workspace_access.folder import resolve_workspace_argument
from topologies.session.workspace_access.recent_workspaces import remember_workspace


class _AskedSession(Struct, frozen=True, kw_only=True):
    name: str | None
    driver: str
    bundle: str | None
    seed: str
    role: str
    tools: tuple[str, ...] | None
    driver_settings: dict[str, Any] | None
    controls: dict[Control, str | None]
    continued: dict[str, Any] | None
    make_repository: bool


def _asked_workspace(body: dict[str, Any], session_id: str) -> tuple[str, str]:
    shape = str(body.get("workspace_shape") or "flat")
    own_folder = str(state_folders.sessions_base() / session_id / "workspace")
    if body.get("isolate"):
        if shape == "worktree":
            raise ValueError(
                "isolate=true and workspace_shape='worktree' are mutually exclusive; pick one"
            )
        return own_folder, "isolate"
    named = body.get("workspace")
    return resolve_workspace_argument(str(named)) if named else own_folder, shape


def _asked_bundle(body: dict[str, Any], driver: str, probe: OllamaProbe) -> str | None:
    if "bundle" not in body:
        return guidance_bundle(guidance_level(probe.model_class(driver)))
    bundle = body["bundle"]
    return str(bundle) if bundle is not None else None


def _asked_role(body: dict[str, Any], workspace: str) -> str:
    role = str(body.get("role") or "default")
    try:
        resolve_role_prompt(role, repo_root=Path(workspace))
    except Exception as exc:  # noqa: BLE001 — whatever a role's file raises, the client is told
        raise ValueError(f"role {role!r}: {exc}") from exc
    return role


def _asked_tools(body: dict[str, Any]) -> tuple[str, ...] | None:
    tools = body.get("tools")
    if tools is None:
        return None
    if not isinstance(tools, list):
        raise ValueError(f"tools must be a list of strings; got {type(tools).__name__}")
    for tool in tools:
        if not isinstance(tool, str) or not tool:
            raise ValueError(f"tools must be non-empty strings; offending element: {tool!r}")
    return tuple(tools) or None


def _asked_driver_settings(body: dict[str, Any], driver: str) -> dict[str, Any] | None:
    settings = body.get("driver_params")
    if settings is None:
        return None
    if not isinstance(settings, dict):
        raise ValueError(
            f"driver_params must be an object or absent; got {type(settings).__name__}"
        )
    refusal = cache_layout_refusal(driver, settings)
    if refusal:
        raise ValueError(refusal)
    return settings


def _asked_control(body: dict[str, Any], control: Control) -> str | None:
    position = body.get(control)
    if position is not None and not isinstance(position, str):
        raise ValueError(f"{control} must be a string or null; got {type(position).__name__}")
    return position or None


def _asked_continuation(body: dict[str, Any]) -> dict[str, Any] | None:
    asked = body.get("continue_from")
    if asked is None:
        return None
    named = asked if isinstance(asked, dict) else {}
    tool, path = named.get("tool"), named.get("path")
    if tool != SessionCreatedContinuedFrom.CLAUDE_CODE or not isinstance(path, str):
        raise ValueError(
            'continue_from must be {"tool": "claude_code", "path": <a Claude Code session file>}'
        )
    try:
        return claude_code_continuation(Path(path).expanduser())
    except (OSError, ValueError) as exc:
        raise ValueError(f"continue_from: {exc}") from exc


def _asked_make_repository(body: dict[str, Any]) -> bool:
    asked = body.get("make_repository", True)
    if not isinstance(asked, bool):
        raise ValueError(f"make_repository must be a bool; got {type(asked).__name__}")
    return asked


def _asked_session(body: dict[str, Any], workspace: str, probe: OllamaProbe) -> _AskedSession:
    driver = str(body.get("driver") or "deterministic")
    name = body.get("name")
    return _AskedSession(
        name=str(name) if name is not None else None,
        driver=driver,
        bundle=_asked_bundle(body, driver, probe),
        seed=str(body.get("seed_text") or body.get("seed") or ""),
        role=_asked_role(body, workspace),
        tools=_asked_tools(body),
        driver_settings=_asked_driver_settings(body, driver),
        controls={control: _asked_control(body, control) for control in Control},
        continued=_asked_continuation(body),
        make_repository=_asked_make_repository(body),
    )


def _keep_transcript(session_id: str, continued: dict[str, Any] | None) -> str | None:
    if continued is None:
        return None
    target = state_folders.sessions_base() / session_id / "continued_session.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(continued, ensure_ascii=False), encoding="utf-8")
    return str(target)


def _set_driver_settings(
    sessions: Sessions, session_id: str, settings: dict[str, Any] | None
) -> None:
    if settings is None:
        return
    try:
        sessions.manifest_edits.set_driver_params(session_id, settings)
    except ValueError as exc:
        sessions.removal.delete(session_id)
        raise ValueError(f"driver_params: {exc}") from exc


def _answer(manifest: SessionManifest) -> dict[str, object]:
    return {
        "session_id": manifest.session_id,
        "name": manifest.name,
        "record": manifest.record_root,
        "workspace": manifest.workspace,
        "workspace_shape": manifest.workspace_shape,
        "bundle": manifest.bundle,
        Control.LENGTH: manifest.length,
        Control.TONE: manifest.tone,
        Control.HANDOFF: manifest.handoff,
        "role": manifest.role,
        "driver_params": manifest.driver_params,
    }


def session_create(exchange: Exchange) -> None:
    sessions = exchange.app.sessions
    session_id = f"s_{uuid.uuid4().hex[:24]}"
    try:
        body = exchange.read_json_body()
        workspace, workspace_shape = _asked_workspace(body, session_id)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    try:
        Path(workspace).mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        exchange.error(400, f"workspace {workspace!r} is not creatable: {exc}")
        return
    try:
        asked = _asked_session(body, workspace, exchange.app.ollama_probe)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    continued_session = _keep_transcript(session_id, asked.continued)
    try:
        manifest = sessions.catalog.create(
            session_id=session_id,
            name=asked.name,
            driver=asked.driver,
            workspace=workspace,
            workspace_shape=workspace_shape,
            bundle=asked.bundle,
            seed=asked.seed,
            role=asked.role,
            tools=asked.tools,
            driver_params=asked.driver_settings,
            length=asked.controls[Control.LENGTH],
            tone=asked.controls[Control.TONE],
            handoff=asked.controls[Control.HANDOFF],
            continued_session=continued_session,
            make_repository=asked.make_repository,
        )
        _set_driver_settings(sessions, session_id, asked.driver_settings)
    except NameCollisionError as exc:
        taken = {"error": "name already taken", "existing_session_id": exc.existing_session_id}
        exchange.json(taken, 409)
        return
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    except Exception as exc:  # noqa: BLE001 — any other fault of a create is a 500 that names its type
        exchange.fault(exc)
        return
    remember_workspace(manifest.workspace)
    exchange.json(_answer(manifest))
