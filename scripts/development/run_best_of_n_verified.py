#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run best_of_n_verified with real local models."""

from __future__ import annotations

import argparse
import asyncio

from example_topologies.best_of_n import Candidate, Exhausted, Solved, Verdict
from example_topologies.best_of_n_verified import BestOfNVerified, verify_by_model
from example_topologies.prompts import prompt_environment
from substrate_language_models.ollama.responder import OllamaResponder

from utils import EventLines, exit_code, print_report, record_folder


def candidate_line(candidate: Candidate) -> str:
    return f"  → candidate r{candidate.round}/{candidate.slot}: {candidate.response[:110]}"


def verdict_line(verdict: Verdict) -> str:
    mark = "PASS" if verdict.passed else "FAIL"
    return f"  ⚖ verdict  r{verdict.round}/{verdict.slot}: {mark} — {verdict.summary[:90]}"


def solved_line(solved: Solved) -> str:
    return f"  ✓ selected r{solved.round}/{solved.slot}"


def exhausted_line(exhausted: Exhausted) -> str:
    return f"  ✗ exhausted after {exhausted.rounds} round(s) — nothing passed"


EVENT_LINES: EventLines = {
    Candidate: candidate_line,
    Verdict: verdict_line,
    Solved: solved_line,
    Exhausted: exhausted_line,
}


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(
        description="generate N candidates, verify each with an independent judge, select the survivor"
    )
    command.add_argument("--task", required=True, help="the task to solve")
    command.add_argument(
        "--model", default="kimi-k2.6:cloud", help="the drafter model (generates candidates)"
    )
    command.add_argument(
        "--verifier-model",
        default=None,
        help="the independent judge model (default: same as --model)",
    )
    command.add_argument("--n", type=int, default=3, help="candidates per round (default: 3)")
    command.add_argument(
        "--max-rounds", type=int, default=2, help="correction rounds before giving up (default: 2)"
    )
    command.add_argument("--record", default=None, help="record root (default: a temp dir)")
    return command


def main() -> int:
    given = parser().parse_args()
    verifier_model = given.verifier_model or given.model
    print(
        f"task={given.task!r}\ndrafter={given.model}  verifier={verifier_model}  "
        f"n={given.n}  max_rounds={given.max_rounds}\n"
    )
    prompts = prompt_environment("example_topologies.best_of_n_verified")
    topology = BestOfNVerified(
        given.task,
        drafter=OllamaResponder(given.model),
        verify=verify_by_model(OllamaResponder(verifier_model), prompts),
        prompts=prompts,
        n=given.n,
        max_rounds=given.max_rounds,
        deterministic=False,
    )
    result = asyncio.run(topology.run(record_folder(given.record, "best_of_n_verified")))
    print_report(result, EVENT_LINES)
    return exit_code(result)


if __name__ == "__main__":
    raise SystemExit(main())
