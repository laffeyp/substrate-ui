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

from backend.applications.catalog import ApplicationSpec, OnError, load_manifests, spec_to_wire
from backend.applications.exceptions import ManifestError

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
        load_manifests(root=tmp_path, on_error=OnError.RAISE)


def test_missing_required_keys_raise_policy(tmp_path: Path) -> None:
    (tmp_path / "partial.manifest.toml").write_text('name = "x"\n', encoding="utf-8")
    with pytest.raises(ManifestError, match="missing top-level keys"):
        load_manifests(root=tmp_path, on_error=OnError.RAISE)


def test_bad_runs_value_raises(tmp_path: Path) -> None:
    (tmp_path / "bad.manifest.toml").write_text(
        'name = "x"\ndescription = "d"\nruns = "forever"\n', encoding="utf-8"
    )
    with pytest.raises(ManifestError) as excinfo:
        load_manifests(root=tmp_path, on_error=OnError.RAISE)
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
def shipped_root(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    root = tmp_path / "manifests"
    root.mkdir()
    packages = {"backend.applications": tmp_path}
    monkeypatch.setattr("backend.applications.catalog.files", packages.__getitem__)
    return root


def test_the_default_scan_orders_by_filename(shipped_root: Path) -> None:
    for filename, name in (("b", "zebra"), ("c", "yak"), ("a", "lion")):
        (shipped_root / f"{filename}.manifest.toml").write_text(
            _VALID_MANIFEST.replace("code_review", name), encoding="utf-8"
        )

    assert list(load_manifests()) == ["lion", "zebra", "yak"]


def test_duplicate_names_keep_last_spec_and_first_position(shipped_root: Path) -> None:
    (shipped_root / "a.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")
    (shipped_root / "b.manifest.toml").write_text(
        _VALID_MANIFEST.replace("code_review", "other"), encoding="utf-8"
    )
    (shipped_root / "c.manifest.toml").write_text(
        _VALID_MANIFEST.replace('default_bundle = "reviewer"', 'default_bundle = "custom"'),
        encoding="utf-8",
    )

    specs = load_manifests()
    assert list(specs) == ["code_review", "other"]
    assert specs["code_review"].default_bundle == "custom"


def test_the_default_scan_applies_on_error(shipped_root: Path) -> None:
    broken = shipped_root / "broken.manifest.toml"
    broken.write_text("this = is [ not toml", encoding="utf-8")
    (shipped_root / "good.manifest.toml").write_text(_VALID_MANIFEST, encoding="utf-8")

    assert list(load_manifests()) == ["code_review"]
    with pytest.raises(ManifestError, match="TOML parse failed") as exc:
        load_manifests(on_error=OnError.RAISE)
    assert exc.value.path == broken
