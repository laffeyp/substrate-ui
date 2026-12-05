# Sprint 704 — gates that stub or watch requests do it where the requests now run

```yaml
---
id: 704
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 703)
---
```

## scope

Five gates in `gates:electron` stub or watch requests through Playwright's page network (`win.route`, `waitForRequest`, `waitForResponse`, `page.on("request"|"response")`): `cli_login_signals.ts` (5 uses), `session_action_signals.ts` (2), `editor_history.ts` (2), `language_bar_line.ts` (1), `copy_key.ts` (1). Since cards 681–691 the window host makes those requests, so a page route never fires and a page wait never resolves (card 703 found `language_bar_line` failing on this). Give `harness/shakeout/lib/window_load.ts`'s daemon relay (`watchDaemon`, card 697) a stub API: match a method and path pattern, then answer with a given status and body, or rewrite the daemon's answer, or hold it; and a wait API: resolve when a matching request is sent or answered. Move each of the five gates onto it, keeping every step and verdict. Where a gate only needs to know a request was made, card 695's tracker may serve instead. Also correct `harness/shakeout/language_load.ts`'s header (lines ~54–57) and comments (~376–387), which still describe the lens header failing before card 703.

Verifiable property: each of the five gates exits 0; for each, removing its stub (planted) makes it fail on the step the stub serves; a grep of `harness/` finds no page-network stub or wait outside the two CDP probes that assert the page sends nothing.

## prerequisites

- 703 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail; `harness/shakeout/lib/window_load.ts` whole (`watchDaemon`, `plantHang`, `watchClient`); the five gates whole; `harness/shakeout/language_load.ts`.

## signal contract

### Emits

None.

### Invariants

- No gate's step or verdict rule changes.

## artifact contract

### Files created or modified

- `harness/shakeout/lib/window_load.ts` (the stub and wait API); the five gates; `harness/shakeout/language_load.ts` (comments).

### Command exit codes

- Each of the five gates exits 0; each planted stub removal exits 1.

## observation contract

- Each gate's verdict before (on the committed code) and after.

## done criteria

No gate depends on a request passing through the page.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the relay and the five gates.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept across a shared driver and its gates.
