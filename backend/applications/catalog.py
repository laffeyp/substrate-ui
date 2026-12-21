# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An application and its manifest: its fields and slots, the scan of `manifests/`, its wire form.

A manifest that cannot be read is passed over, unless the caller asks for the error."""

from __future__ import annotations

import tomllib
from collections.abc import Iterator
from enum import StrEnum
from importlib.resources import as_file, files
from pathlib import Path
from typing import Any

from msgspec import Struct

from backend.applications.exceptions import ManifestError

_REQUIRED_TOP_LEVEL_KEYS = frozenset({"name", "description", "runs"})


class SlotKind(StrEnum):
    PROSE = "prose"
    LINE = "line"
    BOOL = "bool"
    INT = "int"
    CHOICE = "choice"


class ApplicationRuns(StrEnum):
    ONE_SHOT = "one-shot"
    SESSION = "session"
    SESSION_COMPOSITE = "session_composite"


class OnError(StrEnum):
    SKIP = "skip"
    RAISE = "raise"


class SlotSpec(Struct, frozen=True):
    kind: SlotKind
    required: bool = False
    default: Any = None
    choices: tuple[str, ...] = ()


class ApplicationSpec(Struct, frozen=True):
    name: str
    description: str
    runs: ApplicationRuns
    inputs_schema: dict[str, Any]
    output_kind: str
    default_bundle: str | None
    slots: dict[str, SlotSpec]


def _read_manifest(path: Path) -> dict[str, Any]:
    try:
        raw = tomllib.loads(path.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as error:
        raise ManifestError(path, f"TOML parse failed: {error}") from error
    except OSError as error:
        raise ManifestError(path, f"could not read: {error}") from error
    missing = _REQUIRED_TOP_LEVEL_KEYS - set(raw)
    if missing:
        raise ManifestError(path, f"missing top-level keys: {sorted(missing)}")
    return raw


def _name(raw: dict[str, Any], path: Path) -> str:
    name = raw["name"]
    if not isinstance(name, str) or not name:
        raise ManifestError(path, "`name` must be a non-empty string")
    return name


def _runs(raw: dict[str, Any], path: Path) -> ApplicationRuns:
    try:
        return ApplicationRuns(raw["runs"])
    except ValueError as error:
        allowed = [runs.value for runs in ApplicationRuns]
        raise ManifestError(
            path, f"`runs` must be one of {allowed}; got {raw['runs']!r}"
        ) from error


def _table(raw: dict[str, Any], key: str, path: Path) -> dict[str, Any]:
    table = raw.get(key, {})
    if not isinstance(table, dict):
        raise ManifestError(path, f"`[{key}]` must be a table")
    return table


def _default_bundle(raw: dict[str, Any], path: Path) -> str | None:
    bundle = raw.get("default_bundle")
    if bundle is not None and not isinstance(bundle, str):
        raise ManifestError(path, "`default_bundle` must be a string or absent")
    return bundle


def _slot_kind(raw: dict[str, Any], slot_name: str, path: Path) -> SlotKind:
    kind = str(raw.get("kind", "prose"))
    try:
        return SlotKind(kind)
    except ValueError as error:
        allowed = [slot_kind.value for slot_kind in SlotKind]
        raise ManifestError(
            path, f"[slots].{slot_name}.kind must be one of {allowed}; got {kind!r}"
        ) from error


def _slot(raw: object, slot_name: str, path: Path) -> SlotSpec:
    if not isinstance(raw, dict):
        raise ManifestError(path, f"[slots].{slot_name} must be a table")
    kind = _slot_kind(raw, slot_name, path)
    choices = raw.get("choices") or ()
    if kind is SlotKind.CHOICE and not choices:
        raise ManifestError(path, f"[slots].{slot_name}: kind='choice' requires `choices`")
    return SlotSpec(
        kind=kind,
        required=bool(raw.get("required", False)),
        default=raw.get("default"),
        choices=tuple(map(str, choices)) if isinstance(choices, (list, tuple)) else (),
    )


def _parse_manifest(path: Path) -> ApplicationSpec:
    raw = _read_manifest(path)
    return ApplicationSpec(
        name=_name(raw, path),
        description=str(raw["description"]),
        runs=_runs(raw, path),
        inputs_schema=_table(raw, "inputs", path),
        output_kind=str(_table(raw, "output", path).get("kind", "text")),
        default_bundle=_default_bundle(raw, path),
        slots={
            slot_name: _slot(slot, slot_name, path)
            for slot_name, slot in _table(raw, "slots", path).items()
        },
    )


def _scan(root: Path, on_error: OnError) -> Iterator[ApplicationSpec]:
    if not root.is_dir():
        return
    for manifest_path in sorted(root.glob("*.manifest.toml")):
        try:
            spec = _parse_manifest(manifest_path)
        except ManifestError:
            if on_error is OnError.RAISE:
                raise
            continue
        yield spec


def load_manifests(
    root: Path | None = None, *, on_error: OnError = OnError.SKIP
) -> dict[str, ApplicationSpec]:
    if root is not None:
        return {spec.name: spec for spec in _scan(root, on_error)}
    with as_file(files("backend.applications").joinpath("manifests")) as shipped:
        return {spec.name: spec for spec in _scan(shipped, on_error)}


class ApplicationCatalog:
    def __init__(self) -> None:
        self._specs: dict[str, ApplicationSpec] = {}

    def load(
        self, root: Path | None = None, *, on_error: OnError = OnError.SKIP
    ) -> dict[str, ApplicationSpec]:
        self._specs = load_manifests(root, on_error=on_error)
        return self._specs

    def specs(self) -> dict[str, ApplicationSpec]:
        return self._specs


def spec_to_wire(spec: ApplicationSpec) -> dict[str, Any]:
    return {
        "name": spec.name,
        "description": spec.description,
        "runs": spec.runs,
        "inputs_schema": spec.inputs_schema,
        "output_kind": spec.output_kind,
    }


__all__ = [
    "ApplicationCatalog",
    "ApplicationRuns",
    "ApplicationSpec",
    "OnError",
    "SlotKind",
    "SlotSpec",
    "load_manifests",
    "spec_to_wire",
]
