# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Generate the committed CI-mode records of the `session` and `daily` topologies, or prove a
regeneration moved only the allowed field.

Both records are the CI session of `tests/orchestration/fixtures/session_ci_topology.py` built with
the calculator's tools, under `tests/orchestration/fixtures/records/<name>/ci_mode.record`.

`gen_session_records.py` rewrites them. `gen_session_records.py --compare-with REV` compares each
working-tree record with its form at REV (read through `git show`) and exits 1 unless the only
difference is the `RunStarted.config.vocab_version` stamp, `0.4` in REV and `0.8` now:

  * both records have the same frame count, and every frame the same `seq`, `kind`, `schema`
    and producer kind;
  * at seq 0 the `topology` and `baseline` are equal, the payload has the same keys, and `config`
    is equal except `vocab_version`;
  * `all_divergences` (run_id, instance ULIDs, `t` and error reprs excluded) reports exactly one
    difference, at seq 0, in the `config` field.

A fresh run mints a new run_id, new instance ULIDs and new `t` values, so the byte-level frame
text and CRCs cannot be equal; the comparator above is the equivalence the golden master uses.
"""

from __future__ import annotations

import argparse
import asyncio
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

REPO = Path(__file__).resolve().parent.parent
FIXTURES = REPO / "tests" / "orchestration" / "fixtures"
sys.path.insert(0, str(REPO))
sys.path.insert(0, str(FIXTURES.parent))

from fixtures.session_ci_topology import ci_session_topology  # noqa: E402
from substrate import RUN_STARTED, Runtime, all_divergences, read_record  # noqa: E402
from substrate.agents.testing.calculator import CALCULATOR  # noqa: E402

CI_SESSION_RECORDS = ("session", "daily")
OLD_STAMP = "0.4"
NEW_STAMP = "0.8"


def record_root(name: str) -> Path:
    return FIXTURES / "records" / name / "ci_mode.record"


def _fresh(name: str) -> Path:
    root = record_root(name)
    if root.exists():
        shutil.rmtree(root)
    root.parent.mkdir(parents=True, exist_ok=True)
    return root


async def generate() -> None:
    for name in CI_SESSION_RECORDS:
        await Runtime(_fresh(name)).run(ci_session_topology(tools=CALCULATOR))
    for lock in (FIXTURES / "records").rglob(".lock"):
        lock.unlink()
    print(f"wrote CI-mode records for {len(CI_SESSION_RECORDS)} topologies under {FIXTURES}")


def _base_copy(record: Path, base: str, into: Path) -> Path:
    rel = record.relative_to(REPO)
    listing = subprocess.run(
        ["git", "ls-tree", "-r", "--name-only", base, "--", str(rel)],
        cwd=REPO,
        check=True,
        capture_output=True,
        text=True,
    ).stdout.split()
    if not listing:
        raise SystemExit(f"{rel}: not present at {base}")
    for name in listing:
        data = subprocess.run(
            ["git", "show", f"{base}:{name}"], cwd=REPO, check=True, capture_output=True
        ).stdout
        target = into / Path(name).relative_to(rel)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    return into


def _check(
    old: list[dict[str, Any]], new: list[dict[str, Any]], old_root: Path, new_root: Path
) -> list[str]:
    problems: list[str] = []
    if len(old) != len(new):
        return [f"frame count {len(old)} -> {len(new)}"]
    for a, b in zip(old, new, strict=True):
        for key in ("seq", "kind", "schema"):
            if a.get(key) != b.get(key):
                problems.append(f"seq {a.get('seq')}: {key} {a.get(key)!r} -> {b.get(key)!r}")
        pa, pb = a.get("producer"), b.get("producer")
        if (pa or {}).get("kind") != (pb or {}).get("kind"):
            problems.append(f"seq {a.get('seq')}: producer kind moved")
    pa, pb = old[0]["payload"], new[0]["payload"]
    if old[0]["kind"] != RUN_STARTED:
        problems.append("seq 0 is not RunStarted")
        return problems
    for key in ("topology", "baseline"):
        if pa.get(key) != pb.get(key):
            problems.append(f"seq 0 {key} differs")
    config_a, config_b = dict(pa["config"]), dict(pb["config"])
    stamps = (config_a.pop("vocab_version", None), config_b.pop("vocab_version", None))
    if stamps != (OLD_STAMP, NEW_STAMP):
        problems.append(f"vocab_version {stamps[0]!r} -> {stamps[1]!r}")
    if config_a != config_b:
        problems.append("config differs beyond vocab_version")
    if set(pa) != set(pb):
        problems.append(f"seq 0 payload keys {sorted(pa)} -> {sorted(pb)}")
    diffs = all_divergences(new_root, old_root, {})
    if [(d.seq, d.field.split(".")[0]) for d in diffs] != [(0, "config")]:
        problems.append("comparator: " + repr([(d.seq, d.field) for d in diffs]))
    return problems


def compare(base: str) -> int:
    failed = 0
    with tempfile.TemporaryDirectory() as tmp:
        for name in CI_SESSION_RECORDS:
            new_root = record_root(name)
            old_root = _base_copy(new_root, base, Path(tmp) / name)
            old = list(read_record(old_root))
            new = list(read_record(new_root))
            problems = _check(old, new, old_root, new_root)
            print(
                f"{'FAIL' if problems else 'ok  '} {name}: {len(new)} frames"
                + "".join(f"\n      {p}" for p in problems)
            )
            failed += bool(problems)
    total = len(CI_SESSION_RECORDS)
    print(f"{total - failed} of {total} records differ only by the vocab_version stamp")
    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--compare-with", metavar="REV")
    base = parser.parse_args().compare_with
    if base is None:
        asyncio.run(generate())
        return 0
    return compare(base)


if __name__ == "__main__":
    sys.exit(main())
