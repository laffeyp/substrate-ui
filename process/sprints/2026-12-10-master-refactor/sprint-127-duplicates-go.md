---
id: 127
card: building blocks E4
status: split
pass_kind: functional
---

# Sprint 127 — building blocks E4

## scope

The plan's row, verbatim:

> **E4. Duplicates go.** Delete `topologies/r1_ensemble_declared/` (its tests retarget `examples/spec_references/ensemble.py`) and `best_of_n.seeder_factory`, `best_of_n.select_first_judge_factory` (no caller). Gate: `tests/kernel/test_typed_topology_365.py` on the retargeted import.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-duplicates-go -b card/duplicates-go modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/duplicates-go-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/duplicates-go/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Split 2026-12-11. The row retargets `r1_ensemble_declared`'s tests at `examples/spec_references/ensemble.py`, which E1 (stage 5) creates, and the shipped `r1_ensemble` differs in names and arguments, so that half waits for E1. The `best_of_n` half (two factories with no caller) is sprint 133.
