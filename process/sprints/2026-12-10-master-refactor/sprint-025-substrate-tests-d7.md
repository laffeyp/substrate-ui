---
id: 25
card: substrate tests 2-D7
status: closed
pass_kind: functional
---

# Sprint 025 — Temporary folders outside tmp_path

## scope

`tempfile.mkdtemp()` is used in `tests/topologies/swebench_solver/test_swebench_applier.py` (about 20), `test_swebench_repair.py` (about 33), `test_swebench_repair_topology_dual_mode.py` (about 34), `test_swebench_solver.py` (about 22) and `tests/topologies/test_code_evolution.py` (about 116). Each fixture takes `tmp_path` instead.

This is card 2-D7 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (in substrate-ui). Line numbers are from when the plan was written; read the file and find the code.

## files

`tests/topologies/swebench_solver/test_swebench_applier.py`, `tests/topologies/swebench_solver/test_swebench_repair.py`, `tests/topologies/swebench_solver/test_swebench_repair_topology_dual_mode.py`, `tests/topologies/swebench_solver/test_swebench_solver.py`, `tests/topologies/test_code_evolution.py`, in the substrate repository. No other file, except a product module a check in this card shows to be wrong (card D1 only).

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-st-d7 -b card/st-d7 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-st-d7` only. Commit on `card/st-d7` and push it (`git push -u origin card/st-d7`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

Only the card's own files: `uv run pytest tests/topologies/swebench_solver/test_swebench_applier.py tests/topologies/swebench_solver/test_swebench_repair.py tests/topologies/swebench_solver/test_swebench_repair_topology_dual_mode.py tests/topologies/swebench_solver/test_swebench_solver.py tests/topologies/test_code_evolution.py -q`. Run nothing else: no other test file, no whole-suite run, no gate.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The five files pass, and none calls `mkdtemp`.

## signal report

In your final message: each commit's hash, and the test command's exit code and pass count at each commit.

## close

Closed 2026-12-10, merged into substrate `modular-refactor` as `f8ef64ef`. Commit `e7d9e538`: the five fixtures take `tmp_path`; no `mkdtemp` remains. 33 passed.
