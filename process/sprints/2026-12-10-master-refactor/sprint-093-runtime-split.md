---
id: 93
card: building blocks B11
status: pending
pass_kind: functional
---

# Sprint 93 — building blocks B11

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B11. `kernel/runtime.py` under 500 lines.** Move. `_manifest` (537-624) to `run_manifest.py`; the finalisation paths (393-449, 632-694) to `run_finalisation.py`, whose functions return the decision and payload for the Runtime to write; `_bootstrap` and `_resume_bootstrap` (452-535) to `run_start.py`, which returns the restored sequence, counts and `run_id` for the Bus and Runtime to write; `append_at_rest` (801-888) to `external_event.py`; `RunResult` and `current_record_root` (84-125) to `run_result.py`. The card does not close until `check_file_size.py` passes on `runtime.py`. Comments naming the daemon, `SessionRegistry`, `runs/hold.py` and `tool_loop` (146-150, 700-713, 716-718) are rewritten to state the contract only. Gate: conformance checks 5, 9, 14, 16; C3; C5.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-runtime-split -b card/runtime-split modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-runtime-split`. Run `uv sync --extra dev` there once. Commit on `card/runtime-split` and push it (`git push -u origin card/runtime-split`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate conformance`, checks 5, 9, 14 and 16 pass. Then these checks from the plan's section 3, run from the worktree on the files this card writes or creates only (other files fail some of them until their own cards land):

**C3. No model vocabulary and no program vocabulary below the agent library:**

```sh
! grep -rnE 'ModelRequest|ModelResponse|ModelUsage|Responder|substrate-ui|server\.py|daemon|SessionRegistry|session_registry|tool_loop' \
    src/substrate --include='*.py' --exclude-dir=agents --exclude-dir=language
```

**C5. Size, width, names:**

```sh
uv run python ../substrate-ui/scripts/check_file_size.py src/substrate examples research
uv run ruff check --select E501 src/substrate examples research
! find src/substrate examples research -name '*.py' | grep -E '(^|[/_])(exec|repro|perf|cfg|util|stats)(\.py|_|/|$)|/_common\.py$'
```

Two abbreviations are kept as terms, because each is the name its reader uses: `cli` (the package of command-line verbs) and `ci` (continuous integration, in `ci_configurations.py` and `ci_configuration.py`). `check_names.py` takes them from an accepted-terms list, not by omission from this grep.

Of C5, run the `ruff` width check and the name `find` on this card's files; the supervisor runs the size check (`check_file_size.py`) on the merged tree, because it reads the main checkout, not a card worktree. Nothing else.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.
