---
id: 36
status: pending
phase: 1
pass_kind: implementation
---

# Sprint 36 — the complexity check fails a baseline value that has gone stale high

## scope

`scripts/check_complexity.py` fails a function whose complexity rises above its baseline value, but passes one that has fallen below it. So a baseline value can stay high after a split, and the function can then grow back to the old value without the check noticing. Sprint 33 found this, and the 2026-12-09 deferred entry holds it until chain A's end. The check now fails any baselined function whose complexity differs from its value, higher or lower. The one entry that is stale today, `daemon/workspace/routes_write.py` `session_file_write` (18, measured 17), is lowered to 17. This is one of the two deferred items chain A's end closes.

## prerequisites

- 35 (batch A9 closed)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `scripts/check_complexity.py` (all of it), `tests/test_check_complexity.py` (all of it), `scripts/complexity_baseline.json`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. Run every command in the foreground. Do not run `npm run test:py`, which the Supervisor runs.

## what the Supervisor checked before this card

- `failures()` (line 138) appends a failure when `number > baseline[(path, name)]`. A lower number passes.
- The baseline holds 25 entries. Measured with the script's own `current_findings()`, exactly one is above its function's complexity: `session_file_write`, 18 against 17.
- `tests/test_check_complexity.py` line 90, `test_a_baselined_function_at_or_below_its_number_passes`, pins the old rule: a function at 11 against a baseline of 15 passes. The new rule fails that case, so the test changes with it. This is the one test this card changes, and the change is the behaviour change itself.
- `--prune` already lowers an entry to today's number. It also rewrites the whole file in sorted order, so this card lowers the one entry by hand.

## the one commit

- **`scripts/check_complexity.py`.**
  - In `failures()`, `number > baseline[(path, name)]` becomes `number != baseline[(path, name)]`. The message keeps its form, `path:line name complexity N (baseline M)`.
  - The docstring's second bullet becomes `  - a baselined function whose complexity differs from its number, higher or lower ("baseline M");`.
  - The docstring's paragraph on `--prune` gains one sentence at its end: `A lower number fails the check too, so a split that simplifies a function lowers its entry in the same change.`
- **`tests/test_check_complexity.py`.** `test_a_baselined_function_at_or_below_its_number_passes` becomes two tests:
  - `test_a_baselined_function_at_its_number_passes`: one entry at 12, found at 12; no failures.
  - `test_a_baselined_function_below_its_number_fails`: one entry at 15, found at 11 on line 30; the failures are `["a.py:30 other complexity 11 (baseline 15)"]`.
- **`scripts/complexity_baseline.json`.** `session_file_write`'s `complexity` goes from 18 to 17. The file is otherwise unchanged.

Tests: `tests/test_check_complexity.py`. Commit: `scripts/check_complexity.py: a baselined function below its number fails too; session_file_write's entry at 17`.

## the rules

- Nothing else in the script changes.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text.
- Write no comments beyond the docstring text this card gives.

## signal contract

### Emits

- none: a check script.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.

## artifact contract

### Files created

- none.

### Files modified

- `scripts/check_complexity.py`, `tests/test_check_complexity.py`, `scripts/complexity_baseline.json`

### Content assertions

- `grep -c 'number != baseline' scripts/check_complexity.py` prints 1.
- `git diff HEAD~1 -- scripts/complexity_baseline.json` shows one line changed, `18` to `17`.
- Before the baseline edit, the new check prints `daemon/workspace/routes_write.py:<line> session_file_write complexity 17 (baseline 18)` and exits 1. Report that line.

### Command exit codes

Run each command from the repository root before the commit, reading each exit code from the command itself.

- `git status --short` prints nothing before you start.
- These return 0:
  - `uv run --project ../substrate python scripts/check_complexity.py`
  - `uv run --project ../substrate ruff check .`
  - `uv run --project ../substrate ruff format --check .`
  - `uv run --project ../substrate python -m pytest tests/test_check_complexity.py -q -p no:cacheprovider`

## observation contract

The Supervisor runs `npm run test:py` after the sprint. The check runs in the commit hook, so the commit itself is the check's first run on the full repository.

### UI driving steps

- none.

### Expected log substrings

- the stale line above before the baseline edit; no output after it.

### Expected runtime signals

- none.

### Expected screenshot / visual state

- none.

## done criteria

The check fails a baselined function above or below its number. `session_file_write` sits at 17. Every command returns its expected code. The commit is on `origin/modular-refactor`, and no background process is left running at report time.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage the three files by name, commit, and push at once. Write no attribution line.
- Your final message is your report. It gives:
  - the commit's hash;
  - each command with its exit code and output tail;
  - the stale line the check printed;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one comparison, one test split in two, one baseline value.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract: none; a check script.
- [x] Artifact contract is gradable: a grep, a one-line diff, the stale line printed.
- [x] Observation contract present: the hook's own run, and the full suite by the Supervisor.
- [x] Sprint sweet spot: three files, one concept.
