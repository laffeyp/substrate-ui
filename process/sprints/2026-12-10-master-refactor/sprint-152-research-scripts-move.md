---
id: 152
card: R6
status: closed
pass_kind: functional
---

# Sprint 152 — the research scripts leave scripts/

## scope

Row R6 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). R1, R3 and R4 have merged: the research is in substrate's top-level `research/`. A move: each script keeps its behaviour, its imports are rewritten, and its tests and docs follow in the same commit. Two other builders run at the same time, on `agents/command_line/` and `agents/tools/image_tools.py`; the three share no file. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-research-scripts-move -b card/research-scripts-move modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/research-scripts-move.json`), branch `card/research-scripts-move-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/research-scripts-move/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. substrate `abcc5f12`, `e71ea3bc`; substrate-ui `efb08279`, `59a95bfe`: the 17 research scripts move by `git mv` to `research/scripts/`, importing `substrate` by public name; the three tests that read the runner by path follow. The agency scorer moved early to `research/assay/agency.py`, because the moved script needs it and C11 bars `substrate.topologies` from the research (A23 has nothing left to move there). The first build raised two files' long-line baselines for longer usage lines and left three comments pointing at gone paths; both were sent back: the lines fit, the comments name `research/scripts/`, and the long-line total fell from 1875 to 1873. The confirmatory runner's report on a stored cells file is byte-identical before and after. The importing tests pass (67, 35, and 45 with the tool-loop topology on the merge); `smallest_test_set.ts` picks nothing; `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. `assay_swebench_confirmatory.py` holds 520 lines, its old baseline.
