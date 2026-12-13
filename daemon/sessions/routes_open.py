# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Opening a session: the create route, which checks its body and registers the session."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from signals_gen import Signal, SessionCreatedContinuedFrom
from substrate_boundary import Control, guidance_bundle, guidance_level
from orchestration.registry.name_index import NameCollision
from daemon.exchange import Exchange
from daemon.trace import TRACE
from orchestration import state_folders
from orchestration.drivers.cli_versions import cache_layout_refusal
from orchestration.opening.claude_code_transcript import claude_code_continuation
from orchestration.workspace.folder import resolve_workspace_argument
from orchestration.workspace.recent_workspaces import remember_workspace


def session_create(h: Exchange) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    driver = str(body.get("driver") or "deterministic")
    name = body.get("name")
    _workspace_arg = body.get("workspace")
    workspace_shape = str(body.get("workspace_shape") or "flat")
    isolate = bool(body.get("isolate"))
    if isolate and workspace_shape == "worktree":
        h.error(
            400,
            "isolate=true and workspace_shape='worktree' are mutually exclusive; pick one",
        )
        return
    _minted_sid = f"s_{uuid.uuid4().hex[:24]}"
    _forced_session_id: str | None = None
    if isolate:
        workspace_shape = "isolate"
        workspace = str(state_folders.sessions_base() / _minted_sid / "workspace")
        _forced_session_id = _minted_sid
    elif _workspace_arg:
        try:
            workspace = resolve_workspace_argument(str(_workspace_arg))
        except ValueError as exc:
            h.error(400, str(exc))
            return
    else:
        workspace = str(state_folders.sessions_base() / _minted_sid / "workspace")
        _forced_session_id = _minted_sid
    try:
        Path(workspace).mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        h.error(400, f"workspace {workspace!r} is not creatable: {exc}")
        return
    seed = str(body.get("seed_text") or body.get("seed") or "")
    if "bundle" in body:
        bundle = body.get("bundle")
    else:
        bundle = guidance_bundle(guidance_level(h.app.ollama_probe.model_class(driver)))
    role = str(body.get("role") or "default")
    try:
        from substrate_boundary import resolve_role_prompt

        resolve_role_prompt(role, repo_root=Path(workspace))
    except Exception as exc:  # noqa: BLE001 — RegistrationError forwarded as 400
        h.error(400, f"role {role!r}: {exc}")
        return
    tools_raw = body.get("tools")
    tools: tuple[str, ...] | None = None
    if tools_raw is not None:
        if not isinstance(tools_raw, list):
            h.error(400, f"tools must be a list of strings; got {type(tools_raw).__name__}")
            return
        for t in tools_raw:
            if not isinstance(t, str) or not t:
                h.error(400, f"tools must be non-empty strings; offending element: {t!r}")
                return
        tools = tuple(tools_raw) if tools_raw else None
    driver_params_raw = body.get("driver_params")
    driver_params: dict[str, Any] | None = None
    if driver_params_raw is not None:
        if not isinstance(driver_params_raw, dict):
            h.error(
                400,
                f"driver_params must be an object or absent; got {type(driver_params_raw).__name__}",
            )
            return
        driver_params = dict(driver_params_raw)
        refusal = cache_layout_refusal(str(driver), driver_params)
        if refusal:
            h.error(400, refusal)
            return
    controls: dict[str, str | None] = {}
    for control in Control:
        raw = body.get(control)
        if raw is not None and not isinstance(raw, str):
            h.error(400, f"{control} must be a string or null; got {type(raw).__name__}")
            return
        controls[control] = raw or None
    continue_from = body.get("continue_from")
    continued: dict[str, Any] | None = None
    if continue_from is not None:
        if (
            not isinstance(continue_from, dict)
            or continue_from.get("tool") != SessionCreatedContinuedFrom.CLAUDE_CODE
            or not isinstance(continue_from.get("path"), str)
        ):
            h.error(
                400,
                'continue_from must be {"tool": "claude_code", "path": <a Claude Code session file>}',
            )
            return
        try:
            continued = claude_code_continuation(Path(continue_from["path"]).expanduser())
        except (OSError, ValueError, UnicodeDecodeError) as exc:
            h.error(400, f"continue_from: {exc}")
            return
    make_repository = body.get("make_repository", True)
    if not isinstance(make_repository, bool):
        h.error(400, f"make_repository must be a bool; got {type(make_repository).__name__}")
        return
    session_id = _forced_session_id or f"s_{uuid.uuid4().hex[:24]}"
    continued_path: str | None = None
    if continued is not None:
        target = state_folders.sessions_base() / session_id / "continued_session.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(continued, ensure_ascii=False), encoding="utf-8")
        continued_path = str(target)
    try:
        manifest = h.app.sessions.catalog.create(
            session_id=session_id,
            name=str(name) if name is not None else None,
            driver=driver,
            workspace=workspace,
            workspace_shape=workspace_shape,
            bundle=str(bundle) if bundle is not None else None,
            seed=seed,
            role=role,
            tools=tools,
            driver_params=driver_params,
            length=controls[Control.LENGTH],
            tone=controls[Control.TONE],
            handoff=controls[Control.HANDOFF],
            continued_session=continued_path,
            make_repository=make_repository,
        )
        if driver_params is not None:
            try:
                h.app.sessions.manifest_edits.set_driver_params(session_id, driver_params)
            except ValueError as exc:
                h.app.sessions.removal.delete(session_id)
                h.error(400, f"driver_params: {exc}")
                return
    except NameCollision as exc:
        h.json(
            {"error": "name already taken", "existing_session_id": exc.existing_session_id},
            409,
        )
        return
    except ValueError as exc:
        h.error(400, str(exc))
        return
    except Exception as exc:  # noqa: BLE001 — anything else is a 500 naming its type
        h.fault(exc)
        return
    remember_workspace(manifest.workspace)
    TRACE.emit(
        Signal.SESSION_CREATED,
        {
            "session_id": manifest.session_id,
            "driver": str(manifest.driver),
            "workspace_shape": str(manifest.workspace_shape),
            "continued_from": SessionCreatedContinuedFrom.CLAUDE_CODE
            if manifest.continued_session
            else SessionCreatedContinuedFrom.NONE,
        },
    )
    current = h.app.sessions.catalog.get(session_id) or manifest
    h.json(
        {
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
            "driver_params": dict(current.driver_params)
            if current.driver_params is not None
            else None,
        }
    )
