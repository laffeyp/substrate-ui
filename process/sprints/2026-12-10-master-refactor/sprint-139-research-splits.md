---
id: 139
card: R3
status: closed
pass_kind: functional
---

# Sprint 139 — the research files over 500 lines split

## scope

Row R3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). R1 named `swebench.py` `research/swebench/harness.py`; split the files where they now are. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-research-splits -b card/research-splits modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/research-splits.json`), branch `card/research-splits-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/research-splits/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.

## close

Closed 2026-12-11. substrate `887ac36d`, substrate-ui `f0877c2d`: `research/swebench/harness.py` splits into `predictions.py`, `harness.py`, `oracles.py` and `batch_grade.py`; `suite.py` gives its arms to `arms.py`; `assay/report.py` gives its per-arm measures to `arm_measures.py`; `assay/coding_problems.py` becomes a package of a problem module and six families. 14 importers follow; nothing is re-exported. The bank is the same 71 problems in the same order; three stored cells files report byte-identical. Files over 500 lines fall from 29 to 25; the long-line total falls by one. 214 tests in the 22 importing files pass (4 skipped: no swebench package, no Docker tier); `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass on the merged pair. `_repair_and_grade_topology_from_payload` moved unchanged into `arms.py`; R4 deletes it.
