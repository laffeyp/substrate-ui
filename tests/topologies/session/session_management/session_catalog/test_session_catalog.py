# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""SessionCatalog alone holds the manifests and writes them, with the name index it is given."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.session_catalog.exceptions import NameCollisionError
from topologies.session.session_management.session_catalog.name_index import NameIndex


def build(base: Path) -> tuple[SessionCatalog, NameIndex]:
    base.mkdir(parents=True, exist_ok=True)
    names = NameIndex(base)
    return SessionCatalog(base, names, lambda manifest: None), names


def create(catalog: SessionCatalog, session_id: str, name: str | None, tmp_path: Path) -> None:
    catalog.create(
        session_id=session_id,
        name=name,
        driver="deterministic",
        workspace=str(tmp_path / "ws" / session_id),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )


def test_create_writes_the_manifest_and_the_name(tmp_path: Path) -> None:
    catalog, names = build(tmp_path / "sessions")
    create(catalog, "s_one", "alpha", tmp_path)
    assert catalog.get("s_one") is not None
    assert catalog.has_session_dir("s_one")
    assert names.by_name("alpha") == "s_one"
    on_disk = json.loads((tmp_path / "sessions" / "s_one" / "manifest.json").read_text())
    assert on_disk["name"] == "alpha"
    assert [m.session_id for m in catalog.list_all()] == ["s_one"]


def test_a_taken_name_leaves_no_manifest(tmp_path: Path) -> None:
    catalog, _ = build(tmp_path / "sessions")
    create(catalog, "s_one", "alpha", tmp_path)
    with pytest.raises(NameCollisionError):
        create(catalog, "s_two", "alpha", tmp_path)
    assert catalog.get("s_two") is None
    assert not (tmp_path / "sessions" / "s_two" / "manifest.json").exists()


def test_update_rewrites_the_manifest_and_unknown_sessions_raise(tmp_path: Path) -> None:
    catalog, _ = build(tmp_path / "sessions")
    create(catalog, "s_one", None, tmp_path)
    updated = catalog.update("s_one", status=SessionStatus.PARKED)
    assert updated.status == SessionStatus.PARKED
    assert catalog.get("s_one") == updated
    with pytest.raises(KeyError):
        catalog.update("s_missing", status=SessionStatus.PARKED)


def test_set_name_moves_the_name(tmp_path: Path) -> None:
    catalog, names = build(tmp_path / "sessions")
    create(catalog, "s_one", "old", tmp_path)
    renamed = catalog.set_name("s_one", "new")
    assert renamed.name == "new"
    assert names.by_name("new") == "s_one"
    assert names.by_name("old") is None
    with pytest.raises(KeyError):
        catalog.set_name("s_missing", "x")


def test_remove_drops_the_manifest_file_the_entry_and_the_name(tmp_path: Path) -> None:
    catalog, names = build(tmp_path / "sessions")
    create(catalog, "s_one", "alpha", tmp_path)
    removed = catalog.remove("s_one")
    assert removed.session_id == "s_one"
    assert catalog.get("s_one") is None
    assert names.by_name("alpha") is None
    assert not (tmp_path / "sessions" / "s_one" / "manifest.json").exists()
    with pytest.raises(KeyError):
        catalog.remove("s_one")


def test_boot_scan_restores_sessions_and_skips_an_unreadable_manifest(tmp_path: Path) -> None:
    first, _ = build(tmp_path / "sessions")
    create(first, "s_one", "alpha", tmp_path)
    broken = tmp_path / "sessions" / "s_broken"
    broken.mkdir()
    (broken / "manifest.json").write_text("{not json", encoding="utf-8")
    (tmp_path / "sessions" / "wt").mkdir()

    second, names = build(tmp_path / "sessions")
    assert second.boot_scan() == ["s_broken"]
    assert [m.session_id for m in second.list_all()] == ["s_one"]
    assert names.by_name("alpha") == "s_one"


def test_a_created_session_is_handed_over_once_and_a_refused_one_is_not(tmp_path: Path) -> None:
    base = tmp_path / "sessions"
    base.mkdir()
    handed: list[str] = []
    catalog = SessionCatalog(
        base, NameIndex(base), lambda manifest: handed.append(manifest.session_id)
    )
    create(catalog, "s_one", "alpha", tmp_path)
    with pytest.raises(NameCollisionError):
        create(catalog, "s_two", "alpha", tmp_path)
    create(catalog, "s_three", None, tmp_path)
    assert handed == ["s_one", "s_three"]
