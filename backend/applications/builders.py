# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Which topology builder each one-shot application name selects, and the check of its inputs."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

from substrate import Topology
from example_topologies.best_of_n_verified import BestOfNVerified, verify_by_model
from example_topologies.fanout_review import FanoutReview, ReviewSubject
from example_topologies.fanout_review.command_line import DEFAULT_COMMIT, changed_files
from example_topologies.prompts import prompt_environment
from example_topologies.research_sweep import Document, ResearchSweep
from example_topologies.code_review import DEFAULT_ROLES

from backend.applications.catalog import ApplicationSpec
from topologies.session.model_drivers.responders import Responders


def _build_code_review_from_inputs(
    responders: Responders, inputs: dict[str, Any], folder: Path
) -> Topology:
    repo = str(inputs["repo"])
    reviewers = {
        role: responders.responder(str(inputs[f"{role}_model"]), workspace=repo)
        for role in DEFAULT_ROLES
    }
    judge = responders.responder(str(inputs["judge_model"]), workspace=repo)
    compared_with = str(inputs.get("ref", DEFAULT_COMMIT))
    return FanoutReview(
        ReviewSubject.of(compared_with, changed_files(Path(repo).expanduser(), compared_with)),
        reviewers=reviewers,
        judge=judge,
        quorum=int(inputs.get("quorum", 3)),
    )


def _build_best_of_n_verified_from_inputs(
    responders: Responders, inputs: dict[str, Any], folder: Path
) -> Topology:
    prompts = prompt_environment("example_topologies.best_of_n_verified")
    verifier = responders.responder(str(inputs["verify_model"]), workspace=str(folder))
    return BestOfNVerified(
        task=str(inputs["task"]),
        drafter=responders.responder(str(inputs["drafter_model"]), workspace=str(folder)),
        verify=verify_by_model(verifier, prompts),
        prompts=prompts,
        n=int(inputs.get("n", 3)),
        max_rounds=int(inputs.get("max_rounds", 2)),
    )


def _build_research_sweep_from_inputs(
    responders: Responders, inputs: dict[str, Any], folder: Path
) -> Topology:
    docs_raw = inputs.get("documents") or []
    if not isinstance(docs_raw, list):
        raise ValueError(f"documents must be a list; got {type(docs_raw).__name__}")
    documents = [Document(source=str(d["label"]), content=str(d["text"])) for d in docs_raw]
    return ResearchSweep(
        question=str(inputs["question"]),
        documents=documents,
        reader=responders.responder(str(inputs["reader_model"]), workspace=str(folder)),
        critic=responders.responder(str(inputs["critic_model"]), workspace=str(folder)),
        synthesizer=responders.responder(str(inputs["synthesizer_model"]), workspace=str(folder)),
        prompts=prompt_environment("example_topologies.research_sweep"),
    )


APP_BUILDERS: dict[str, Callable[[Responders, dict[str, Any], Path], Topology]] = {
    "code_review": _build_code_review_from_inputs,
    "best_of_n_verified": _build_best_of_n_verified_from_inputs,
    "research_sweep": _build_research_sweep_from_inputs,
}


def validate_topology_inputs(spec: ApplicationSpec, inputs: dict[str, Any]) -> str | None:
    for field_name, field_spec in spec.inputs_schema.items():
        is_required = isinstance(field_spec, dict) and "default" not in field_spec
        if is_required and field_name not in inputs:
            return f"missing required input {field_name!r}"
    return None
