# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Which topology builder each one-shot application name selects, and the check of its inputs."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

from substrate import Topology
from substrate.agents.patterns.code_review import DEFAULT_ROLES

from orchestration.applications.best_of_n_verified import best_of_n_verified_topology
from orchestration.applications.fanout_review import fanout_review_topology
from orchestration.applications.research_sweep import research_sweep_topology
from orchestration.drivers.responders import Responders


def _build_code_review_from_inputs(
    responders: Responders, inputs: dict[str, Any], folder: Path
) -> Topology:
    repo = str(inputs["repo"])
    reviewers = {
        role: responders.responder(str(inputs[f"{role}_model"]), workspace=repo)
        for role in DEFAULT_ROLES
    }
    judge = responders.responder(str(inputs["judge_model"]), workspace=repo)
    return fanout_review_topology(
        repo=repo,
        ref=str(inputs.get("ref", "HEAD~1")),
        responders=reviewers,
        judge=judge,
        quorum=int(inputs.get("quorum", 3)),
    )


def _build_best_of_n_verified_from_inputs(
    responders: Responders, inputs: dict[str, Any], folder: Path
) -> Topology:
    return best_of_n_verified_topology(
        task=str(inputs["task"]),
        drafter=responders.responder(str(inputs["drafter_model"]), workspace=str(folder)),
        verify=responders.responder(str(inputs["verify_model"]), workspace=str(folder)),
        n=int(inputs.get("n", 3)),
        max_rounds=int(inputs.get("max_rounds", 2)),
    )


def _build_research_sweep_from_inputs(
    responders: Responders, inputs: dict[str, Any], folder: Path
) -> Topology:
    docs_raw = inputs.get("documents") or []
    if not isinstance(docs_raw, list):
        raise ValueError(f"documents must be a list; got {type(docs_raw).__name__}")
    documents = [(str(d["label"]), str(d["text"])) for d in docs_raw]
    return research_sweep_topology(
        question=str(inputs["question"]),
        documents=documents,
        reader=responders.responder(str(inputs["reader_model"]), workspace=str(folder)),
        critic=responders.responder(str(inputs["critic_model"]), workspace=str(folder)),
        synthesizer=responders.responder(str(inputs["synthesizer_model"]), workspace=str(folder)),
    )


APP_BUILDERS: dict[str, Callable[[Responders, dict[str, Any], Path], Topology]] = {
    "code_review": _build_code_review_from_inputs,
    "best_of_n_verified": _build_best_of_n_verified_from_inputs,
    "research_sweep": _build_research_sweep_from_inputs,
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
