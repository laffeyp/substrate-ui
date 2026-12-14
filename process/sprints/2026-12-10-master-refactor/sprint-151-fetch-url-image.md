---
id: 151
card: A19
status: closed
pass_kind: functional
---

# Sprint 151 — fetch_url_image works

## scope

Row A19 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-agent-library.md` (substrate-ui), read in full with its gates; the row is the card. Line numbers in the row are from 2026-12-10; find the code by name, because stage 4 has moved files since (A2, A3, A4, A9, R1 and sprint 134 have merged; the model adapters are under `substrate/agents/`, the research under substrate's top-level `research/`). A defect card: write the failing test first. The image tools are in `substrate/agents/tools/image_tools.py` (A6). Two other builders run at the same time, on `agents/command_line/` and on the research scripts; the three share no file. Edit the home-registry rows (`substrate/process/WORKING_AGREEMENT.md`) the change touches; no row may name a path that is gone. Nothing exists twice: no re-export, no shim left behind. No new comments.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-fetch-url-image -b card/fetch-url-image modular-refactor`; `uv sync --extra dev`. If substrate-ui must change (`substrate_boundary.py`, a baseline entry under `scripts/baselines/entries/fetch-url-image.json`), branch `card/fetch-url-image-ui` the same way, `node_modules` symlinked, commits with `PYTHONPATH` at the substrate branch's `src`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/fetch-url-image/`. Push; merge nothing. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The row's gates; the test files that import a module this card changes directly; `uv run mypy --strict src/substrate`; `uv run lint-imports`; `uv run ruff check .`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` and `check_e501_list.py` with this branch as their `../substrate`. If substrate-ui changes, also `npx tsx scripts/smallest_test_set.ts --base <commit before the card> --run` there. Nothing exists twice; baselines only shrink. Nothing else; never the full suite.

## signal report

Commit hashes; each command's exit code and last line; the test files run.


## close

Closed 2026-12-11. Commits `47f4a775`, `ca82b965`. Cause: `fetch_url_image` in `agents/tools/image_tools.py` called `read_image(root, ReadImage(tmp))` without its tool context, so every call raised "no active run record". Fix: it passes `ctx`. Test written first and seen failing: `test_fetch_url_image_in_a_run_stores_the_capture` (a stubbed Chrome writes a PNG; the real `sips` and blob store keep an 8 by 6 capture). The two files that import `image_tools` pass (196); `mypy --strict`, three import contracts, ruff and the size, name, private-import and E501 checks pass. Checks pass on the merged tree.
