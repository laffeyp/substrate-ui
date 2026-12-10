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
    """The wire form of an application spec, via `substrate_boundary.spec_to_wire`."""
    from substrate_boundary import spec_to_wire

    return spec_to_wire(spec)


def _build_code_review_from_inputs(app: App, inputs: dict[str, Any], folder: Path) -> Topology:
    """`fanout_review_topology`: each `<role>_model` input, per DEFAULT_ROLES, becomes a responder
    and `judge_model` the judge. A CLI role runs in the repo under review, not the run folder."""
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
    """`best_of_n_verified_topology`: `drafter_model` and `verify_model` each resolve to a
    Responder. The topology's verify Check-or-Responder union is always a Responder here."""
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
    """`research_sweep_topology`: the reader, critic and synthesizer models each resolve to a
    Responder. `documents` is a list of {label, text} dicts on the wire, turned into the
    [(label, text), ...] tuples the topology takes."""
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


# Dispatch table: manifest.name -> builder of the topology from the wire inputs, one entry per
# application. The manifest's [inputs] schema gates required fields at the endpoint; a builder
# only turns resolved values into topology kwargs, including the role-to-Responder mapping.
# `folder` is the run's own directory, where a CLI role runs; the launcher makes it and removes
# it when the run ends.
APP_BUILDERS: dict[str, Callable[[App, dict[str, Any], Path], Topology]] = {
    "code_review": _build_code_review_from_inputs,
    "best_of_n_verified": _build_best_of_n_verified_from_inputs,
    "research_sweep": _build_research_sweep_from_inputs,
}


def _build_pair_coding_composite(session_registry: Any, inputs: dict[str, Any]) -> tuple[Any, Any]:
    """Register the pair_coding builder and reviewer sessions; return `(builder_manifest,
    reviewer_manifest)`. The reviewer's `composite_of` is the builder's session_id, so ending or
    removing one cascades to the other."""
    from substrate_boundary import (
        pair_coding_application,
    )

    return pair_coding_application(
        session_registry=session_registry,
        builder_driver_model=str(inputs["builder_driver_model"]),
        reviewer_driver_model=str(inputs["reviewer_driver_model"]),
        workspace=str(inputs["workspace"]),
    )


# Dispatch table for `runs = "session_composite"` apps. Each entry takes the SessionRegistry and
# the resolved inputs and returns two session manifests: parent and child.
COMPOSITE_APP_BUILDERS: dict[str, Callable[[Any, dict[str, Any]], tuple[Any, Any]]] = {
    "pair_coding": _build_pair_coding_composite,
}


def validate_topology_inputs(spec: Any, inputs: dict[str, Any]) -> str | None:
    """An error message naming the first required input that is missing, else None."""
    for field_name, field_spec in spec.inputs_schema.items():
        if not isinstance(field_spec, dict):
            continue
        # A field without a `default` is required; a field spec is the TOML inline table
        # {type=..., default=...}.
        if "default" in field_spec:
            continue
        if field_name not in inputs:
            return f"missing required input {field_name!r}"
    return None


# A finished topology run's handle stays this long, so a status poll after it ends still reads
# its outcome; then it is dropped.
_TOPOLOGY_RUN_LINGER_S = 3600.0


def forget_finished_topology_runs(app: App) -> None:
    now = time.time()
    for run_id, handle in list(app.topology_runs.items()):
        if not handle["thread"].is_alive() and now - handle["started_at"] > _TOPOLOGY_RUN_LINGER_S:
            app.topology_runs.pop(run_id, None)


def run_is_live(app: App, name: str) -> bool:
    """Whether a topology run this server started is still writing its record (`<run_id>.record`).
    The server spawned the run, so its thread is the authority on liveness: incomplete with a live
    thread is still being written; incomplete with a dead one is torn."""
    handle = app.topology_runs.get(name)
    return handle is not None and handle["thread"].is_alive()
