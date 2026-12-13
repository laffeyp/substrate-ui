---
id: 190
card: controller 9, 11, 12, 13
status: closed
pass_kind: functional
---

# Sprint 190 — one minter of local row numbers, one reset, one interface per job, and the echo owned by the input

## scope

Cards controller 9, 11, 12, 13 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-controller.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

In that order, one commit or more each, a card finished and pushed before the next begins. If the time runs out, stop at a finished card and say which are left. These are rewrites: for each defect or changed behaviour a spec fails first. Sprint 172 put the per-record fields in `RecordView`, `Follower` and `FrameBatch`, and left the six clears inline in `Attach.resetRecord` for card 11. Sprint 187 added one read in flight to `run_listing.ts`: keep it. `web/controller/index.ts` exports `SlashCatalogEntry` for `web/surface/`: keep it, and remove no export a file outside the controller imports. Other builders are moving files in `web/app/`, `web/views/` and `web/editor/`: change nothing there beyond a name the card itself renames. Every new module gets its registry row in the same commit. After each card: `golden_master.ts --compare` after a build, `turn_ack_after_attach`, `delegate_pane`, `resume_ended_session` and `gate:drawing-free`, each alone; after card 13 also `sent_message_chips` and `editor_save_on_send`.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-controller-owners -b card/controller-owners modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/controller-owners.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/controller-owners/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Cards 9 (`8dc3ff1a` red, `5aae8e95`) and 11 (`8f8f8298` characterization, `508efa95`). `RecordView.localSeq()` is the one source of local row numbers, and a row drawn before an envelope names it in `before`. Each owner of per-record state resets and empties itself, `RunController.resetRun` joins them, and `EMPTY_SNAPSHOT` is gone. The version counters rise on every reset (`reset_run.spec`). `Attach` stays in `attach.ts` until cards 15 and 21. Cards 12 and 13 were not started and go to another sprint. Checks pass on the merged tree; golden master passes with its records unchanged.
