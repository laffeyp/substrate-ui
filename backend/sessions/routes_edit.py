# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Editing a session: a change to its name, controls, driver or tools, and its deletion."""

from __future__ import annotations

from typing import Any

from signals_gen import Signal
from topologies.session.session_vocabulary.controls import Control
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import (
    GuidanceLevel,
    guidance_bundle,
    guidance_level,
)
from topologies.session.prompt_assembly.guidance_bundles.exceptions import BundleNotFoundError
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from backend.exchange import Exchange
from backend.trace import TRACE
from topologies.session.model_drivers.cli_versions import cache_layout_refusal


_EDITABLE_ATTRIBUTES = (
    "bundle",
    "driver",
    "driver_params",
    "handoff",
    "language",
    "length",
    "name",
    "per_turn",
    "tone",
    "tools",
)


def _changed_fields(before: SessionManifest, after: SessionManifest) -> list[str]:
    return [name for name in _EDITABLE_ATTRIBUTES if getattr(before, name) != getattr(after, name)]


def _report_edit(session_id: str, before: SessionManifest, after: SessionManifest) -> None:
    changed = _changed_fields(before, after)
    if changed:
        TRACE.emit(Signal.SESSION_EDITED, {"session_id": session_id, "fields": changed})


def session_delete(h: Exchange, session_id: str) -> None:
    if h.app.sessions is None:
        h.error(503, "session registry not initialized (boot ordering)")
        return
    try:
        removed = h.app.sessions.ending.delete_with_descendants(session_id)
    except KeyError:
        h.error(404, f"unknown session_id {session_id!r}")
        return
    for removed_id in removed:
        TRACE.emit(
            Signal.SESSION_DELETED,
            {"session_id": removed_id, "descendant": removed_id != session_id},
        )
    h.send_response(204)
    h.send_header("Content-Length", "0")
    h.end_headers()


def session_patch_and_report(h: Exchange, session_id: str) -> None:
    sessions = h.app.sessions
    before = None if sessions is None else sessions.catalog.get(session_id)
    try:
        session_patch(h, session_id)
    finally:
        after = None if sessions is None else sessions.catalog.get(session_id)
        if before is not None and after is not None:
            _report_edit(session_id, before, after)


def session_patch(exchange: Exchange, session_id: str) -> None:
    if exchange.app.sessions is None:
        exchange.error(503, "session registry not initialized (boot ordering)")
        return
    manifest = exchange.app.sessions.catalog.get(session_id)
    if manifest is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        body = exchange.read_json_body()
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    _PATCHABLE = {
        "driver",
        "name",
        "tools",
        "per_turn",
        "bundle",
        "guidance",
        "language",
        "driver_params",
        *Control,
    }
    _NOT_YET = {"workspace", "workspace_shape", "seed"}
    keys = set(body.keys())
    deferred = keys & _NOT_YET
    if deferred:
        exchange.error(
            400,
            f"fields {sorted(deferred)} are not PATCH-able yet; "
            "SessionManifest schema growth needed (piece-B follow-up)",
        )
        return
    unknown = keys - _PATCHABLE - _NOT_YET
    if unknown:
        exchange.error(400, f"unknown PATCH fields: {sorted(unknown)}")
        return
    if not (keys & _PATCHABLE):
        exchange.error(400, "PATCH body has no mutable fields")
        return
    updated = manifest
    if "driver" in body:
        driver = body["driver"]
        if not isinstance(driver, str) or not driver:
            exchange.error(400, "driver must be a non-empty string")
            return
        updated = exchange.app.sessions.manifest_edits.set_driver(session_id, driver)
    if "name" in body:
        new_name = body["name"]
        if not isinstance(new_name, str) or not new_name:
            exchange.error(400, "name must be a non-empty string")
            return
        try:
            updated = exchange.app.sessions.catalog.set_name(session_id, new_name)
        except Exception as exc:
            if isinstance(exc, NameCollisionError):
                exchange.json(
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
            exchange.error(400, "tools must be a list of non-empty strings")
            return
        tools_value: tuple[str, ...] | None = tuple(tools_raw) if tools_raw else None
        updated = exchange.app.sessions.manifest_edits.set_tools(session_id, tools_value)
    if "per_turn" in body:
        per_turn_raw = body["per_turn"]
        if per_turn_raw is None:
            per_turn_value = ""
        elif isinstance(per_turn_raw, str):
            per_turn_value = per_turn_raw
        else:
            exchange.error(
                400, f"per_turn must be a string or null; got {type(per_turn_raw).__name__}"
            )
            return
        updated = exchange.app.sessions.manifest_edits.set_per_turn(session_id, per_turn_value)
    if "bundle" in body:
        bundle_raw = body["bundle"]
        if bundle_raw is not None and not isinstance(bundle_raw, str):
            exchange.error(400, f"bundle must be a string or null; got {type(bundle_raw).__name__}")
            return
        bundle_value = str(bundle_raw) if bundle_raw else None
        try:
            updated = exchange.app.sessions.manifest_edits.set_bundle(session_id, bundle_value)
        except BundleNotFoundError as exc:
            exchange.error(400, f"unknown bundle {bundle_value!r}: {exc}")
            return
        except ValueError as exc:
            exchange.error(400, str(exc))
            return
    if "guidance" in body:
        level_raw = body["guidance"]
        if not isinstance(level_raw, str) or not level_raw:
            exchange.error(400, f"guidance must be a level name; got {level_raw!r}")
            return
        try:
            level = (
                guidance_level(exchange.app.ollama_probe.model_class(updated.driver))
                if level_raw == "auto"
                else level_raw
            )
            updated = exchange.app.sessions.manifest_edits.set_bundle(
                session_id, guidance_bundle(level)
            )
        except ValueError:
            levels = ", ".join(["auto", *(str(lv) for lv in GuidanceLevel)])
            exchange.error(400, f"unknown guidance level {level_raw!r}; one of {levels}")
            return
    if "language" in body:
        lang = body["language"]
        if not isinstance(lang, bool):
            exchange.error(400, "language must be a boolean")
            return
        updated = exchange.app.sessions.manifest_edits.set_language(session_id, language=lang)
    if any(control in body for control in Control):
        values: dict[str, str | None] = {
            Control.LENGTH: updated.length,
            Control.TONE: updated.tone,
            Control.HANDOFF: updated.handoff,
        }
        for control in Control:
            if control in body:
                raw = body[control]
                if raw is not None and not isinstance(raw, str):
                    exchange.error(
                        400, f"{control} must be a string or null; got {type(raw).__name__}"
                    )
                    return
                values[control] = raw or None
        try:
            updated = exchange.app.sessions.manifest_edits.set_controls(
                session_id,
                length=values[Control.LENGTH],
                tone=values[Control.TONE],
                handoff=values[Control.HANDOFF],
            )
        except ValueError as exc:
            exchange.error(400, str(exc))
            return
    if "driver_params" in body:
        params_raw = body["driver_params"]
        if params_raw is not None and not isinstance(params_raw, dict):
            exchange.error(
                400,
                f"driver_params must be an object or null; got {type(params_raw).__name__}",
            )
            return
        params_value: dict[str, Any] | None = dict(params_raw) if params_raw else None
        refusal = cache_layout_refusal(updated.driver, params_value)
        if refusal:
            exchange.error(400, refusal)
            return
        try:
            updated = exchange.app.sessions.manifest_edits.set_driver_params(
                session_id, params_value
            )
        except ValueError as exc:
            exchange.error(400, f"driver_params: {exc}")
            return
    exchange.json(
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
