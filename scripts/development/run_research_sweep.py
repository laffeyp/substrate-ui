#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run research_sweep over a real document set with real local models."""

from __future__ import annotations

import argparse
import asyncio
from pathlib import Path

from example_topologies.prompts import prompt_environment
from example_topologies.research_sweep import Finding, Gaps, ResearchSweep, Synthesis
from example_topologies.research_sweep.command_line import read_document
from substrate_language_models.ollama.responder import OllamaResponder

from utils import EventLines, exit_code, print_report, record_folder


def finding_line(finding: Finding) -> str:
    return f"  → {finding.source}: {finding.note[:110]}"


def gaps_line(gaps: Gaps) -> str:
    return f"  ? gaps: {gaps.note[:150]}"


def synthesis_line(synthesis: Synthesis) -> str:
    return f"\n  ✓ synthesis:\n{synthesis.text}"


EVENT_LINES: EventLines = {Finding: finding_line, Gaps: gaps_line, Synthesis: synthesis_line}


def parser() -> argparse.ArgumentParser:
    command = argparse.ArgumentParser(
        description="fan readers over a document set, critique gaps, synthesize"
    )
    command.add_argument("--question", required=True, help="the research question")
    command.add_argument("--dir", default=None, help="a folder of documents to sweep")
    command.add_argument("--glob", default="*.md", help="glob within --dir (default: *.md)")
    command.add_argument("--paths", nargs="*", help="explicit document paths (instead of --dir)")
    command.add_argument(
        "--model", default="kimi-k2.6:cloud", help="the model for reader/critic/synthesizer"
    )
    command.add_argument("--record", default=None, help="record root (default: a temp dir)")
    return command


def document_paths(folder: str | None, pattern: str, paths: list[str] | None) -> list[str]:
    if folder:
        return sorted(str(path) for path in Path(folder).glob(pattern))
    return list(paths or [])


def main() -> int:
    given = parser().parse_args()
    paths = document_paths(given.dir, given.glob, given.paths)
    if not paths:
        print("no documents (use --dir <folder> [--glob '*.md'] or --paths a.md b.md)")
        return 1
    documents = [read_document(Path(path).expanduser()) for path in paths]
    sources = [document.source for document in documents]
    print(f"question={given.question!r}\ndocuments={sources}  model={given.model}\n")
    model = OllamaResponder(given.model)
    topology = ResearchSweep(
        given.question,
        documents,
        reader=model,
        critic=model,
        synthesizer=model,
        prompts=prompt_environment("example_topologies.research_sweep"),
        deterministic=False,
    )
    result = asyncio.run(topology.run(record_folder(given.record, "research_sweep")))
    print_report(result, EVENT_LINES)
    return exit_code(result)


if __name__ == "__main__":
    raise SystemExit(main())
