# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Opening a session: the create route, which checks its body and registers the session."""

from __future__ import annotations

import json
import uuid
from pathlib import Path
from typing import Any

from signals_gen import Signal, SessionCreatedContinuedFrom
from substrate_boundary import Control, NameCollision, guidance_bundle, guidance_level
from daemon import paths
from daemon.drivers import resolver
from daemon.drivers.cli_versions import cache_layout_refusal
from daemon.exchange import Exchange
from daemon.sessions.continuation import claude_code_continuation
from daemon.sessions.workspaces import remember_workspace
from daemon.trace import TRACE
from daemon.workspace.target import resolve_workspace_arg


def _session_create(h: Exchange) -> None:
    """POST /api/session. Body:
        {"driver": "deterministic", "name": "reviewer"?, "workspace": "/path"?,
         "workspace_shape": "flat"?, "seed": "…"?, "bundle": null?}
    Registers the session via SessionRegistry.create and returns the manifest's session_id,
    name, record, workspace, workspace_shape, bundle, length, tone, handoff, role and
    driver_params. 409 on a colliding name.
    """
    if h.app.registry is None:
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
    # `isolate` and workspace_shape "worktree" are mutually exclusive: an error beats a silent
    # precedence that hides the operator's intent.
    isolate = bool(body.get("isolate"))
    if isolate and workspace_shape == "worktree":
        h.error(
            400,
            "isolate=true and workspace_shape='worktree' are mutually exclusive; pick one",
        )
        return
    # Every session gets its own workspace under ~/.substrate/sessions/<id>/workspace/, never a
    # shared singleton. The id is needed to place it, so one is minted here and reused as the
    # session's id (_forced_session_id). The daemon creates the directory, so a first-run bare
    # `substrate` works without an existing cwd for the bash tool.
    _minted_sid = f"s_{uuid.uuid4().hex[:24]}"
    _forced_session_id: str | None = None
    if isolate:
        workspace_shape = "isolate"
        workspace = str(paths.sessions_base() / _minted_sid / "workspace")
        _forced_session_id = _minted_sid
    elif _workspace_arg:
        # A path the caller named: a git repository gets a worktree (the registry's create()
        # promotes the shape), a plain directory is written into flat.
        try:
            workspace = resolve_workspace_arg(str(_workspace_arg))
        except ValueError as exc:
            h.error(400, str(exc))
            return
    else:
        # No workspace named: a flat sandbox at ~/.substrate/sessions/<id>/workspace/.
        workspace = str(paths.sessions_base() / _minted_sid / "workspace")
        _forced_session_id = _minted_sid
    try:
        Path(workspace).mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        h.error(400, f"workspace {workspace!r} is not creatable: {exc}")
        return
    # The field is `seed_text`; `seed` is accepted too, and `seed_text` wins.
    seed = str(body.get("seed_text") or body.get("seed") or "")
    # With no `bundle` in the body, the session gets its model's default guidance level (high
    # for a CLI or a large model, else medium or low), resolved once here and stored on the
    # manifest. A bundle the caller names, a level's bundle included, is used as given; an
    # explicit `null` opts out.
    if "bundle" in body:
        bundle = body.get("bundle")
    else:
        bundle = guidance_bundle(guidance_level(resolver.model_class(driver)))
    # `role` is resolved at create time, so an unknown role is a 400 now, not at the first
    # `/turn`. The resolver's RegistrationError message, which carries the four-layer search
    # trail, is forwarded verbatim.
    role = str(body.get("role") or "default")
    try:
        from substrate_boundary import resolve_role_prompt

        resolve_role_prompt(role, repo_root=Path(workspace))
    except Exception as exc:  # noqa: BLE001 — RegistrationError forwarded as 400
        h.error(400, f"role {role!r}: {exc}")
        return
    # `tools`: a list of non-empty strings, as in PATCH. A missing field or an empty list means
    # unrestricted (None); any other type is a 400.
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
    # `driver_params`: an object, as in PATCH; missing is None (the responder's defaults), any
    # other shape is a 400. The registry's create() does not validate, so the daemon boundary
    # does it below.
    driver_params_raw = body.get("driver_params")
    driver_params: dict[str, Any] | None = None
    if driver_params_raw is not None:
        if not isinstance(driver_params_raw, dict):
            h.error(
                400,
                f"driver_params must be an object or absent; got {type(driver_params_raw).__name__}",
            )
            return
        # create() stores the dict unvalidated; set_driver_params validates it after create.
        driver_params = dict(driver_params_raw)
        refusal = cache_layout_refusal(str(driver), driver_params)
        if refusal:
            h.error(400, refusal)
            return
    # The Control positions (Length, Tone, Handoff); absent or null is the default. The
    # registry refuses an unknown position.
    controls: dict[str, str | None] = {}
    for control in Control:
        raw = body.get(control)
        if raw is not None and not isinstance(raw, str):
            h.error(400, f"{control} must be a string or null; got {type(raw).__name__}")
            return
        controls[control] = raw or None
    # `continue_from`: a Claude Code session this one continues. Read here, as a turn's
    # attachments are; the kernel records what it is given.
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
    # `make_repository: false` keeps a workspace outside any repository a plain folder; absent
    # or true makes it a repository.
    make_repository = body.get("make_repository", True)
    if not isinstance(make_repository, bool):
        h.error(400, f"make_repository must be a bool; got {type(make_repository).__name__}")
        return
    session_id = _forced_session_id or f"s_{uuid.uuid4().hex[:24]}"
    continued_path: str | None = None
    if continued is not None:
        target = paths.sessions_base() / session_id / "continued_session.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(continued, ensure_ascii=False), encoding="utf-8")
        continued_path = str(target)
    try:
        manifest = h.app.registry.create(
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
        # Validate driver_params at the same boundary as PATCH; bad values roll the create
        # back, so no corrupt session lands.
        if driver_params is not None:
            try:
                h.app.registry.set_driver_params(session_id, driver_params)
            except ValueError as exc:
                h.app.registry.delete(session_id)
                h.error(400, f"driver_params: {exc}")
                return
    except NameCollision as exc:  # carries existing_session_id
        h.json(
            {"error": "name already taken", "existing_session_id": exc.existing_session_id},
            409,
        )
        return
    except ValueError as exc:  # an unknown Length or Tone position
        h.error(400, str(exc))
        return
    except Exception as exc:  # noqa: BLE001 — anything else is a 500 naming its type
        h.fault(exc)
        return
    # Remember the workspace so the Records surface can offer it as a bindable row;
    # `remember_workspace` skips session-sandbox and temp paths.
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
    # Re-read the manifest: set_driver_params rolls it forward with the validated dict. The
    # response carries driver_params so the UI can echo it in the header without a GET.
    current = h.app.registry.get(session_id) or manifest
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
