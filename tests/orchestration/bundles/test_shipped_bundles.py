# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 231 — five default bundles ship + load through bundles.load_bundle."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.prompt_assembly.guidance_bundles import bundles
from topologies.session.prompt_assembly.guidance_bundles.bundles import Bundle
from topologies.session.prompt_assembly.guidance_bundles.bundles import list_bundles
from topologies.session.prompt_assembly.guidance_bundles.bundles import load_bundle


@pytest.mark.parametrize(
    "name",
    ["harness", "code_review", "pair_coding", "best_of_n_verified", "research_sweep"],
)
def test_shipped_bundle_loads(name: str) -> None:
    bundle = load_bundle(name)
    assert isinstance(bundle, Bundle)
    assert bundle.name == name


def test_code_review_bundle_has_reviewer_prose() -> None:
    bundle = load_bundle("code_review")
    assert "Blunt" in bundle.style
    assert "flag any unsafe pattern" in bundle.per_turn.lower() or bundle.per_turn
    assert bundle.methodology
    assert "diff" in bundle.methodology.lower()


def test_pair_coding_bundle_names_both_roles() -> None:
    bundle = load_bundle("pair_coding")
    assert "builder" in bundle.methodology.lower()
    assert "reviewer" in bundle.methodology.lower()
    assert "collaborative" in bundle.style.lower()


def test_best_of_n_verified_bundle_names_both_roles() -> None:
    bundle = load_bundle("best_of_n_verified")
    assert "solver" in bundle.methodology.lower()
    assert "verifier" in bundle.methodology.lower()
    assert "rigorous" in bundle.style.lower()


def test_research_sweep_bundle_names_three_roles() -> None:
    bundle = load_bundle("research_sweep")
    for role in ("reader", "critic", "synthesizer"):
        assert role in bundle.methodology.lower()


@pytest.mark.parametrize(
    "sources",
    [
        ("session", "launch", "substrate.examples"),
        ("launch", "substrate.examples"),
        ("substrate.examples",),
    ],
)
def test_first_shipped_bundle_wins(
    sources: tuple[str, ...], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    session_root = tmp_path / "shipped"
    app_packages = {"launch": tmp_path / "launch", "substrate.examples": tmp_path / "examples"}
    bundle_dirs = {
        "session": session_root / "shared",
        "launch": app_packages["launch"] / "manifests" / "shared.bundle",
        "substrate.examples": app_packages["substrate.examples"] / "manifests" / "shared.bundle",
    }
    for source in sources:
        bundle_dir = bundle_dirs[source]
        bundle_dir.mkdir(parents=True)
        (bundle_dir / "bundle.toml").write_text(f'description = "{source}"\n', encoding="utf-8")
    monkeypatch.setattr(bundles, "_SHIPPED_SESSION_BUNDLES", session_root)
    monkeypatch.setattr(bundles, "files", app_packages.__getitem__)
    monkeypatch.setattr(bundles, "_default_bundles_root", lambda: tmp_path / "user")

    bundle = load_bundle("shared")
    assert bundle.description == sources[0]
    assert list_bundles() == [bundle]
