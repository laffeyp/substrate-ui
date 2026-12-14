---
id: 176
card: test harness 2a T2A-9; 2b H2b-10; 2c T2c.6, T2c.8; 2d D10; 2e E5, E6, E7; 2f F3
status: closed
pass_kind: functional
---

# Sprint 176 — nine small gate defects, one commit each

## scope

Cards test harness 2a T2A-9; 2b H2b-10; 2c T2c.6, T2c.8; 2d D10; 2e E5, E6, E7; 2f F3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2a.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Each id's row is in the layer plan of its part (`...-test-harness-part-2a.md` to `-2f.md`). Run each changed gate once after its change.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-gate-small-defects -b card/gate-small-defects modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/gate-small-defects.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/gate-small-defects/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Nine cards: T2A-9, H2b-10, T2c.6, T2c.8, D10, E5, E6, E7 and F3. `transcript_spacing` failed before F3 because it scrolled by script and the transcript scrolled back; it now reveals the row by the wheel and passes with its tolerance unchanged. 448 comparisons of the old and new pitch and lightness code differ by at most 0.001. The harness library specs run in `npm test` and in CI. Checks pass on the merged tree.
