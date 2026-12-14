# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The shipped application manifests parse, match signatures, and keep their wire order.

Card's dual contract: each manifest's [inputs] schema matches its
topology's signature. The parse test proves the file is valid TOML +
required fields; the signature-check test proves the schema keys line
up with the actual Python kwargs (so a signature drift fails a named
test rather than surfacing at first POST /api/topology/<name>/run).
"""

from __future__ import annotations

import inspect
from importlib.resources import as_file, files
from pathlib import Path
from typing import TYPE_CHECKING

import pytest

from launch.catalog import ApplicationSpec, load_manifests

if TYPE_CHECKING:
    from server import App

_SHIPPED_NAMES = ["best_of_n_verified", "code_review", "daily", "pair_coding", "research_sweep"]


@pytest.fixture(scope="module")
def specs() -> dict[str, ApplicationSpec]:
    return load_manifests()


def test_all_five_manifests_present_in_order(specs: dict[str, ApplicationSpec]) -> None:
    assert list(specs) == _SHIPPED_NAMES


@pytest.mark.parametrize(
    ("package", "expected"),
    [
        ("launch", ["daily", "pair_coding"]),
        ("substrate.examples", ["best_of_n_verified", "code_review", "research_sweep"]),
    ],
)
def test_each_package_owns_its_shipped_manifests(package: str, expected: list[str]) -> None:
    with as_file(files(package).joinpath("manifests")) as root:
        assert list(load_manifests(root=root, on_error="raise")) == expected


def test_applications_route_preserves_shipped_manifest_order(app: App, tmp_path: Path) -> None:
    from _serving import call, serving

    app.install_registry(base=tmp_path)
    app.applications.load(on_error="raise")
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/applications")

    assert status == 200, body
    assert [entry["name"] for entry in body] == _SHIPPED_NAMES


def test_code_review_manifest_inputs_match_fanout_review_signature(
    specs: dict[str, ApplicationSpec],
) -> None:
    from substrate.examples.fanout_review import fanout_review_topology
    from substrate.topologies.code_review import DEFAULT_ROLES

    kwargs = set(inspect.signature(fanout_review_topology).parameters) | {"repo"}
    role_model_keys = {f"{role}_model" for role in DEFAULT_ROLES} | {"judge_model"}
    accepted = kwargs | role_model_keys
    manifest_keys = set(specs["code_review"].inputs_schema)
    unknown = manifest_keys - accepted
    assert not unknown, f"code_review manifest names inputs not on the signature: {unknown}"


def test_best_of_n_verified_manifest_inputs_match_signature(
    specs: dict[str, ApplicationSpec],
) -> None:
    from substrate.examples.best_of_n_verified import best_of_n_verified_topology

    kwargs = set(inspect.signature(best_of_n_verified_topology).parameters)
    accepted = kwargs | {"drafter_model", "verify_model"}
    manifest_keys = set(specs["best_of_n_verified"].inputs_schema)
    unknown = manifest_keys - accepted
    assert not unknown, f"best_of_n_verified manifest names inputs not on the signature: {unknown}"


def test_research_sweep_manifest_inputs_match_signature(
    specs: dict[str, ApplicationSpec],
) -> None:
    from substrate.examples.research_sweep import research_sweep_topology

    kwargs = set(inspect.signature(research_sweep_topology).parameters)
    accepted = kwargs | {"reader_model", "critic_model", "synthesizer_model"}
    manifest_keys = set(specs["research_sweep"].inputs_schema)
    unknown = manifest_keys - accepted
    assert not unknown, f"research_sweep manifest names inputs not on the signature: {unknown}"


def test_daily_manifest_declares_session_runs(specs: dict[str, ApplicationSpec]) -> None:
    daily = specs["daily"]
    assert daily.runs == "session"
    assert "driver_model" in daily.inputs_schema
