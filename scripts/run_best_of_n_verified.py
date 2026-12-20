#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run best_of_n_verified with real local models."""

from __future__ import annotations

import argparse
import asyncio
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from substrate_language_models.ollama.responder import OllamaResponder  # noqa: E402

from example_topologies.best_of_n_verified import BestOfNVerified, verify_by_model  # noqa: E402
from example_topologies.prompts import prompt_environment  # noqa: E402
from substrate import RunStatus, read_record  # noqa: E402


async def _run(args: argparse.Namespace) -> int:
    record = Path(args.record) if args.record else Path(tempfile.mkdtemp()) / "best_of_n_verified"
    verifier_model = args.verifier_model or args.model
    print(
        f"task={args.task!r}\ndrafter={args.model}  verifier={verifier_model}  "
        f"n={args.n}  max_rounds={args.max_rounds}\n"
    )
    prompts = prompt_environment("example_topologies.best_of_n_verified")
    topo = BestOfNVerified(
        args.task,
        drafter=OllamaResponder(args.model),
        verify=verify_by_model(OllamaResponder(verifier_model), prompts),
        prompts=prompts,
        n=args.n,
        max_rounds=args.max_rounds,
        deterministic=False,
    )
    result = await topo.run(record)

    print(f"status: {result.status}")
    for e in read_record(record):
        k, p = e["kind"], e.get("payload", {})
        if k == "Candidate":
            print(f"  → candidate r{p['round']}/{p['slot']}: {str(p['response'])[:110]}")
        elif k == "Verdict":
            mark = "PASS" if p["passed"] else "FAIL"
            print(f"  ⚖ verdict  r{p['round']}/{p['slot']}: {mark} — {str(p['summary'])[:90]}")
        elif k == "Solved":
            print(f"  ✓ selected r{p['round']}/{p['slot']}")
        elif k == "Exhausted":
            print(f"  ✗ exhausted after {p['rounds']} round(s) — nothing passed")
    print(f"\nfull replayable record: {record}")
    print("view it: uv run --project . python server.py --port 8799  →  http://127.0.0.1:8799/")
    return 0 if result.status == RunStatus.FINALISED else 1


def main() -> int:
    ap = argparse.ArgumentParser(
        description="generate N candidates, verify each with an independent judge, select the survivor"
    )
    ap.add_argument("--task", required=True, help="the task to solve")
    ap.add_argument(
        "--model", default="kimi-k2.6:cloud", help="the drafter model (generates candidates)"
    )
    ap.add_argument(
        "--verifier-model",
        default=None,
        help="the independent judge model (default: same as --model)",
    )
    ap.add_argument("--n", type=int, default=3, help="candidates per round (default: 3)")
    ap.add_argument(
        "--max-rounds", type=int, default=2, help="correction rounds before giving up (default: 2)"
    )
    ap.add_argument("--record", default=None, help="record root (default: a temp dir)")
    return asyncio.run(_run(ap.parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
