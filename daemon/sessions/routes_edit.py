# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Editing a session: a change to its name, controls, driver or tools, and its deletion."""

from __future__ import annotations

from typing import Any

from substrate_boundary import (
    Control,
    GuidanceLevel,
    NameCollision,
    api,
    guidance_bundle,
    guidance_level,
)
from daemon.drivers import resolver
from daemon.drivers.cli_versions import cache_layout_refusal
from daemon.exchange import Exchange


def _session_delete(h: Exchange, session_id: str) -> None:
    """DELETE /api/session/<id>: remove the manifest, the by-name entry and the session lock.

    The record directory stays: it is the durable evidence of what the session did. Answers
    204, or 404 for an unknown id; a later POST /turn on the id is 404.
    """
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    # Delete the child sub-agents first, deepest first; their record directories stay. A
    # KeyError means the child was dropped between listing and delete, and is ignored.
    children = h.app.registry.descendants(session_id)
    for child_manifest in children:
        try:
            h.app.registry.delete(child_manifest.session_id)
        except KeyError:
            pass
    try:
        h.app.registry.delete(session_id)
    except KeyError:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    # A 204 carries no body; an explicit Content-Length of 0 keeps a keep-alive HTTP/1.1 client
    # from reading until close.
    h.send_response(204)
    h.send_header("Content-Length", "0")
    h.end_headers()


