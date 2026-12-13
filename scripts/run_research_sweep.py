#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run research_sweep over a real document set with real local models."""

from __future__ import annotations

import argparse
import asyncio
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from substrate.agents.ollama.responder import OllamaResponder  # noqa: E402

from orchestration.applications.research_sweep import gather, research_sweep_topology  # noqa: E402
from substrate import RunStatus, Runtime, read_record  # noqa: E402


async def _run(args: argparse.Namespace) -> int:
    paths: list[str | Path]
    if args.dir:
        paths = sorted(str(p) for p in Path(args.dir).glob(args.glob))
    else:
        paths = list(args.paths or [])
    if not paths:
        print("no documents (use --dir <folder> [--glob '*.md'] or --paths a.md b.md)")
        return 1
    documents = gather(paths)
    record = Path(args.record) if args.record else Path(tempfile.mkdtemp()) / "research_sweep"
    print(
        f"question={args.question!r}\ndocuments={[s for s, _ in documents]}  model={args.model}\n"
    )

    model = OllamaResponder(args.model)
    topo = research_sweep_topology(
        args.question,
        documents,
        reader=model,
        critic=model,
        synthesizer=model,
        deterministic=False,
    )
    result = await Runtime(record).run(topo)

    print(f"status: {result.status}")
    for e in read_record(record):
        k, p = e["kind"], e.get("payload", {})
        if k == "Finding":
            print(f"  → {p['source']}: {str(p['note'])[:110]}")
        elif k == "Gaps":
            print(f"  ? gaps: {str(p['note'])[:150]}")
        elif k == "Synthesis":
            print(f"\n  ✓ synthesis:\n{p['text']}")
    print(f"\nfull replayable record: {record}")
    print(
        "view it: uv run --project ../substrate python server.py --port 8799  →  http://127.0.0.1:8799/"
    )
    return 0 if result.status == RunStatus.FINALISED else 1


def main() -> int:
    ap = argparse.ArgumentParser(
        description="fan readers over a document set, critique gaps, synthesize"
    )
    ap.add_argument("--question", required=True, help="the research question")
    ap.add_argument("--dir", default=None, help="a folder of documents to sweep")
    ap.add_argument("--glob", default="*.md", help="glob within --dir (default: *.md)")
    ap.add_argument("--paths", nargs="*", help="explicit document paths (instead of --dir)")
    ap.add_argument(
        "--model", default="kimi-k2.6:cloud", help="the model for reader/critic/synthesizer"
    )
    ap.add_argument("--record", default=None, help="record root (default: a temp dir)")
    return asyncio.run(_run(ap.parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
