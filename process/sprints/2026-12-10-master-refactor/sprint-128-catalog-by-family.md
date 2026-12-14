---
id: 128
card: building blocks L1
status: closed
pass_kind: functional
---

# Sprint 128 — building blocks L1

## scope

The plan's row, verbatim:

> **L1. `language/catalog.py` splits by family.** Move. Gate: the generated `web/vocabulary/language_measures.gen.ts` (moved from `web/vm/` by controller card 1, stage 2) is byte-identical; C5.

This card does that and nothing else. Stage 3 has merged (the kernel split and closed, `record_views/`, `agents/model_call.py`, the public API in `substrate/__init__.py`); line numbers in the row date from before it, so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## the tests to run

The gates the row names, and the test files of the code this card changes: the ones that import a changed module directly. Name them in the signal report. Run no other test. Never run the full suite or every gate; that happens once, at the stage's end. Also `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-catalog-by-family -b card/catalog-by-family modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`), make `card/catalog-by-family-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Write logs and lists to `/private/tmp/claude-501/s/562307510800/scratchpad/catalog-by-family/`, a folder of this card's own. Push both; merge neither; if a push is refused, leave it committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add rows only for new modules; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports has no leading underscore. One or two import lines added to an already-oversized file are fine; anything more is reported, not squeezed. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour. No background job left running when you finish.

## signal report

Each commit hash; each command's exit code and last line; the test files run; the registry rows.

## close

Closed 2026-12-11. substrate `e7547f0d`, substrate-ui `014bfe8d`: `language/catalog.py` became `language/catalog/`: `__init__.py` (assembles `CATALOG`, holds `RELATION_LANES` and `LSM_MIN_WORDS`), `measure.py` (`Group`, `Family`, `Measure`, `measure_entry`; a fifth module the plan did not list, which breaks the import cycle the four-module layout makes), `form.py`, `lexicon.py`, `relation.py`. `language_measures.gen.ts` renders byte-identical; the catalog test passes; `mypy --strict`, three import contracts and ruff pass. The E501 exemption for `catalog.py` moved to the three family files with the same 32 long lines; the size baseline entry for `catalog.py` is gone. Checks pass on the merged tree.
