---
id: 108
card: building blocks B1, rebased onto the merged stage-3 cards
status: closed
pass_kind: functional
---

# Sprint 108 — B1 rebased: the constants split on top of B2, B3, B8, B13, B14a and R6's split

## scope

Branch `card/kernel-constants-split` (commit `715e9ed1`, sprint 88) splits `kernel/constants.py` into `constants.py`, `kinds.py`, `names.py` and `home.py` and repoints 85 importers. It was cut before sprints 89 (B2: `kernel/event.py` into `lifecycle.py` and `envelope.py`), 90 (B3), 92 (B8), 94 (B13: `conformance.py` into `result.py`, `report.py`, `run_checks.py`, `record_checks.py`), 95 (B14a) and 107 merged. Merging it into `modular-refactor` conflicts in 15 files. Rebase it so both sides' moves hold: every import of a name B1 moved points at `kinds`, `names` or `home`; every import of a name B2 moved points at `lifecycle` or `envelope`; B1's edits to the deleted `conformance/conformance.py` land in the four conformance modules that now hold that code. No code changes beyond import lines and the docstring references sprint 88 already made.

Then substrate-ui follows in a branch of its own: `substrate_boundary.py` imports `LIFECYCLE_KINDS`, `PRODUCER_CANCELLED`, `PRODUCER_STARTED`, `RUN_FINALISED`, `RUN_STARTED`, `TRIGGER_FIRED`, `RunStatus`, `ViewName` and `substrate_home` from `substrate.kernel.constants` (near lines 48 and 153-161); repoint each to where B1 put it. Grep substrate-ui's tracked Python for any other `substrate.kernel.constants` import and repoint it too.

## where to work

substrate: in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-kernel-constants-split` (the existing worktree), `git fetch`, `git rebase origin/modular-refactor`, resolve, `uv sync --extra dev`, push with `git push -f origin card/kernel-constants-split`.
substrate-ui: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-boundary-follows-constants -b card/boundary-follows-constants modular-refactor`; work there; push the branch.
Do not merge either. Never `--no-verify`, never bare `git stash`. If the commit hook fails, fix what it names. Commit messages carry no attribution.

## the tests to run

- substrate: `uv run pytest tests/kernel tests/conformance tests/assay tests/cli -q`; `uv run substrate conformance --no-perf`; `uv run lint-imports`. Report each last line. Tests that need a live model (`test_realmodel_*`) are not run.
- substrate-ui, run with the rebased substrate branch checked out in the substrate worktree it uses (`uv run --project ../card-kernel-constants-split python -c "import substrate_boundary"` exits 0).

## the rules

- Import lines and docstring references only. Full-word names. Stop within an hour.

## signal report

Both commit hashes; each command's exit code and last line.

## close

Closed 2026-12-11. substrate `272d2123`: `kernel/constants.py` into `constants.py` (the limits), `kinds.py` (the kind vocabulary), `names.py` (the naming rule) and `home.py` (`substrate_home`), with every importer repointed on top of B2, B3, B8, B13, B14a and the confirmatory split. substrate-ui `1f1e8fba`: `substrate_boundary.py` imports from the new homes. On the merged tree: `mypy --strict` and the import contracts pass; 317 kernel, conformance and command-line tests pass; the boundary imports; the size, name and private-import checks pass. Registry rows in `substrate/process/WORKING_AGREEMENT.md`.
