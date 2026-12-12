---
id: 114
card: building blocks B15
status: closed
pass_kind: functional
---

# Sprint 114 — building blocks B15

## scope

The plan's row, verbatim (building-blocks plan, section 4):

> **B15. One name per noun.** Rewrite of names only. `kernel/predicate.py` merges into `kernel/trigger.py`. The `Producer` and `View` Protocols (`protocols.py:23-46, 68-84`) become `ProducerShape` and `ViewShape`; the `Predicate` re-export (`trigger.py:223`) goes; `composition.py`'s docstring says it provides an inner run inside a Producer, as against a sibling record linked by a parent pointer. Spec: `GLOSSARY-2026-12-10-kernel-nouns.md`. Gate: `uv run pyright src/substrate`; C8 after B16.

Sprint 104 (B12) merged first. The Shape names B4 introduced (`ProducerShape`, `ViewShape`, `EmbeddedShape`) already exist; check them against the glossary `process/planning/2026-12-10-what-substrate-ui-is/GLOSSARY-2026-12-10-kernel-nouns.md` and keep them. Line numbers in the row date from the plan's full read; the files have moved since (B1 to B14 merged), so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

`uv run pyright src/substrate` if pyright is installed, else `uv run mypy --strict src/substrate`; `uv run lint-imports`; every test file that imports a module this card changes, directly; `uv run pytest tests/test_substrate_ui_boundary_contract.py -q`, its counts kept true; `uv run substrate conformance --no-perf`.

## where to work

substrate: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-one-name-per-noun -b card/one-name-per-noun modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`, or the gates the row names), make a substrate-ui branch `card/one-name-per-noun-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Push both; merge neither; if a push is refused, leave the branches committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the existing rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add a row only for a new module; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports carries no leading underscore. One or two import lines added to an oversized file are fine. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line.

## close

Closed 2026-12-11. Commit `26782151`: `kernel/predicate.py` merges into `kernel/trigger.py`, its re-export gone; the `Producer` and `View` Protocols become `ProducerShape` and `ViewShape`, callers follow; `composition.py`'s docstring names an inner run inside a Producer as against a sibling record. `mypy --strict`, three import contracts, conformance and the boundary contract (119) pass; 2,021 tests pass, the one failure a live-model test that fails the same on the base. Registry rows edited in place. Checks pass on the merged tree.
