# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A manifest file keeps the key `composite_of` for the parent's session id, so an older app that
rewrites it with the keys it knows loses nothing: a committed tree of manifests loads with its
parents and children and is written back byte for byte."""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.session_catalog.manifest import manifest_from_dict
from topologies.session.session_management.session_catalog.manifest import manifest_to_dict
from topologies.session.session_management.session_catalog.manifest_file import MANIFEST_FILENAME
from topologies.session.session_management.session_catalog.manifest_file import atomic_write_json
from topologies.session.session_management.session_catalog.name_index import NameIndex
from topologies.session.session_records.run_lineage import parent_links
from topologies.session.session_records.run_lineage.run_record import ParentLink

COMMITTED = Path(__file__).parent.parent / "fixtures" / "sessions"
IDS = ("s_tree_root", "s_tree_middle", "s_tree_leaf_a", "s_tree_leaf_b")


def loaded(tmp_path: Path) -> tuple[SessionCatalog, Path]:
    base = tmp_path / "sessions"
    shutil.copytree(COMMITTED, base)
    catalog = SessionCatalog(base, NameIndex(base), lambda manifest: None)
    assert catalog.boot_scan() == []
    return catalog, base


def test_the_committed_manifests_load_with_their_parents(tmp_path: Path) -> None:
    catalog, _base = loaded(tmp_path)
    assert [catalog.get(i).parent for i in IDS] == [  # type: ignore[union-attr]
        None,
        ParentLink("s_tree_root"),
        ParentLink("s_tree_middle"),
        ParentLink("s_tree_middle"),
    ]


def test_the_committed_manifests_give_their_children_and_place_in_the_tree(tmp_path: Path) -> None:
    catalog, _base = loaded(tmp_path)
    everyone = catalog.list_all()
    middle = "s_tree_middle"
    assert [m.session_id for m in parent_links.list_children(everyone, middle)] == [
        "s_tree_leaf_a",
        "s_tree_leaf_b",
    ]
    assert parent_links.ancestors(everyone, "s_tree_leaf_b") == [middle, "s_tree_root"]
    assert [m.session_id for m in parent_links.descendants(everyone, "s_tree_root")] == [
        "s_tree_leaf_a",
        "s_tree_leaf_b",
        "s_tree_middle",
    ]
    assert parent_links.tree_size(everyone, "s_tree_leaf_a") == 3


def test_a_loaded_manifest_is_written_back_byte_for_byte(tmp_path: Path) -> None:
    for session_id in IDS:
        committed = (COMMITTED / session_id / MANIFEST_FILENAME).read_bytes()
        manifest = manifest_from_dict(json.loads(committed))
        written = tmp_path / session_id / MANIFEST_FILENAME
        atomic_write_json(written, manifest_to_dict(manifest))
        assert written.read_bytes() == committed


def test_a_change_of_status_through_the_catalog_keeps_the_key_and_the_rest(tmp_path: Path) -> None:
    catalog, base = loaded(tmp_path)
    catalog.update("s_tree_leaf_a", status=SessionStatus.ENDED)
    committed = (COMMITTED / "s_tree_leaf_a" / MANIFEST_FILENAME).read_bytes()
    assert (base / "s_tree_leaf_a" / MANIFEST_FILENAME).read_bytes() == committed
    assert json.loads(committed)["composite_of"] == "s_tree_middle"


def test_a_changed_parent_is_kept_and_an_unknown_field_is_refused(tmp_path: Path) -> None:
    catalog, _base = loaded(tmp_path)
    updated = catalog.update("s_tree_leaf_a", parent=ParentLink("s_tree_root"))
    assert updated.parent == ParentLink("s_tree_root")
    with pytest.raises(TypeError):
        catalog.update("s_tree_leaf_a", no_such_field=1)
