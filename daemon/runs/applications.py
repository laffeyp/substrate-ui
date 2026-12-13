# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The applications a topology run launches: builders from wire inputs, the input check, and the
runs still live."""

from __future__ import annotations

import time
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

from substrate_boundary import Topology

from daemon.drivers import resolver

if TYPE_CHECKING:
    from daemon.app_state import App


def application_spec_to_wire(spec: Any) -> dict[str, Any]:
    from substrate_boundary import spec_to_wire

    return spec_to_wire(spec)


def _build_code_review_from_inputs(app: App, inputs: dict[str, Any], folder: Path) -> Topology:
    from substrate_boundary import fanout_review_topology
    from substrate_boundary import DEFAULT_ROLES

    repo = str(inputs["repo"])
    responders = {
        role: resolver.daemon_driver_resolver(app, str(inputs[f"{role}_model"]), workspace=repo)
        for role in DEFAULT_ROLES
    }
    judge = resolver.daemon_driver_resolver(app, str(inputs["judge_model"]), workspace=repo)
    return fanout_review_topology(
        repo=repo,
        ref=str(inputs.get("ref", "HEAD~1")),
        responders=responders,
        judge=judge,
        quorum=int(inputs.get("quorum", 3)),
    )


def _build_best_of_n_verified_from_inputs(
    app: App, inputs: dict[str, Any], folder: Path
) -> Topology:
    from substrate_boundary import best_of_n_verified_topology

    return best_of_n_verified_topology(
        task=str(inputs["task"]),
        drafter=resolver.daemon_driver_resolver(
            app, str(inputs["drafter_model"]), workspace=str(folder)
        ),
        verify=resolver.daemon_driver_resolver(
            app, str(inputs["verify_model"]), workspace=str(folder)
        ),
        n=int(inputs.get("n", 3)),
        max_rounds=int(inputs.get("max_rounds", 2)),
    )


def _build_research_sweep_from_inputs(app: App, inputs: dict[str, Any], folder: Path) -> Topology:
    from substrate_boundary import research_sweep_topology

    docs_raw = inputs.get("documents") or []
    if not isinstance(docs_raw, list):
        raise ValueError(f"documents must be a list; got {type(docs_raw).__name__}")
    documents = [(str(d["label"]), str(d["text"])) for d in docs_raw]
    return research_sweep_topology(
        question=str(inputs["question"]),
        documents=documents,
        reader=resolver.daemon_driver_resolver(
            app, str(inputs["reader_model"]), workspace=str(folder)
        ),
        critic=resolver.daemon_driver_resolver(
            app, str(inputs["critic_model"]), workspace=str(folder)
        ),
        synthesizer=resolver.daemon_driver_resolver(
            app, str(inputs["synthesizer_model"]), workspace=str(folder)
        ),
    )


APP_BUILDERS: dict[str, Callable[[App, dict[str, Any], Path], Topology]] = {
    "code_review": _build_code_review_from_inputs,
    "best_of_n_verified": _build_best_of_n_verified_from_inputs,
    "research_sweep": _build_research_sweep_from_inputs,
}


def _build_pair_coding_composite(session_registry: Any, inputs: dict[str, Any]) -> tuple[Any, Any]:
    from substrate_boundary import (
        pair_coding_application,
    )

    return pair_coding_application(
        session_registry=session_registry,
        builder_driver_model=str(inputs["builder_driver_model"]),
        reviewer_driver_model=str(inputs["reviewer_driver_model"]),
        workspace=str(inputs["workspace"]),
    )


COMPOSITE_APP_BUILDERS: dict[str, Callable[[Any, dict[str, Any]], tuple[Any, Any]]] = {
    "pair_coding": _build_pair_coding_composite,
}


def validate_topology_inputs(spec: Any, inputs: dict[str, Any]) -> str | None:
    for field_name, field_spec in spec.inputs_schema.items():
        if not isinstance(field_spec, dict):
            continue
        if "default" in field_spec:
            continue
        if field_name not in inputs:
            return f"missing required input {field_name!r}"
    return None


_TOPOLOGY_RUN_LINGER_S = 3600.0


def forget_finished_topology_runs(app: App) -> None:
    now = time.time()
    for run_id, handle in list(app.topology_runs.items()):
        if not handle["thread"].is_alive() and now - handle["started_at"] > _TOPOLOGY_RUN_LINGER_S:
            app.topology_runs.pop(run_id, None)


def run_is_live(app: App, name: str) -> bool:
    handle = app.topology_runs.get(name)
    return handle is not None and handle["thread"].is_alive()
