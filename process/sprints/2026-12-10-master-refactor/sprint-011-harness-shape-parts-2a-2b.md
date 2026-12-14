---
id: 11
card: test harness 2a T2A-1, test harness 2b H2b-1
status: closed
pass_kind: tooling
---

# Sprint 11 — the shape checks of the harness's parts 2a and 2b

## scope

Sprint 1 wrote `scripts/check_harness_shape.py` (report mode) and `scripts/check_layer_plan_rows.py` for part 1 of the test harness plan. Parts 2a and 2b of that plan name more counts. This sprint adds them, in report mode, so later cards in those parts are graded against numbers that only fall.

- From `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2a.md`, section 4: checks 1 (rows, through `check_layer_plan_rows.py`), 3 (`substrate_boundary` in the harness), 4 (the four helper copies), 5 (retired words in file names) and 8 (the fixture's callers).
- From `PLAN-2026-12-10-master-refactor-test-harness-part-2b.md`, section 4: checks 1 to 6.

Each new count is one more `<name> <count>` line of `check_harness_shape.py`, listing files with `git ls-files`, and the script still exits 0 in every case.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `scripts/check_harness_shape.py` and `scripts/check_layer_plan_rows.py`, all of each
- section 4 of each of the two part plans named above

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push. Never use bare `git stash`. Commit messages carry no attribution.

## the commits

1. Part 2a's counts. Commit: `scripts/check_harness_shape.py: part 2a's counts, reported`.
2. Part 2b's counts. Commit: `scripts/check_harness_shape.py: part 2b's counts, reported`.

## the rules

- Write no comments of your own. Lines under 100 columns; ruff check and format pass on `scripts`.
- A count the plan states that the script does not reproduce is reported with the files behind it, not forced; the supervisor settles which is wrong.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

Run from `substrate-ui/`.

| Command | Exit | Output |
|---|---|---|
| `python3 scripts/check_layer_plan_rows.py process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-2a.txt process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2a.md` | 0 | `16 files 0 unmapped` |
| the same for part 2b's list and plan | 0 | `23 files 0 unmapped` |
| `python3 scripts/check_harness_shape.py` | 0 | the new lines with today's counts, beside each plan's stated count |
| `python3 scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` | 0 | |
| `ruff check scripts`, `ruff format --check scripts` (through `uv run --project ../substrate`) | 0 | |

## signal report

In your final message: each commit's hash; each command's exit code and output; every count that differs from its plan, with its files.

## close

Closed 2026-12-10 by the supervisor. Commits `b4b88aaa`, `83780a83`. Re-run by the supervisor: parts 2a and 2b map every file (16 and 23); `check_harness_shape.py` prints 24 counts and exits 0; the checkers exit 0. Seven counts differ from the plans' hand counts; each difference is the plan's, with the files the builder named, and the measured counts are the baseline later cards are graded against. For the card that renames the retired words (test harness 2a T2A-4): the plan's pattern `lens|fold|characterization` also matches `folder`, so the check should match the words, not the letters. Builder: Sonnet, high effort; no fault.
