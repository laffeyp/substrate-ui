---
id: 86
card: organize harness/shakeout/close_and_cancel.ts, merged with the one record-sizing module
status: closed
pass_kind: functional
---

# Sprint 86 — One record-sizing module for both gates

## scope

Branch `card/organize-close-and-cancel` (commit `192d5a5c`, sprint 73) organized `close_and_cancel.ts` and created `harness/library/language_record_sizing.ts` with `prose`, `languagePath`, `languageMs`, `takeTurns`, `largeSession`, `smallSession` and `grow`. `language_load`'s card, now merged, created the same module with `WORDS`, `prose`, `dirBytes`, `takeTurns`, `recordBytes`, `calibrate`, `generate`, `grow`, `Sizing`, `Reply`, `View`, `parseView`, `languagePath` and `call`. One module, one copy of each function. Rebase the branch onto `modular-refactor`; the merged module keeps `language_load`'s functions, and `close_and_cancel` calls them. Where `close_and_cancel` needs something the module lacks (`languageMs`, `largeSession`, `smallSession`), add it once, built on the module's own functions, not as a second copy. Everything else sprint 73 did stays.

## where to work

In `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-organize-close-and-cancel`: `git rebase modular-refactor`, resolve (for `eslint-suppressions.json`, keep the base's counts for files this branch did not change), continue. `npm ci`, `npm run build`. Push with `git push -f origin card/organize-close-and-cancel`. Do not merge. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

`npm run gate:close-cancel`; `CLOSE_PLANT=abort npx tsx harness/shakeout/close_and_cancel.ts` (must fail by detection); `npm run gate:language-load` once (it shares the module). Nothing else.

## the rules

- Write no new comments. A baseline never rises. Stop within an hour.

## signal report

Each commit's hash; each command's exit code; each gate's result.

## close

Closed 2026-12-11 with sprint 73, landed together.
