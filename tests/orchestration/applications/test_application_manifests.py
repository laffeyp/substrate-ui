# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 223 — application registry parser tests.

Three shapes per the card:
  - empty directory → {}
  - valid manifest → parsed ApplicationSpec
  - malformed manifest → ManifestError with skip vs raise policy
"""

from __future__ import annotations

from pathlib import Path

import pytest

from launch.catalog import (
    ApplicationSpec,
    ManifestError,
    load_manifests,
    spec_to_wire,
)

_VALID_MANIFEST = """
name = "code_review"
description = "Fan-out review of a diff by N reviewer models."
runs = "one-shot"
default_bundle = "reviewer"

[inputs]
repo = {type = "string"}
ref = {type = "string", default = "HEAD~1"}
reviewer_model = {type = "string", default = "kimi-k2.6:cloud"}
judge_model = {type = "string", default = "claude"}

[output]
kind = "review-transcript"

[slots]
methodology = {default = "bundle:methodology"}
"""


def test_empty_directory_returns_empty(tmp_path: Path) -> None:
    assert load_manifests(root=tmp_path) == {}


def test_missing_directory_returns_empty(tmp_path: Path) -> None:
    assert load_manifests(root=tmp_path / "nonexistent") == {}


def test_valid_manifest_parses(tmp_path: Path) -> None:
    (tmp_path / "code_review.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")
    specs = load_manifests(root=tmp_path)
    assert set(specs) == {"code_review"}
    spec = specs["code_review"]
    assert isinstance(spec, ApplicationSpec)
    assert spec.runs == "one-shot"
    assert spec.default_bundle == "reviewer"
    assert spec.output_kind == "review-transcript"
    assert spec.inputs_schema["reviewer_model"]["default"] == "kimi-k2.6:cloud"


def test_malformed_toml_skip_policy_is_default(tmp_path: Path) -> None:
    (tmp_path / "broken.manifest.toml").write_text("this = is [ not toml", encoding="utf-8")
    (tmp_path / "good.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")
    specs = load_manifests(root=tmp_path)
    assert set(specs) == {"code_review"}


def test_malformed_toml_raise_policy_surfaces(tmp_path: Path) -> None:
    (tmp_path / "broken.manifest.toml").write_text("this = is [ not toml", encoding="utf-8")
    with pytest.raises(ManifestError, match="broken.manifest.toml"):
        load_manifests(root=tmp_path, on_error="raise")


def test_missing_required_keys_raise_policy(tmp_path: Path) -> None:
    (tmp_path / "partial.manifest.toml").write_text('name = "x"\n', encoding="utf-8")
    with pytest.raises(ManifestError, match="missing top-level keys"):
        load_manifests(root=tmp_path, on_error="raise")


def test_bad_runs_value_raises(tmp_path: Path) -> None:
    (tmp_path / "bad.manifest.toml").write_text(
        'name = "x"\ndescription = "d"\nruns = "forever"\n', encoding="utf-8"
    )
    with pytest.raises(ManifestError) as excinfo:
        load_manifests(root=tmp_path, on_error="raise")
    message = str(excinfo.value)
    assert "'forever'" in message
    for valid in ("one-shot", "session", "session_composite"):
        assert valid in message, f"error must list valid value {valid!r}: {message}"


def test_spec_to_wire_shape_matches_spec(tmp_path: Path) -> None:
    (tmp_path / "code_review.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")
    spec = load_manifests(root=tmp_path)["code_review"]
    wire = spec_to_wire(spec)
    assert set(wire) == {"name", "description", "runs", "inputs_schema", "output_kind"}


def test_shipped_applications_directory_is_readable() -> None:
    specs = load_manifests()
    assert isinstance(specs, dict)


@pytest.fixture
def default_manifest_roots(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[Path, Path]:
    packages = {"launch": tmp_path / "launch", "substrate.examples": tmp_path / "examples"}
    ui_root = packages["launch"] / "manifests"
    example_root = packages["substrate.examples"] / "manifests"
    for root in (ui_root, example_root):
        root.mkdir(parents=True)
    monkeypatch.setattr("launch.catalog.files", packages.__getitem__)
    return ui_root, example_root


def test_default_scan_orders_by_filename_then_root(
    default_manifest_roots: tuple[Path, Path],
) -> None:
    ui_root, example_root = default_manifest_roots
    for root, filename, name in (
        (ui_root, "b", "zebra"),
        (ui_root, "c", "yak"),
        (example_root, "a", "lion"),
        (example_root, "b", "ant"),
    ):
        (root / f"{filename}.manifest.toml").write_text(
            _VALID_MANIFEST.replace("code_review", name), encoding="utf-8"
        )

    assert list(load_manifests()) == ["lion", "zebra", "ant", "yak"]


@pytest.mark.parametrize("on_error", ["skip", "raise"])
def test_default_scan_refuses_cross_root_duplicate_names(
    default_manifest_roots: tuple[Path, Path], on_error: str
) -> None:
    ui_root, example_root = default_manifest_roots
    ui_manifest = ui_root / "ui.manifest.toml"
    example_manifest = example_root / "example.manifest.toml"
    ui_manifest.write_text(_VALID_MANIFEST, encoding="utf-8")
    example_manifest.write_text(_VALID_MANIFEST, encoding="utf-8")

    with pytest.raises(ManifestError, match="duplicate application name 'code_review'") as exc:
        load_manifests(on_error=on_error)
    assert exc.value.path == example_manifest
    assert str(ui_manifest) in exc.value.cause

    for root in (ui_root, example_root):
        assert list(load_manifests(root=root, on_error=on_error)) == ["code_review"]


def test_within_root_duplicate_names_keep_last_spec_and_first_position(
    default_manifest_roots: tuple[Path, Path],
) -> None:
    ui_root, example_root = default_manifest_roots
    (ui_root / "a.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")
    (ui_root / "c.manifest.toml").write_text(
        _VALID_MANIFEST.replace('default_bundle = "reviewer"', 'default_bundle = "custom"'),
        encoding="utf-8",
    )
    (example_root / "b.manifest.toml").write_text(
        _VALID_MANIFEST.replace("code_review", "other"), encoding="utf-8"
    )

    specs = load_manifests()
    assert list(specs) == ["code_review", "other"]
    assert specs["code_review"].default_bundle == "custom"
    assert specs["code_review"] == load_manifests(root=ui_root)["code_review"]


@pytest.mark.parametrize("broken_root_index", [0, 1])
def test_default_scan_applies_on_error_in_each_root(
    default_manifest_roots: tuple[Path, Path], broken_root_index: int
) -> None:
    broken_root = default_manifest_roots[broken_root_index]
    valid_root = default_manifest_roots[1 - broken_root_index]
    broken_manifest = broken_root / "broken.manifest.toml"
    broken_manifest.write_text("this = is [ not toml", encoding="utf-8")
    (valid_root / "good.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")

    assert list(load_manifests()) == ["code_review"]
    with pytest.raises(ManifestError, match="TOML parse failed") as exc:
        load_manifests(on_error="raise")
    assert exc.value.path == broken_manifest
