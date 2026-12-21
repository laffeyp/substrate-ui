#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run fanout_review against a real repo with real local models."""

from __future__ import annotations

import argparse
import asyncio
from pathlib import Path

from example_topologies.code_review import DEFAULT_ROLES, CritiquePosted, VerdictRendered
from example_topologies.fanout_review import FanoutReview, ReviewSubject
from example_topologies.fanout_review.command_line import changed_files
from substrate import ProducerCancelled
from substrate_language_models.ollama.responder import OllamaResponder

from utils import EventLines, exit_code, print_report, record_folder

SHOWN_OF_A_DIFF = 400


def critique_line(critique: CritiquePosted) -> str:
    return f"  → {critique.role} (sev {critique.severity}): {critique.summary[:120]}"


def verdict_line(verdict: VerdictRendered) -> str:
    cited = list(verdict.cited_roles)
    return f"  ✓ verdict: {verdict.decision}  (cited {cited}, {verdict.n_critiques} critiques)"


def cancelled_line(cancelled: ProducerCancelled) -> str:
    return f"  ✕ cancelled: {cancelled.producer.kind}"


EVENT_LINES: EventLines = {
    CritiquePosted: critique_line,
    VerdictRendered: verdict_line,
    ProducerCancelled: cancelled_line,
}


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(
        description="review the changed files of a git diff with an N-role panel"
    )
    command.add_argument("--repo", required=True, help="path to a git repo to review")
    command.add_argument(
        "--ref", default="HEAD~1", help="diff against this ref (default: HEAD~1 — the last commit)"
    )
    command.add_argument(
        "--model", default="kimi-k2.6:cloud", help="an Ollama model for every reviewer + the judge"
    )
    command.add_argument(
        "--roles", nargs="*", help=f"reviewer roles (default: {list(DEFAULT_ROLES)})"
    )
    command.add_argument(
        "--quorum", type=int, default=3, help="fire the judge at this many critiques (default: 3)"
    )
    command.add_argument("--record", default=None, help="record root (default: a temp dir)")
    return command


def main() -> int:
    given = parser().parse_args()
    roles = tuple(given.roles) if given.roles else DEFAULT_ROLES
    quorum = min(given.quorum, len(roles))
    changes = changed_files(Path(given.repo).expanduser(), given.ref)
    print(
        f"repo={given.repo}  ref={given.ref}  roles={list(roles)}  quorum={quorum}  "
        f"model={given.model}"
    )
    more = " …" if len(changes) > SHOWN_OF_A_DIFF else ""
    print(f"diff: {len(changes)} chars\n{changes[:SHOWN_OF_A_DIFF]}{more}\n")
    topology = FanoutReview(
        ReviewSubject.of(given.ref, changes),
        reviewers={role: OllamaResponder(given.model) for role in roles},
        judge=OllamaResponder(given.model),
        roles=roles,
        quorum=quorum,
        deterministic=False,
    )
    result = asyncio.run(topology.run(record_folder(given.record, "fanout_review")))
    print_report(result, EVENT_LINES)
    return exit_code(result)


if __name__ == "__main__":
    raise SystemExit(main())
