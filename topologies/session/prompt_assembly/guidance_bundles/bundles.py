# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Guidance bundles: the prose a session is guided by, and the bundles each one extends.

A bundle is a folder with a `bundle.toml` and its prose, `methodology`, `style` and `per_turn`, each
a file `<slot>.md` or a folder of them. A user's bundles are in `~/.substrate/bundles/<name>/`; the
shipped ones are beside this module and with the applications.
"""

from __future__ import annotations

import tomllib
from collections.abc import Iterator
from contextlib import suppress
from importlib.resources import files
from pathlib import Path
from typing import Any

from msgspec import Struct

from substrate import substrate_home
from topologies.session.prompt_assembly.guidance_bundles.exceptions import (
    BundleChainTooDeepError,
    BundleCycleError,
    BundleError,
    BundleNotFoundError,
    BundleShapeError,
)
from topologies.session.prompt_assembly.resource_names import check_path_component

_MAX_EXTENDS_DEPTH = 8
_PROSE_SLOTS: tuple[str, ...] = ("methodology", "style", "per_turn")

LEGACY_BUNDLE_NAMES: dict[str, str] = {"session": "harness", "standard-small": "standard-low"}

_SHIPPED_SESSION_BUNDLES = Path(
    str(files("topologies.session.prompt_assembly.guidance_bundles").joinpath("shipped"))
)


def _shipped_application_bundle_roots() -> Iterator[Path]:
    for package in ("backend.applications",):
        root = Path(str(files(package).joinpath("manifests")))
        if root.is_dir():
            yield root


def _default_bundles_root() -> Path:
    return substrate_home() / "bundles"


def _bundles_root(override: Path | None) -> Path:
    return override if override is not None else _default_bundles_root()


def _shipped_bundle_dir(name: str) -> Path | None:
    candidate = _SHIPPED_SESSION_BUNDLES / name
    if candidate.is_dir():
        return candidate
    for root in _shipped_application_bundle_roots():
        candidate = root / f"{name}.bundle"
        if candidate.is_dir():
            return candidate
    return None


class Bundle(Struct, frozen=True):
    name: str
    description: str
    schema_version: int
    extends: tuple[str, ...]
    methodology: str
    style: str
    per_turn: str
    corpus_paths: tuple[str, ...]
    retrieval_kind: str
    tools_enabled: tuple[str, ...]


def _read_prose_slot(bundle_dir: Path, slot_name: str) -> str:
    slot_dashed = slot_name.replace("_", "-")
    candidates = [
        bundle_dir / f"{slot_name}.md",
        bundle_dir / f"{slot_dashed}.md",
    ]
    folder_candidates = [
        bundle_dir / slot_name,
        bundle_dir / slot_dashed,
    ]
    file_hit = next((path for path in candidates if path.is_file()), None)
    folder_hit = next((path for path in folder_candidates if path.is_dir()), None)
    if file_hit is not None and folder_hit is not None:
        raise BundleShapeError(
            f"bundle at {bundle_dir}: both {file_hit.name} and {folder_hit.name}/ "
            f"exist at the {slot_name!r} slot; pick one — the resolver refuses to guess."
        )
    if file_hit is not None:
        return file_hit.read_text(encoding="utf-8").rstrip("\n")
    if folder_hit is not None:
        parts = [
            path.read_text(encoding="utf-8").rstrip("\n")
            for path in sorted(folder_hit.glob("*.md"))
        ]
        return "\n\n---\n\n".join(parts)
    return ""


def _known_name(name: str, root: Path) -> str:
    return name if (root / name).is_dir() else LEGACY_BUNDLE_NAMES.get(name, name)


def _bundle_dir(name: str, root: Path, *, shipped_fallback: bool) -> Path:
    own = root / name
    if own.is_dir():
        return own
    shipped = _shipped_bundle_dir(name) if shipped_fallback else None
    if shipped is None:
        raise BundleNotFoundError(f"no bundle at {own}")
    return shipped


def _table(raw: dict[str, Any], name: str) -> dict[str, Any]:
    table = raw.get(name)
    return table if isinstance(table, dict) else {}


def _checked_list(value: object, wanted: str, bundle_dir: Path) -> list[Any] | tuple[Any, ...]:
    if not isinstance(value, (list, tuple)):
        raise BundleError(f"bundle at {bundle_dir}: {wanted}; got {type(value).__name__}")
    return value


def load_bundle(
    name: str, *, bundles_root: Path | None = None, shipped_fallback: bool | None = None
) -> Bundle:
    check_path_component("bundle", name)
    if shipped_fallback is None:
        shipped_fallback = bundles_root is None
    root = _bundles_root(bundles_root)
    name = _known_name(name, root)
    bundle_dir = _bundle_dir(name, root, shipped_fallback=shipped_fallback)
    toml_path = bundle_dir / "bundle.toml"
    if not toml_path.is_file():
        raise BundleError(f"bundle at {bundle_dir}: missing bundle.toml")
    raw = tomllib.loads(toml_path.read_text(encoding="utf-8"))
    metadata = {**raw, **{key: value for key, value in _table(raw, "bundle").items() if value}}
    schema_version = int(metadata.get("schema_version") or 1)
    extends = _checked_list(
        metadata.get("extends") or (), "`extends` must be a list of bundle names", bundle_dir
    )
    corpus = _checked_list(
        _table(raw, "corpus").get("paths") or (), "`[corpus].paths` must be a list", bundle_dir
    )
    corpus_paths = tuple(str(bundle_dir / path) for path in corpus)
    enabled = _table(raw, "tools").get("enabled")
    tools = _checked_list(
        () if enabled is None else enabled, "`[tools].enabled` must be a list", bundle_dir
    )
    retrieval = raw.get("retrieval") or {}
    return Bundle(
        name=str(metadata.get("name") or name),
        description=str(metadata.get("description") or ""),
        schema_version=schema_version,
        extends=tuple(str(parent) for parent in extends),
        methodology=_read_prose_slot(bundle_dir, "methodology"),
        style=_read_prose_slot(bundle_dir, "style") or _read_prose_slot(bundle_dir, "personality"),
        per_turn=_read_prose_slot(bundle_dir, "per_turn"),
        corpus_paths=corpus_paths,
        retrieval_kind=str(retrieval.get("kind") if isinstance(retrieval, dict) else "none"),
        tools_enabled=tuple(str(tool) for tool in tools),
    )


def _c3_linearise(
    name: str, bundles_root: Path, seen: dict[str, Bundle], path: list[str]
) -> list[Bundle]:
    if name not in seen:
        name = _known_name(name, bundles_root)
    if name in path:
        cycle = " -> ".join(path[path.index(name) :] + [name])
        raise BundleCycleError(f"bundle extends cycle: {cycle}")
    if len(path) >= _MAX_EXTENDS_DEPTH:
        raise BundleChainTooDeepError(
            f"bundle extends chain nests deeper than {_MAX_EXTENDS_DEPTH}: "
            f"{' -> '.join([*path, name])}"
        )
    bundle = seen.get(name)
    if bundle is None:
        bundle = load_bundle(name, bundles_root=bundles_root, shipped_fallback=True)
        seen[name] = bundle
    ordered: list[Bundle] = []
    for parent_name in bundle.extends:
        for ancestor in _c3_linearise(parent_name, bundles_root, seen, [*path, name]):
            if ancestor.name not in {existing.name for existing in ordered}:
                ordered.append(ancestor)
    ordered.append(bundle)
    return ordered


def _names_in(folder: Path, suffix: str = "") -> set[str]:
    if not folder.is_dir():
        return set()
    return {
        child.name.removesuffix(suffix)
        for child in folder.iterdir()
        if child.name.endswith(suffix) and (child / "bundle.toml").is_file()
    }


def list_bundles(bundles_root: Path | None = None) -> list[Bundle]:
    user = _names_in(_bundles_root(bundles_root))
    shipped = _names_in(_SHIPPED_SESSION_BUNDLES)
    for root in _shipped_application_bundle_roots():
        shipped |= _names_in(root, ".bundle")
    bundles: list[Bundle] = []
    for name in sorted(shipped | user):
        with suppress(BundleNotFoundError, BundleShapeError):
            bundles.append(load_bundle(name, bundles_root=bundles_root if name in user else None))
    return bundles


def resolve_extends(name: str, *, bundles_root: Path | None = None) -> list[Bundle]:
    root = _bundles_root(bundles_root)
    return _c3_linearise(name, root, seen={}, path=[])


def bundles_index() -> list[dict[str, object]]:
    return [
        {
            "name": bundle.name,
            "description": bundle.description,
            "tools_enabled": list(bundle.tools_enabled),
            "slot_count": sum(map(bool, (bundle.methodology, bundle.style, bundle.per_turn))),
        }
        for bundle in list_bundles()
    ]


__all__ = [
    "LEGACY_BUNDLE_NAMES",
    "Bundle",
    "bundles_index",
    "list_bundles",
    "load_bundle",
    "resolve_extends",
]
