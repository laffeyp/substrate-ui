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

from backend.applications.catalog import ApplicationSpec, OnError, load_manifests

if TYPE_CHECKING:
    from server import App

_SHIPPED_NAMES = ["best_of_n_verified", "code_review", "daily", "pair_coding", "research_sweep"]


@pytest.fixture(scope="module")
def specs() -> dict[str, ApplicationSpec]:
    return load_manifests()


def test_all_five_manifests_present_in_order(specs: dict[str, ApplicationSpec]) -> None:
    assert list(specs) == _SHIPPED_NAMES


def test_the_applications_package_holds_every_shipped_manifest() -> None:
    with as_file(files("backend.applications").joinpath("manifests")) as root:
        assert list(load_manifests(root=root, on_error=OnError.RAISE)) == _SHIPPED_NAMES


def test_applications_route_preserves_shipped_manifest_order(app: App, tmp_path: Path) -> None:
    from _serving import call, serving

    app.install_registry(base=tmp_path)
    app.applications.load(on_error=OnError.RAISE)
    with serving(app) as base:
        status, body = call("GET", f"{base}/api/applications")

    assert status == 200, body
    assert [entry["name"] for entry in body] == _SHIPPED_NAMES


def test_code_review_manifest_inputs_match_fanout_review_signature(
    specs: dict[str, ApplicationSpec],
) -> None:
    from example_topologies.fanout_review import FanoutReview
    from example_topologies.code_review import DEFAULT_ROLES

    kwargs = set(inspect.signature(FanoutReview).parameters) | {"repo", "ref"}
    role_model_keys = {f"{role}_model" for role in DEFAULT_ROLES} | {"judge_model"}
    accepted = kwargs | role_model_keys
    manifest_keys = set(specs["code_review"].inputs_schema)
    unknown = manifest_keys - accepted
    assert not unknown, f"code_review manifest names inputs not on the signature: {unknown}"


def test_best_of_n_verified_manifest_inputs_match_signature(
    specs: dict[str, ApplicationSpec],
) -> None:
    from example_topologies.best_of_n_verified import BestOfNVerified

    kwargs = set(inspect.signature(BestOfNVerified).parameters)
    accepted = kwargs | {"drafter_model", "verify_model"}
    manifest_keys = set(specs["best_of_n_verified"].inputs_schema)
    unknown = manifest_keys - accepted
    assert not unknown, f"best_of_n_verified manifest names inputs not on the signature: {unknown}"


def test_research_sweep_manifest_inputs_match_signature(
    specs: dict[str, ApplicationSpec],
) -> None:
    from example_topologies.research_sweep import ResearchSweep

    kwargs = set(inspect.signature(ResearchSweep).parameters)
    accepted = kwargs | {"reader_model", "critic_model", "synthesizer_model"}
    manifest_keys = set(specs["research_sweep"].inputs_schema)
    unknown = manifest_keys - accepted
    assert not unknown, f"research_sweep manifest names inputs not on the signature: {unknown}"


def test_daily_manifest_declares_session_runs(specs: dict[str, ApplicationSpec]) -> None:
    daily = specs["daily"]
    assert daily.runs == "session"
    assert "driver_model" in daily.inputs_schema
