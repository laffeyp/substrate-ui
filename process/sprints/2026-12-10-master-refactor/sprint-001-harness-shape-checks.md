---
id: 1
card: test harness 1 T1
status: closed
pass_kind: tooling
---

# Sprint 1 — the test harness's shape checks, in report mode

## scope

Two scripts that report the test harness's shape today, so later cards can be graded against a number that only falls:

- `scripts/check_layer_plan_rows.py`: every file in a reading list has a row in its layer plan.
- `scripts/check_harness_shape.py`: flows outside `harness/flows/`, copies of shared helpers, and readers of page globals outside one module.

Both report and exit 0 (report mode). Neither changes any other file. This is card T1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`, section 3 checks 1, 3, 4 and 6.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`, section 3 ("The checks that hold the target") only

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit.

## the commits, in this order

1. **`scripts/check_layer_plan_rows.py`.** Arguments: a reading list (`process/planning/2026-12-10-master-refactor/coverage/reading/part-*.txt`) and a layer plan (`process/planning/2026-12-10-master-refactor/layers/PLAN-*.md`). For each path in the list (one per line, each beginning `substrate-ui/` or `substrate/`), the plan must hold the text `` | `<path>` | ``. It prints `<N> files <M> unmapped` and then each unmapped path. It exits 1 when any is unmapped, 0 otherwise. Commit: `scripts/check_layer_plan_rows.py: every file of a reading list has a row in its layer plan`.
2. **`scripts/check_harness_shape.py`.** Run from `substrate-ui/`. It lists files with `git ls-files harness`, never by walking the folder. It prints one line per count, `<name> <count>`, for:
   - `flows_outside_flows`: files under `harness/` containing `export const flow`, not under `harness/flows/`;
   - `repository_helper_copies`: `.ts` files under `harness/` containing `"init", "-q"`, not `harness/library/scratch_repository.ts`;
   - `until_copies`: files under `harness/` containing `async function until`;
   - `record_reader_copies`: files under `harness/` containing `startsWith("events-")`;
   - `invariant_reader_copies`: files under `harness/` matching `function (breaksOf|judgeBreaks)`, not under `harness/library/`;
   - `packaged_check_copies`: files under `harness/` containing `APP_BOOTED packaged`;
   - `statistics_copies`: files under `harness/` matching `^\s*(const|async function) (median|p90|nearest|slope)\b`, not `harness/library/statistics.ts`;
   - `page_global_readers`: files under `harness/` matching `__vmTape|__substrateEditor|__substrateFind|__substrateStream|__routeDeadlines|__windowLinkObserver`, not `harness/library/window_reading.ts`.

   With `--part <reading list>` it counts only the files in that list (strip the leading `substrate-ui/`). It exits 0 in every case (report mode). Commit: `scripts/check_harness_shape.py: the test harness's shape, reported`.

## the rules

- Python 3.12, standard library only. Each file opens with the two SPDX lines every Python file in `scripts/` carries, then a one-line module docstring.
- Write no comments of your own.
- Every line is under 100 columns; `uv run --project ../substrate ruff check scripts` and `uv run --project ../substrate ruff format --check scripts` pass.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none. The scripts are tooling and emit no vocabulary tag.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created

- `scripts/check_layer_plan_rows.py`
- `scripts/check_harness_shape.py`

### Content assertions

- `check_harness_shape.py` calls `git ls-files`.
- Neither file contains a `#` comment line besides its two SPDX lines.

### Command exit codes

Run from `substrate-ui/`. Report each command's output beside its expected value.

| Command | Exit | Output |
|---|---|---|
| `python3 scripts/check_layer_plan_rows.py process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-1.txt process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` | 0 | `107 files 0 unmapped` |
| `python3 scripts/check_harness_shape.py --part process/planning/2026-12-10-master-refactor/coverage/reading/part-test-harness-1.txt` | 0 | `flows_outside_flows 9`, `page_global_readers 14` (section 3 checks 3 and 6); the other counts printed and reported |
| `python3 scripts/check_harness_shape.py` | 0 | `flows_outside_flows 14`, `repository_helper_copies 39`, `record_reader_copies 16`, `invariant_reader_copies 7`, `packaged_check_copies 37`, `statistics_copies 5` (section 3 check 4) |
| `uv run --project ../substrate ruff check scripts` | 0 | |
| `uv run --project ../substrate ruff format --check scripts` | 0 | |

A count that differs from the plan's is reported with the files behind it, not forced to match; the supervisor settles whether the plan or the script is wrong.

## signal report

Write the report in your final message: each commit's hash, each command's exit code and output, and any count that differs from the plan's, with its files.

## close

Closed 2026-12-10 by the supervisor. Commits `44b16788`, `699fa99c`. Every command re-run by the supervisor: `107 files 0 unmapped`, exit 0; ruff check and format pass; each script holds only its two SPDX comment lines. The full-harness row of the command table above mixed scopes: 39, 16 and 37 are this part's counts, and the whole harness holds 50, 18 and 43, as section 3 check 4 of the layer plan says. The plan's statistics count (5) and page-global count (14) were wrong; its own commands give 6 and 18 over `harness`, 4 and 15 over part 1, and the layer plan now records those. Signal contract: no tag, as declared.
