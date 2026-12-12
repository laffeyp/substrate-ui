---
id: 147
card: A7
status: closed
pass_kind: functional
---

# Sprint 147 — FULL_SUITE goes; callers build file_and_shell_suite

## scope

Row A7 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). Sprint 141 (A6) created `agents/tools/suite.py` with `file_and_shell_suite(root, *, owner, tasks, environment_exclusions)`; `substrate/tools/tools.py` still holds `full_suite` and `FULL_SUITE` (ended by this card, disposition 5 item 7). Sprint 144 (A8) moved the calculator to `examples/tool_loop/calculator.py`. After this card neither `full_suite` nor `FULL_SUITE` exists anywhere; every caller, in both repositories, builds the suite it needs with `root` given. A card that moves or changes a committed record runs `test_record_read_model_457.py`, `test_golden_master_18_360.py` and `test_topology_pressure.py`. Another builder fixes two live-model tests in `tests/topologies/tool_loop/test_realmodel_*` and the delegate tool at the same time; if your change must touch those files, say so in your report. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-full-suite-goes -b card/full-suite-goes modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/full-suite-goes.json`), branch `card/full-suite-goes-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/full-suite-goes/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `dd4133a9`, substrate-ui `210ddddb`: `full_suite` and `FULL_SUITE` are gone; every caller in both repositories builds `file_and_shell_suite(root, owner=, tasks=, environment_exclusions=)`, with `SUBSTRATE_LAUNCH_VARS` public in `substrate.tools` until stage 5. The row gates and the files that import the changed modules pass (260, 290); `smallest_test_set.ts` ran 64 substrate-ui tests, all passing; `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. On the merge: `tests/test_assay_report_route.py` (sprint 135) imported `substrate.assay_format` past the boundary, which `test_substrate_import_boundary.py` caught; the boundary now exports `ReportFile` and `write_report`, substrate's boundary list carries the four assay report names (123), and the test passes. Sprint 146's new prompt line was over 100 columns and now fits. The landing scripts run `check_e501_list.py`.
