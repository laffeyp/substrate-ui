---
id: 191
card: window-editor M4
status: closed
pass_kind: functional
---

# Sprint 191 — the transcript and its cards sit in web/views/transcript, and the tool card is split

## scope

Cards window-editor M4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`scroll_follow.ts`, `markdown.ts` and the session bar are already in `web/views/` (sprint 188). Another builder moves the editor's components (sprint 189) and another rewrites `web/controller/` (sprint 190): touch neither beyond an import line. Split `ToolCard.tsx` as its plan row says, with no change to what it draws. Deleting `reveal/transcript/index.ts` means every importer names the module it needs. Every moved or new module gets its registry row in the same commit. The row-index proof is the sprint 723 runs: find the tool or gate they used from that sprint's card or the code, run it on `modular-refactor` and on your tree, and report both; if it needs the long record, `DRAWFREE_KEEP_RECORD=1 npm run gate:drawing-free` makes it. Gates, each alone: `transcript_follow`, `transcript_root_kept`, `transcript_spacing`, `tool_output_text`, `tool_output_raw`, `tool_output_formatted`, `tool_output_toggle`, `tool_summary_lines`, `reply_code_blocks`, `reveal_timing`, `reveal_keys`, `sent_message_chips`, `session_start_line`. `golden_master.ts --compare` after a build. Screenshots before and after from one worktree path.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-views-transcript -b card/views-transcript modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/views-transcript.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/views-transcript/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. M4 `863daa20`: the transcript and its cards are in `web/views/transcript/`, `ToolCard.tsx` is two files, the barrel is deleted. Apart from names and the split no code line changed. The row-index runs were made at 2,500 and 15,000 turns, not at 33,700. On the merged tree eight transcript gates, 413 unit specs, line coverage 41.88% and the golden master pass.