def _session_patch(h: Exchange, session_id: str) -> None:
    """PATCH /api/session/<id>. The body may carry any of `driver`, `name`, `tools`,
    `per_turn`, `bundle` and `driver_params`; an absent key leaves that field alone. Returns
    the updated manifest shape.

    `workspace`, `workspace_shape` and `seed` are fixed at create: a body carrying one gets
    400 naming it. Any other key gets 400 as unknown.
    """
    if h.app.registry is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = h.app.registry.get(session_id)
    if manifest is None:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    _PATCHABLE = {
        "driver",
        "name",
        "tools",
        "per_turn",
        "bundle",
        "guidance",  # a level, set as its bundle
        "language",
        "driver_params",
        *Control,
    }
    _NOT_YET = {"workspace", "workspace_shape", "seed"}
    keys = set(body.keys())
    deferred = keys & _NOT_YET
    if deferred:
        h.error(
            400,
            f"fields {sorted(deferred)} are not PATCH-able yet; "
            "SessionManifest schema growth needed (piece-B follow-up)",
        )
        return
    unknown = keys - _PATCHABLE - _NOT_YET
    if unknown:
        h.error(400, f"unknown PATCH fields: {sorted(unknown)}")
        return
    if not (keys & _PATCHABLE):
        h.error(400, "PATCH body has no mutable fields")
        return
    updated = manifest
    if "driver" in body:
        driver = body["driver"]
        if not isinstance(driver, str) or not driver:
            h.error(400, "driver must be a non-empty string")
            return
        updated = h.app.registry.set_driver(session_id, driver)
    if "name" in body:
        new_name = body["name"]
        if not isinstance(new_name, str) or not new_name:
            h.error(400, "name must be a non-empty string")
            return
        try:
            updated = h.app.registry.set_name(session_id, new_name)
        except Exception as exc:
            if isinstance(exc, NameCollision):
                h.json(
                    {
                        "error": "name already taken",
                        "existing_session_id": getattr(exc, "existing_session_id", None),
                    },
                    409,
                )
                return
            raise
    if "tools" in body:
        tools_raw = body["tools"]
        if not isinstance(tools_raw, list) or not all(isinstance(t, str) and t for t in tools_raw):
            h.error(400, "tools must be a list of non-empty strings")
            return
        # An empty list means no restriction (None).
        tools_value: tuple[str, ...] | None = tuple(tools_raw) if tools_raw else None
        updated = h.app.registry.set_tools(session_id, tools_value)
    if "per_turn" in body:
        per_turn_raw = body["per_turn"]
        if per_turn_raw is None:
            per_turn_value = ""
        elif isinstance(per_turn_raw, str):
            per_turn_value = per_turn_raw
        else:
            h.error(400, f"per_turn must be a string or null; got {type(per_turn_raw).__name__}")
            return
        updated = h.app.registry.set_per_turn(session_id, per_turn_value)
    if "bundle" in body:
        # null clears; a string is validated by `SessionRegistry.set_bundle`, which loads the
        # bundle so a typo fails before it reaches the manifest. Takes effect in the next
        # turn's UserMessage.assembled_prompt.
        bundle_raw = body["bundle"]
        if bundle_raw is not None and not isinstance(bundle_raw, str):
            h.error(400, f"bundle must be a string or null; got {type(bundle_raw).__name__}")
            return
        bundle_value = str(bundle_raw) if bundle_raw else None
        try:
            updated = h.app.registry.set_bundle(session_id, bundle_value)
        except api.BundleNotFoundError as exc:
            h.error(400, f"unknown bundle {bundle_value!r}: {exc}")
            return
        except ValueError as exc:  # a name that is not one path component (substrate.naming)
            h.error(400, str(exc))
            return
    if "guidance" in body:
        # A guidance level is its bundle. `auto` is the model's default level, resolved as at
        # open; the bundle path records SessionChanged and writes the level's text again at
        # the next turn.
        level_raw = body["guidance"]
        if not isinstance(level_raw, str) or not level_raw:
            h.error(400, f"guidance must be a level name; got {level_raw!r}")
            return
        try:
            level = (
                guidance_level(resolver.model_class(updated.driver))
                if level_raw == "auto"
                else level_raw
            )
            updated = h.app.registry.set_bundle(session_id, guidance_bundle(level))
        except ValueError:
            levels = ", ".join(["auto", *(str(lv) for lv in GuidanceLevel)])
            h.error(400, f"unknown guidance level {level_raw!r}; one of {levels}")
            return
    if "language" in body:
        # Switches the language module on or off. False stops the per-turn LanguageProfile
        # write and the /language view; the next turn's topology build reads manifest.language.
        # Frames already on the record stay.
        lang = body["language"]
        if not isinstance(lang, bool):
            h.error(400, "language must be a boolean")
            return
        updated = h.app.registry.set_language(session_id, lang)
    if any(control in body for control in Control):
        # Either control; null returns it to the default. The next turn records SessionChanged
        # and writes the `control` text again.
        values: dict[str, str | None] = {
            Control.LENGTH: updated.length,
            Control.TONE: updated.tone,
            Control.HANDOFF: updated.handoff,
        }
        for control in Control:
            if control in body:
                raw = body[control]
                if raw is not None and not isinstance(raw, str):
                    h.error(400, f"{control} must be a string or null; got {type(raw).__name__}")
                    return
                values[control] = raw or None
        try:
            updated = h.app.registry.set_controls(
                session_id,
                length=values[Control.LENGTH],
                tone=values[Control.TONE],
                handoff=values[Control.HANDOFF],
            )
        except ValueError as exc:
            h.error(400, str(exc))
            return
    if "driver_params" in body:
        # Per-session driver params (think, max_tokens, timeout, num_ctx); null clears every
        # override. `SessionRegistry.set_driver_params` validates them: an unknown key or a
        # wrong type raises ValueError, answered 400.
        params_raw = body["driver_params"]
        if params_raw is not None and not isinstance(params_raw, dict):
            h.error(
                400,
                f"driver_params must be an object or null; got {type(params_raw).__name__}",
            )
            return
        params_value: dict[str, Any] | None = dict(params_raw) if params_raw else None
        refusal = cache_layout_refusal(updated.driver, params_value)
        if refusal:
            h.error(400, refusal)
            return
        try:
            updated = h.app.registry.set_driver_params(session_id, params_value)
        except ValueError as exc:
            h.error(400, f"driver_params: {exc}")
            return
    h.json(
        {
            "session_id": updated.session_id,
            "name": updated.name,
            "driver": updated.driver,
            "workspace": updated.workspace,
            "workspace_shape": updated.workspace_shape,
            "bundle": updated.bundle,
            Control.LENGTH: updated.length,
            Control.TONE: updated.tone,
            Control.HANDOFF: updated.handoff,
            "driver_params": dict(updated.driver_params)
            if updated.driver_params is not None
            else None,
            "record": updated.record_root,
            "status": updated.status,
        }
    )
