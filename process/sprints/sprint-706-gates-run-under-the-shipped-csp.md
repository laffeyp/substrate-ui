# Sprint 706 — every gate runs the app under the CSP it ships with

```yaml
---
id: 706
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 693)
---
```

## scope

`harness/shakeout/lib/electron.ts` `launchArgs` defaults to `bypassCSP: true`, so every gate but `csp_holds` and `health_nav_characterization` runs the page with no Content-Security-Policy. The app ships with `connect-src 'none'` (card 693). A page request the real policy blocks would pass those gates unseen, and about 55 gate files (plus ~20 through string-form `evaluate`/`waitForFunction`) call `fetch` or `EventSource` from the page for their own reads (card 693's scan, `/private/tmp/claude-501/s/384147931921/scratchpad/find_page_net.cjs`). Stage 8's `file://` load breaks those relative fetches anyway.

Add one Node-side helper in `harness/shakeout/lib/` that a gate uses for its own reads of the daemon (the daemon's socket or port from the launch, as card 704's `Session.get` and `sessionApi` do). Move every gate's page `fetch`/`EventSource` onto it, mechanically and in bulk, keeping every step and verdict. Then make `launchArgs` enforce the CSP by default; keep `bypassCSP` only as an explicit opt-in that nothing in `gates:electron` uses. Re-run card 693's scan: it must find no page connection in `harness/` outside `csp_holds.ts`'s planted ones and the two CDP probes' controls.

Verifiable property: the scan is clean; `launchArgs` enforces by default; every moved gate exits 0 under the enforced policy (the Supervisor runs `gates:electron` after the card).

## prerequisites

- 693 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` entries for cards 693, 704; `harness/shakeout/lib/electron.ts`, `harness/shakeout/lib/window_load.ts` (`Session.get`, `sessionApi`); card 693's scan script; each gate it names.

## signal contract

### Emits

None.

### Invariants

- No gate's step or verdict changes.

## artifact contract

### Files created or modified

- `harness/shakeout/lib/` (the helper; `electron.ts`'s default); the gates the scan names (bulk, mechanical).

### Command exit codes

- `npm run build` exits 0; the scan reports none; each moved gate the builder runs exits 0 (the builder runs a sample of ten across kinds; the Supervisor runs the chain).

## observation contract

- The scan's output before and after; the list of files changed.

## done criteria

The gates test the app as it ships.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the launcher, the helper and the scan.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept, done in bulk.
