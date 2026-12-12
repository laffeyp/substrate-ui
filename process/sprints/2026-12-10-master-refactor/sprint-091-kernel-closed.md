---
id: 91
card: building blocks B4
status: closed
pass_kind: functional
---

# Sprint 91 — building blocks B4

## scope

The plan's row, verbatim (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md`, section 4):

> **B4. The kernel stops importing upward.** Move of three definitions. `kind_buffer` (`kernel/view.py:32-43`) to `views.py`; `Embedded` (`kernel/producer.py:64-103`) to `composition.py`, with an `EmbeddedShape` protocol in `kernel/protocols.py` (`export_map`, `start()`) that `Embedded` satisfies, so the lowering at `kernel/topology.py:164, 355-357` dispatches on the shape and imports nothing from `composition`; `quiescence` (`termination.py:76-87`) to `kernel/termination.py`, which `kernel/topology.py:310` then calls without a function-local import. The three `ignore_imports` rows go. Gate: C10; conformance checks 7 and 5.

This card does that and nothing else. Line numbers in the row date from the plan's full read; where the code has moved since, re-read the file, and if the code contradicts the row, stop and report it (master plan section 9 item 1).

## context_files

- The files the row names, each read in full before editing.
- The building-blocks plan, section 1 (the target) for the modules this card writes, and section 3 for the checks below.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-kernel-closed -b card/kernel-closed modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-kernel-closed`. Run `uv sync --extra dev` there once. Commit on `card/kernel-closed` and push it (`git push -u origin card/kernel-closed`). Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run substrate conformance`, checks 5 and 7 pass; `uv run lint-imports`. Then these checks from the plan's section 3, run from the worktree on the files this card writes or creates only (other files fail some of them until their own cards land):

**C10. The kernel imports nothing else in the package (master §7):**

```toml
[[tool.importlinter.contracts]]
name = "kernel is closed"
type = "forbidden"
source_modules = ["substrate.kernel"]
forbidden_modules = ["substrate.composition", "substrate.views", "substrate.termination",
  "substrate.joins", "substrate.predicates", "substrate.replay", "substrate.record_views",
  "substrate.failure", "substrate.home", "substrate.assay_format", "substrate.cli",
  "substrate.conformance", "substrate.language", "substrate.agents"]
allow_indirect_imports = false
```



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

Closed 2026-12-11 through sprint 110.
