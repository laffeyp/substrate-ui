---
id: 39
card: test harness 1 T7
status: closed
pass_kind: functional
---

# Sprint 039 — The seven measurements move to harness/measurements/

## scope

Seven files are measurements, not gates: each prints numbers and exits 0. `git mv` them to `harness/measurements/`: `harness/measure_window.ts`, `harness/pool_table.ts`, `harness/replay_memory.ts`, `harness/quit_key.ts` (renamed `quit_key_latency.ts`), `harness/shakeout/editor_colours_seen.ts`, `harness/shakeout/editor_open_frames.ts`, `harness/shakeout/connection_baselines.ts` (whole; a later card splits it). Fix each file's relative imports. Update every reference in the same commit: `package.json` scripts (`pool:table`, `gate:baselines` and any other naming these files), `harness/gate_index.ts`, `eslint-suppressions.json`, `scripts/dead_code_baseline.json`, `scripts/baselines/file_size.json`, `scripts/baselines/names.json`, and `.dependency-cruiser.cjs` or `harness/library/product_imports.json` if either names them. The moves are checked as moves: `git diff -M --stat` shows each as a rename.

This is card T7 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (in substrate-ui), and ruling 6 and section 9 of the master plan beside it. Line numbers are from when the plan was written; read the files and find the code.

## files

`the seven files`, `package.json`, `harness/gate_index.ts`, `eslint-suppressions.json`, `scripts/dead_code_baseline.json`, `scripts/baselines/file_size.json`, `scripts/baselines/names.json`, in the substrate-ui repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui` run `git worktree add ../card-t7 -b card/t7 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-t7`. Its Python runs through the sibling `../substrate`; run `npm ci` there once. Commit on `card/t7` and push it (`git push -u origin card/t7`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

No test file covers these files and no gate drives them; the checks in the artifact contract are the whole of it.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

`npx tsc --noEmit -p harness` (or the project's harness typecheck) exits 0; `npm run lint`, `npm run cycles`, `python3 scripts/check_gate_index.py`, `check_file_size.py`, `check_names.py` exit 0; `git grep -nE 'harness/(measure_window|pool_table|replay_memory|quit_key)\.ts|shakeout/(editor_colours_seen|editor_open_frames|connection_baselines)' -- ':!process'` prints nothing. Do not run the measurements themselves: each launches Electron.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-10. Commit `59d35b99`: seven renames into `harness/measurements/`; `knip.jsonc` gains the folder as an entry. The supervisor shortened four header lines the longer paths had pushed past 100 columns (counts back to 17, 25, 53), named the new path in `WORKING_AGREEMENT.md`, and let `check_names.py` accept pytest's `tmp_path` (`47278a79`). The remaining old-path mentions are in `BLACKBOARD.md` and `runs/` logs, which are records.
