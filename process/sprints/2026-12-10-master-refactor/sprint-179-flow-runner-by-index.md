---
id: 179
card: test harness 2d D2, D7; 2b H2b-11; 2e E4
status: closed
pass_kind: functional
---

# Sprint 179 — the flow runner reads the index, two flows move, the test server's port is no mutable export, stream_resume splits by layer

## scope

Cards test harness 2d D2, D7; 2b H2b-11; 2e E4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2d.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

H2b-11's row is in `...-test-harness-part-2b.md`, E4's in `-2e.md`. The flows and the runner's parts are in `harness/flows/` (sprint 175); `shakeout/lib/` holds only `window_load.ts`, which another builder is splitting: leave it alone. D7: the scripts in `package.json` that call `harness/shakeout/run.ts` follow, `SHAKEOUT_AXIS=A|AB|AC` keeps choosing the same flows as today, and `slash_router`, `stream_reconnect`, `tool_delegate_many` and `tools_index` stay in `harness/shakeout/` until stage 10 (2e E1). `cli_discovery` reports one known defect: `cursor-agent` is not logged in on this machine. E4: each half starts its own server, and Part A must still fail against a server that drops `id:`.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No new comments beyond the SPDX header; a comment that names a moved path follows it. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-flow-runner-by-index -b card/flow-runner-by-index modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/flow-runner-by-index.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/flow-runner-by-index/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit`; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. D2 `129c3831`, D7 `359cabc3`, H2b-11 `7936f1b2` red and `e2dccf33`, E4 `47bc3e02`. `harness/run_flows.ts` reads its flows from the index; the test server holds its own address; the daemon half and the controller half of `stream_resume` are two gates. On the merged tree: the same 10 flows and 29 tags, with `cli_discovery` failing only on the `cursor-agent` login; the three Electron flows, `vm_smoke`, four gates, 402 unit specs and the golden master pass.
