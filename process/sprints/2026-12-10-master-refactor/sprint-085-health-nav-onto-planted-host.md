---
id: 85
card: organize harness/shakeout/health_nav_characterization.ts, merged with the one planted host
status: closed
pass_kind: functional
---

# Sprint 85 — One planted host for both gates

## scope

Sprint 83 (branch `card/organize-health-nav-characterization`, commits `f4fb2a92`, `2e59f7d3`) organized `harness/shakeout/health_nav_characterization.ts` and created `harness/library/planted_host.ts` with `plantedHost` and `launchOptions`. Sprint 82, now merged, created the same module with `plantedApp({variable, prefix, file, edit})`. One module, one job: there is one `planted_host.ts`. Rebase sprint 83's branch onto `modular-refactor` and make `health_nav_characterization`'s parts call the merged module's `plantedApp` (extend it only if its plants need something it lacks; `launchOptions` joins it if both gates need it). No second copy of the folder-copy plant remains. Everything else sprint 83 did stays.

## where to work

In `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-organize-health-nav-characterization`: `git rebase modular-refactor`, resolve, continue. Then `npm ci`, `npm run build`. Push with `git push -f origin card/organize-health-nav-characterization`. Do not merge. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`npx tsx harness/shakeout/health_nav_characterization.ts`, then each plant variant the file names (its `PLANTS`), each expected to fail by detection, not by a throw in the plant. `npm run gate:host-isolation` once (it shares the module). Nothing else.

## the rules

- Write no new comments. A baseline never rises. Stop within an hour.

## signal report

Each commit's hash; each command's exit code; each plant variant's result and why it failed.

## close

Closed 2026-12-11 with sprint 83, landed together.
