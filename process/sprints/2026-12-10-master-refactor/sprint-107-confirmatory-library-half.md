---
id: 107
card: building blocks R6, the library half of assay_swebench_confirmatory.py (brought forward)
status: closed
pass_kind: functional
---

# Sprint 107 — the confirmatory runner's library half goes to research/swebench/confirmatory.py

## scope

`substrate/scripts/assay_swebench_confirmatory.py` is 851 lines at 100 columns. The building-blocks plan's mapping row (section 2a, line 304) splits it: the classifier `_classify_cell_error`, `_reason_from_detail`, the row shape `_row` and `_shape_row`, the arm builder `_build_arms_for_mode` and the cases sidecar (today near lines 111-163 and 227-517) go to `substrate/research/swebench/confirmatory.py`; the environment, pre-pull, pre-flight, `_run` and `main` stay in the script. This card does that half now, ahead of R6, because sprint 95 (B14a) cannot land while the script sits over its size baseline. The script stays at `scripts/` (R6 moves it to `research/scripts/` in stage 4), so the watchdog's and the smoke script's references to its path do not change. Names moved into a module another file imports drop their leading underscore (the plan's private-import check: no module imports another's `_` name). The three tests that import `scripts.assay_swebench_confirmatory` (`tests/assay/test_confirmatory_runner_exception_scope.py:89, 108`, `tests/assay/test_log_projection_oracle_producer_failed.py` near line 163, and the third the row names) import from `research.swebench.confirmatory` for what moved. Create `research/__init__.py` and `research/swebench/__init__.py` only if the import needs them, each holding only the SPDX header.

Built on `modular-refactor` before sprint 95, so the imports stay those of today; sprint 95 rebases on this.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-confirmatory-library -b card/confirmatory-library modular-refactor`; work there; `uv sync --extra dev` once. Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

- The three tests that import the moved code, with `uv run pytest <files> -q`.
- `uv run python scripts/assay_swebench_confirmatory.py report <one of process/runs/assays/*/cells.jsonl>` prints the same report before and after (if `report` takes another argument form, use the script's own `--help`). Report a hash of both outputs.
- `uv run ruff check --select E501` on the two files.

## the home registry (master plan section 9 item 4)

Report a row for `research/swebench/confirmatory.py` and for the script: path, noun, the one decision it hides, the state it writes.

## the rules

- A move moves code verbatim; callers follow in the same commit. Moved code keeps comments that state what it does; write no new comments.
- Nothing is trimmed or wrapped to lower a count. Stop within an hour.

## signal report

The commit hash; each command's exit code and last line; the registry rows.

## close

Closed 2026-12-11. Commit `2e17e805` with a rename follow-up (`msg` and `params` became `message` and `parameters`). `research/swebench/confirmatory.py` holds `classify_cell_error`, `shape_row`, `build_arms_for_mode` and `write_cases_sidecar` (public, because the script imports them), taking as parameters what they once read from script globals. The script falls from 851 to 522 lines; its size baseline falls with it. The report on a stored cells file is byte-identical (sha256 `d01a0ada...`). The two tests that import the moved code now run where they skipped before; 11 pass. Recorded: the script inserts the repository root on `sys.path`, because `research/` is not installed; R6 or the packaging replaces that. `pyproject.toml` lets `research/**` use `assert`, as `scripts/**` does. Registry: `research/swebench/confirmatory.py`, the confirmatory run's wire shapes, hides how a cell exception, verdict and mode become a reason, a row and an arm set, and writes the cases sidecar; the script, the confirmatory runner process, hides the sweep's environment, pre-pull, pre-flight and resume rules, and writes the cells, meta and per-cell records. Checks pass on the merged tree.
