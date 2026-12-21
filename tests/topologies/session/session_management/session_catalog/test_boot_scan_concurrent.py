# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a request made while the store is scanned is not overwritten by the older copy the
scan has read."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from topologies.session.session_management.session_catalog import catalog as catalog_module
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.sessions import Sessions
from support.registry_build import make_registry


def _create(reg: Sessions, sid: str, name: str | None, tmp_path: Path) -> None:
    reg.catalog.create(
        session_id=sid,
        name=name,
        driver="deterministic",
        workspace=str(tmp_path / "ws" / sid),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )


def test_a_rename_during_the_scan_is_kept(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    base = tmp_path / "sessions"
    reg = make_registry(base=base)
    _create(reg, "s_00000000aaaa", "before", tmp_path)

    real_scan = catalog_module.scan_record_status

    def scan_with_a_rename(record_root: Path) -> SessionStatus:
        if not state["renamed"]:
            state["renamed"] = True
            reg.catalog.set_name("s_00000000aaaa", "after")
        return real_scan(record_root)

    state = {"renamed": False}
    monkeypatch.setattr(catalog_module, "scan_record_status", scan_with_a_rename)
    reg.catalog.boot_scan()

    assert state["renamed"]
    assert reg.catalog.get("s_00000000aaaa").name == "after"
    on_disk = json.loads((base / "s_00000000aaaa" / "manifest.json").read_text())
    assert on_disk["name"] == "after"
    assert reg.names.by_name("after") == "s_00000000aaaa"


def test_a_session_created_during_the_scan_keeps_its_name(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    base = tmp_path / "sessions"
    reg = make_registry(base=base)
    _create(reg, "s_00000000aaaa", "first", tmp_path)

    real_scan = catalog_module.scan_record_status

    def scan_with_a_create(record_root: Path) -> SessionStatus:
        if not state["created"]:
            state["created"] = True
            _create(reg, "s_00000000bbbb", "mid-scan", tmp_path)
        return real_scan(record_root)

    state = {"created": False}
    monkeypatch.setattr(catalog_module, "scan_record_status", scan_with_a_create)
    reg.catalog.boot_scan()

    assert reg.names.by_name("mid-scan") == "s_00000000bbbb"
    index = json.loads((base / "by-name.json").read_text())
    assert index == {"first": "s_00000000aaaa", "mid-scan": "s_00000000bbbb"}
    assert {m.session_id for m in reg.catalog.list_all()} == {"s_00000000aaaa", "s_00000000bbbb"}
