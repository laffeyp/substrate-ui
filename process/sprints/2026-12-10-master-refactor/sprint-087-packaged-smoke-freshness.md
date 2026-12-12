---
id: 87
card: test harness 2d D11
status: closed
pass_kind: functional
---

# Sprint 87 — The packaged smoke check reads its freshness inputs from the builder configuration

## scope

`harness/shakeout/packaged_app_smoke.ts` refuses a bundle older than its inputs, but its inputs are a hand-written list (lines 146-157) that names `electron`, `web/dist`, `server.py` and three siblings and leaves out `daemon/`, which the bundle packs (`electron-builder.config.js:75, 93`). A change under `daemon/` after `npm run pack:dev` leaves the check green on a stale bundle. The inputs come from the builder configuration's `files` list instead, so every folder or file the bundle packs is an input, and the hand list goes. The environment setting `SMOKE_APP` (line 76) is renamed `SHAKEOUT_APP` everywhere it is read or set. The plan's row: `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2d.md` line 155, checks 6 and 7 (lines 120-121). The file stays where it is; its move is a later card.

## context_files

- `harness/shakeout/packaged_app_smoke.ts` (the header, lines 29-36, is the spec)
- `electron-builder.config.js`
- the part-2d plan rows named above

## where to work

`git worktree add /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-packaged-smoke-freshness -b card/packaged-smoke-freshness modular-refactor` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`. `npm ci`, `npm run build`. Push the branch; do not merge. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

1. `npm run pack:dev`, then `SMOKE_UNSIGNED=1 npx tsx harness/run_gates.ts --names packaged_app_smoke` passes. (`pack:dev` builds unsigned; the header names that setting for such a build.)
2. Touch one file under `daemon/`; the same command exits 1 and prints "stale build". Undo the touch with `git checkout` of that file, not by editing it.
3. `grep -rlE "SMOKE_APP|SMOKE_TARGET" harness | wc -l` prints the count the plan's check 6 expects after this card (`SMOKE_TARGET` belongs to D10; report the count).
4. `npm run lint`, `npm run cycles`, `python3 scripts/check_file_size.py`, `python3 scripts/check_names.py`.

Nothing else.

## the rules

- The failing case must fail by the gate's own "stale build" check, not by a throw elsewhere.
- Write no new comments; moved or changed code keeps comments that state what it does, and a comment naming the old hand list goes with it.
- A baseline never rises. Nothing is trimmed, wrapped or moved to lower a count.
- Stop within an hour.

## signal report

Each commit's hash; each command's exit code; the stale-build output line.

## close

Closed 2026-12-11. Commits `bb52f03e` and the follow-up: the smoke reads its freshness inputs from `electron-builder.config.js` (files, extraResources, extraFiles, icon, entitlements, the config itself) plus the build's sources `electron/` and `scripts/fetch-python-runtime.sh`; `__pycache__` is skipped; `SMOKE_APP` is `SHAKEOUT_APP`. A touched file under `daemon/` or `electron/` after `pack:dev` fails with "stale build"; the fresh bundle passes. `harness/fixtures/markdown/runbook.md` still names `SMOKE_APP` as sample text read by no code. Checks pass on the merged tree.
