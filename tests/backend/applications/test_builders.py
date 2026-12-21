# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each builder turns a run's inputs into an example topology that runs to its end."""

from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path
from typing import Any

import pytest
from backend.applications.builders import APP_BUILDERS
from substrate import RunStatus, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from example_topologies.code_review import DEFAULT_ROLES

MODEL = "deterministic"


class StandIns:
    def responder(self, name: str, *, workspace: str) -> DeterministicResponder:
        assert name == MODEL
        return DeterministicResponder(seed=1)


@pytest.fixture
def repository(tmp_path: Path) -> Path:
    folder = tmp_path / "repository"
    git = ["git", "-C", str(folder), "-c", "user.name=t", "-c", "user.email=t@t"]
    subprocess.run(["git", "init", "-q", str(folder)], check=True)
    for text in ("a = 1\n", "a = 2  # changed\n"):
        (folder / "f.py").write_text(text)
        subprocess.run([*git, "add", "-A"], check=True)
        subprocess.run([*git, "commit", "-qm", "change"], check=True)
    return folder


def _payloads(name: str, inputs: dict[str, Any], folder: Path) -> dict[str, list[Any]]:
    topology = APP_BUILDERS[name](StandIns(), inputs, folder)  # type: ignore[arg-type]
    result = asyncio.run(topology.run(folder / "run"))
    assert result.status == RunStatus.FINALISED
    payloads: dict[str, list[Any]] = {}
    for envelope in read_record(folder / "run"):
        payloads.setdefault(envelope["kind"], []).append(envelope["payload"])
    return payloads


def test_a_code_review_reads_the_changes_of_the_repository(
    repository: Path, tmp_path: Path
) -> None:
    models = {f"{role}_model": MODEL for role in (*DEFAULT_ROLES, "judge")}

    payloads = _payloads("code_review", {"repo": str(repository), **models}, tmp_path)

    (subject,) = payloads["ReviewSubject"]
    assert subject["ref"] == "HEAD~1"
    assert "# changed" in subject["content"]
    assert len(payloads["VerdictRendered"]) == 1


def test_the_drafts_are_as_many_as_the_inputs_ask_for(tmp_path: Path) -> None:
    inputs = {"task": "double 3", "drafter_model": MODEL, "verify_model": MODEL}

    payloads = _payloads("best_of_n_verified", {**inputs, "n": 2, "max_rounds": 1}, tmp_path)

    assert len(payloads["Candidate"]) == 2
    assert payloads["Exhausted"]


def test_a_sweep_reads_each_document_by_its_label(tmp_path: Path) -> None:
    models = {f"{role}_model": MODEL for role in ("reader", "critic", "synthesizer")}
    documents = [{"label": "a.md", "text": "Tides."}, {"label": "b.md", "text": "Moon."}]

    payloads = _payloads(
        "research_sweep", {"question": "Why?", "documents": documents, **models}, tmp_path
    )

    assert {finding["source"] for finding in payloads["Finding"]} == {"a.md", "b.md"}
    assert len(payloads["Synthesis"]) == 1
