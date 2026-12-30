# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Editing a session: a change to its name, controls, driver or tools, checked whole before any
of it is written, and its deletion."""

from __future__ import annotations

import functools
from collections.abc import Callable
from typing import Any

from signals_gen import Signal

from backend.exchange import Exchange
from backend.trace import TRACE
from topologies.session.model_drivers.cli_versions import cache_layout_refusal
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.prompt_assembly.guidance_bundles.bundles import load_bundle
from topologies.session.prompt_assembly.guidance_bundles.exceptions import BundleNotFoundError
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import (
    GuidanceLevel,
    guidance_bundle,
    guidance_level,
)
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import check_controls
from topologies.session.session_management.session_catalog.manifest_edits import (
    check_driver_settings,
)
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_vocabulary.controls import Control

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


def _report_edit(session_id: str, before: SessionManifest, after: SessionManifest) -> None:
    changed = [
        name for name in _EDITABLE_ATTRIBUTES if getattr(before, name) != getattr(after, name)
    ]
    if changed:
        TRACE.emit(Signal.SESSION_EDITED, {"session_id": session_id, "fields": changed})


def session_delete(exchange: Exchange, session_id: str) -> None:
    try:
        removed = exchange.app.sessions.ending.delete_with_descendants(session_id)
    except KeyError:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    for removed_id in removed:
        TRACE.emit(
            Signal.SESSION_DELETED,
            {"session_id": removed_id, "descendant": removed_id != session_id},
        )
    exchange.send_response(204)
    exchange.send_header("Content-Length", "0")
    exchange.end_headers()


def session_patch_and_report(exchange: Exchange, session_id: str) -> None:
    catalog = exchange.app.sessions.catalog
    before = catalog.get(session_id)
    try:
        session_patch(exchange, session_id)
    finally:
        after = catalog.get(session_id)
        if before is not None and after is not None:
            _report_edit(session_id, before, after)


def _text_refusal(field: str, value: object) -> str | None:
    if value is None or isinstance(value, str):
        return None
    return f"{field} must be a string or null; got {type(value).__name__}"


type _Write = Callable[[], SessionManifest]


class _Change:
    def __init__(
        self,
        sessions: Sessions,
        probe: OllamaProbe,
        manifest: SessionManifest,
        body: dict[str, Any],
    ) -> None:
        self._catalog = sessions.catalog
        self._edits = sessions.manifest_edits
        self._probe = probe
        self._body = body
        self._session_id = manifest.session_id
        self.manifest = manifest

    @property
    def _driver(self) -> str:
        return str(self._body.get("driver", self.manifest.driver))

    def change_name(self) -> str | _Write:
        name = self._body["name"]
        if not isinstance(name, str) or not name:
            return "name must be a non-empty string"
        return functools.partial(self._catalog.set_name, self._session_id, name)

    def change_driver(self) -> str | _Write:
        driver = self._body["driver"]
        if not isinstance(driver, str) or not driver:
            return "driver must be a non-empty string"
        return functools.partial(self._edits.set_driver, self._session_id, driver)

    def change_tools(self) -> str | _Write:
        tools = self._body["tools"]
        if not isinstance(tools, list) or not all(isinstance(tool, str) and tool for tool in tools):
            return "tools must be a list of non-empty strings"
        return functools.partial(self._edits.set_tools, self._session_id, tuple(tools) or None)

    def change_per_turn(self) -> str | _Write:
        text = self._body["per_turn"]
        refusal = _text_refusal("per_turn", text)
        if refusal is not None:
            return refusal
        return functools.partial(self._edits.set_per_turn, self._session_id, text or "")

    def change_bundle(self) -> str | _Write:
        bundle = self._body["bundle"] or None
        refusal = _text_refusal("bundle", self._body["bundle"])
        if refusal is not None:
            return refusal
        try:
            if bundle is not None:
                load_bundle(bundle)
        except BundleNotFoundError as exc:
            return f"unknown bundle {bundle!r}: {exc}"
        except ValueError as exc:
            return str(exc)
        return functools.partial(self._edits.set_bundle, self._session_id, bundle)

    def change_guidance(self) -> str | _Write:
        asked = self._body["guidance"]
        if not isinstance(asked, str) or not asked:
            return f"guidance must be a level name; got {asked!r}"
        try:
            level = self._level_of_the_model() if asked == "auto" else asked
            bundle = guidance_bundle(level)
        except ValueError:
            levels = ", ".join(["auto", *GuidanceLevel])
            return f"unknown guidance level {asked!r}; one of {levels}"
        return functools.partial(self._edits.set_bundle, self._session_id, bundle)

    def _level_of_the_model(self) -> GuidanceLevel:
        return guidance_level(self._probe.model_class(self._driver))

    def change_language(self) -> str | _Write:
        language = self._body["language"]
        if not isinstance(language, bool):
            return "language must be a boolean"
        return functools.partial(self._edits.set_language, self._session_id, language=language)

    def change_controls(self) -> str | _Write:
        positions = {
            Control.LENGTH: self.manifest.length,
            Control.TONE: self.manifest.tone,
            Control.HANDOFF: self.manifest.handoff,
        }
        for control in Control:
            if control not in self._body:
                continue
            refusal = _text_refusal(control, self._body[control])
            if refusal is not None:
                return refusal
            positions[control] = self._body[control] or None
        length, tone = positions[Control.LENGTH], positions[Control.TONE]
        handoff = positions[Control.HANDOFF]
        try:
            check_controls(length, tone, handoff)
        except ValueError as exc:
            return str(exc)
        return functools.partial(
            self._edits.set_controls,
            self._session_id,
            length=length,
            tone=tone,
            handoff=handoff,
        )

    def change_driver_settings(self) -> str | _Write:
        settings = self._body["driver_params"]
        if settings is not None and not isinstance(settings, dict):
            return f"driver_params must be an object or null; got {type(settings).__name__}"
        refusal = cache_layout_refusal(self._driver, settings)
        if refusal is not None:
            return refusal
        try:
            if settings:
                check_driver_settings(settings)
        except ValueError as exc:
            return f"driver_params: {exc}"
        return functools.partial(self._edits.set_driver_params, self._session_id, settings or None)


_CHANGES: tuple[tuple[tuple[str, ...], Callable[[_Change], str | _Write]], ...] = (
    (("name",), _Change.change_name),
    (("driver",), _Change.change_driver),
    (("tools",), _Change.change_tools),
    (("per_turn",), _Change.change_per_turn),
    (("bundle",), _Change.change_bundle),
    (("guidance",), _Change.change_guidance),
    (("language",), _Change.change_language),
    (tuple(Control), _Change.change_controls),
    (("driver_params",), _Change.change_driver_settings),
)
_CHANGEABLE = frozenset(field for fields, _change in _CHANGES for field in fields)
_NOT_YET_CHANGEABLE = frozenset({"workspace", "workspace_shape", "seed"})


def _check_fields(body: dict[str, Any]) -> None:
    deferred = body.keys() & _NOT_YET_CHANGEABLE
    if deferred:
        raise ValueError(
            f"fields {sorted(deferred)} are not PATCH-able yet; "
            "SessionManifest schema growth needed (piece-B follow-up)"
        )
    unknown = body.keys() - _CHANGEABLE
    if unknown:
        raise ValueError(f"unknown PATCH fields: {sorted(unknown)}")
    if not body:
        raise ValueError("PATCH body has no mutable fields")


def _make(change: _Change, body: dict[str, Any]) -> str | None:
    writes: list[_Write] = []
    for fields, check in _CHANGES:
        if body.keys().isdisjoint(fields):
            continue
        answer = check(change)
        if isinstance(answer, str):
            return answer
        writes.append(answer)
    for write in writes:
        change.manifest = write()
    return None


def _answer(manifest: SessionManifest) -> dict[str, object]:
    return {
        "session_id": manifest.session_id,
        "name": manifest.name,
        "driver": manifest.driver,
        "workspace": manifest.workspace,
        "workspace_shape": manifest.workspace_shape,
        "bundle": manifest.bundle,
        Control.LENGTH: manifest.length,
        Control.TONE: manifest.tone,
        Control.HANDOFF: manifest.handoff,
        "driver_params": manifest.driver_params,
        "record": manifest.record_root,
        "status": manifest.status,
    }


def session_patch(exchange: Exchange, session_id: str) -> None:
    sessions = exchange.app.sessions
    manifest = sessions.catalog.get(session_id)
    if manifest is None:
        exchange.error(404, f"unknown session_id {session_id!r}")
        return
    try:
        body = exchange.read_json_body()
        _check_fields(body)
    except ValueError as exc:
        exchange.error(400, str(exc))
        return
    change = _Change(sessions, exchange.app.ollama_probe, manifest, body)
    try:
        refusal = _make(change, body)
    except NameCollisionError as exc:
        taken = {"error": "name already taken", "existing_session_id": exc.existing_session_id}
        exchange.json(taken, 409)
        return
    if refusal is not None:
        exchange.error(400, refusal)
        return
    exchange.json(_answer(change.manifest))
