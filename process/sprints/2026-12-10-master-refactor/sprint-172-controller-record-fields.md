---
id: 172
card: controller 4
status: closed
pass_kind: functional
---

# Sprint 172 — one owner for each per-record field

## scope

Cards controller 4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Cards 5 to 8 are already fixed (`web/controller/__tests__/reattach.spec.ts` holds them); their specs stay green. Leave `web/app/` and `web/surface/` alone except an import line. Gates: `golden_master.ts --compare`, `turn_ack_after_attach`, `delegate_pane`, `resume_ended_session`.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-controller-record-fields -b card/controller-record-fields modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/controller-record-fields.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/controller-record-fields/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Card 4: `RecordView`, `Follower` and `FrameBatch` hold the per-record fields, one owner each; the functions stayed where they were (`e54284ab`, registry `a6a24a20`). Unit specs 384 passed; `gate:drawing-free`, `turn_ack_after_attach`, `delegate_pane` and `resume_ended_session` passed on the branch. Checks pass on the merged tree; golden master passes with its records unchanged.
