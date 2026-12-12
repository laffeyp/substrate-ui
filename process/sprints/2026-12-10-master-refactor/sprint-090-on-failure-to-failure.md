---
id: 90
card: building blocks B3
status: pending
pass_kind: functional
---

# Sprint 90 — building blocks B3

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B3. `on_failure` leaves `kernel/errors.py` for `failure.py`.** Move, with the comment at `errors.py:120` rewritten to name no model. Callers: `applications/best_of_n_verified.py:27`, `applications/research_sweep.py:41`, `coding_flow/__init__.py:40`. Gate: those topologies' tests; C3.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-on-failure-to-failure -b card/on-failure-to-failure modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-on-failure-to-failure`. Run `uv sync --extra dev` there once. Commit on `card/on-failure-to-failure` and push it (`git push -u origin card/on-failure-to-failure`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

the test files of the three callers' topologies (find them with `git grep -l` on the three module names under `tests/`), run with `uv run pytest <files> -q`. Then these checks from the plan's section 3, run from the worktree on the files this card writes or creates only (other files fail some of them until their own cards land):

**C3. No model vocabulary and no program vocabulary below the agent library:**

```sh
! grep -rnE 'ModelRequest|ModelResponse|ModelUsage|Responder|substrate-ui|server\.py|daemon|SessionRegistry|session_registry|tool_loop' \
    src/substrate --include='*.py' --exclude-dir=agents --exclude-dir=language
```



## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.
