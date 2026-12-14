---
id: 61
card: test harness 1 T4
status: closed
pass_kind: functional
---

# Sprint 61 — The helpers the gates share, each in one place

## scope

Gates in `harness/shakeout/` each carry their own copy of the same helpers: making a scratch repository, reading a record, reading the editor, driving the main process, the run folder, statistics, the pane-count sweep, and pieces of trace, window and step reading and the daemon client. A helper written several times is one thing in several places (master ruling 24). Do exactly what card T4 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` says, using that plan's section 0 table (which copy each helper is taken from and where the others are) and section 1.1 (what each library module is, the one thing it decides, and the state it owns):

- New modules in `harness/library/`: `scratch_repository.ts` (owns the repository folders), `record_reading.ts`, `editor_reading.ts`, `main_process_driving.ts`, `run_folder.ts` (owns the run folder), `statistics.ts`, `pane_count_sweep.ts`; and additions to `trace_reading.ts`, `window_reading.ts`, `step_verdicts.ts`, `daemon_client.ts`.
- Each module is made by moving one existing copy, then every other copy is deleted and its gate calls the module. One helper per commit.

The plan's check 4 (no copy of a helper outside its module) reaches zero for each helper in its commit.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t4 -b card/t4 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t4`. Run `npm ci` and `npm run build` there once. Commit on `card/t4` and push it. Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

Each gate whose copy you replace, run alone after its helper's commit (`npx tsx harness/run_gates.ts --names <name>` or the gate file). `npx tsx harness/golden_master.ts --compare` once at the end, with its committed records unchanged. A gate that fails is fixed here; never add one to `knownFailing`.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.
- A baseline never rises, and nothing is trimmed, wrapped or deleted to hold one: a file that grows past the size check is badly organized, and the answer is to put its parts where they belong.

## artifact contract

Check 4 is zero for every helper above; the gates each run alone pass; the golden master passes; `npm run build`, `npm run lint`, `npm run cycles` and the four `scripts/check_*.py` exit 0.

## signal report

In your final message: each commit's hash and helper, each gate run and its result, and each command's exit code.

## close

Closed 2026-12-11. Stopped after two hours: the card held eleven helpers against the kit's one-concept rule and told the builder to run every gate each helper touched, measurements included. Its twelve commits (ten helpers) merged after sprint 72 rebased them; `editor_reading` was dropped unfinished.
