---
id: 180
card: substrate tests 1-M1, 2-R5
status: closed
pass_kind: functional
---

# Sprint 180 — the building-block tests sit under their final names, and the last mixed test files split by subject

## scope

Cards substrate tests 1-M1, 2-R5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

2-R5's row and its section 2 line ranges are in `...-substrate-tests-part-2.md`. 1-M1 is pure renames and moves from part 1's section 2 for `kernel/`, `library/`, `record/`, `conformance/` and `command_line/`; sprint 177 renamed many already, so do only what is left. For 2-R5, many agent-library halves landed in stage 4: list the 17 files, say which are already split, and split the rest. A half whose home is `substrate-ui/tests/orchestration/`, `substrate-ui/tests/daemon/` or `substrate/examples/tests/` has no home until stage 5: separate it into its own file beside its source, under its final base name, so the later move is a pure rename. No assertion changes. Compare `pytest --collect-only -q` before and after: the list of test functions must be identical. Baselines and registry rows that name a moved file follow in the same commit.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-substrate-tests-homes -b card/substrate-tests-homes modular-refactor`, then `uv sync --extra dev` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/substrate-tests-homes.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/substrate-tests-homes/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The test files this card writes, moves or splits, by path, before and after: the same test ids or a named map from old to new; `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. 1-M1: 23 renames and moves (`3fdbf347`). 2-R5: seven files split by subject, the rest split before (`376fcb07`). The list of 2,630 tests is the same before and after. `test_bundled_topologies.py` is 2-R2 and D10, stage 5, not this card. Halves whose home is stage 5 stand beside their source under their final names. Checks pass on the merged tree.
