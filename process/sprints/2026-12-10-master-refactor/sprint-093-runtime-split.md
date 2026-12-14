---
id: 93
card: building blocks B11
status: closed
pass_kind: functional
---

# Sprint 93 — building blocks B11

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B11. `kernel/runtime.py` under 500 lines.** Move. `_manifest` (537-624) to `run_manifest.py`; the finalisation paths (393-449, 632-694) to `run_finalisation.py`, whose functions return the decision and payload for the Runtime to write; `_bootstrap` and `_resume_bootstrap` (452-535) to `run_start.py`, which returns the restored sequence, counts and `run_id` for the Bus and Runtime to write; `append_at_rest` (801-888) to `external_event.py`; `RunResult` and `current_record_root` (84-125) to `run_result.py`. The card does not close until `check_file_size.py` passes on `runtime.py`. Comments naming the daemon, `SessionRegistry`, `runs/hold.py` and `tool_loop` (146-150, 700-713, 716-718) are rewritten to state the contract only. Gate: conformance checks 5, 9, 14, 16; C3; C5.

This card does the pure moves of that row and nothing else: `_manifest` to `run_manifest.py`; `RunResult` and `current_record_root` to `run_result.py`; `append_at_rest` to `external_event.py`; and the rewrite of the comments that name the daemon, `SessionRegistry`, `runs/hold.py` and `tool_loop` to state the contract only. The finalisation paths and the two bootstraps change shape (their functions return a decision for the Runtime to write), which is a rewrite under the plan's principle 4, so they are sprint 100, not this card. `runtime.py` may stay over 500 lines after this card; sprint 100 finishes the split. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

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

Of C5, run the `ruff` width check and the name `find` on this card's files; the supervisor runs the size check (`check_file_size.py`) on the merged tree, because it reads the main checkout, not a card worktree.

Also run every test file that imports a module this card changes or creates, directly (master plan section 9 item 5): find them with `git grep -lE "(from|import) substrate\.<module path>" tests/` for each module, and run them together with `uv run pytest <files> -q`. Report the list.

## the home registry (master plan section 9 item 4)

The card does not close until each module it creates or changes has a row: its path, the noun it carries, the one decision it hides, and the state it writes (principle 3). Report the rows in the signal report; the supervisor writes them into `substrate-ui/WORKING_AGREEMENT.md`'s home registry when the card merges. A module that hides no decision of its own and writes no state is reported as such: under principle 3 it belongs in its caller, and the report says so instead of keeping it.

## the rules

- A move moves code verbatim; callers and imports follow in the same commit. Moved code keeps comments that state what it does. Write no new comments, except where the row tells you to rewrite one.
- Nothing is trimmed, wrapped or moved to lower a line count. No line count is a goal.
- A failing test is fixed, never skipped or marked.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code and its last line.

## close

Closed 2026-12-11. Commit `09a8d7cd` merged onto the tip: `run_manifest.py`, `run_result.py` and `external_event.py` leave `runtime.py`; the comments naming the daemon and the program state the contract only. The merge pointed the three modules at B1, B2 and B7's homes, made `CURRENT_RUNTIME` public (other modules import it), and spelled out two names. substrate-ui's boundary imports `RecordNotAtRestError` from `external_event`; `session/registry.py` takes 1 import line (2218 to 2219). Conformance passes (checks 5, 9, 14 and 16 among them); 477 kernel, conformance and record tests, 484 session and tool-loop tests, and 215 command-line and boundary tests pass; `mypy --strict`, three import contracts and the size, name and private-import checks pass. Sprint 100 finishes `runtime.py`.
