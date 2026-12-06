# Sprint 708 — the baselines' busy load misses no step, and every W1 open draws its last row

```yaml
---
id: 708
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, found by milestone 1's baselines run)
---
```

## scope

Milestone 1's `npm run gate:baselines` (`runs/packaged/milestone-1/cmd-baselines.log`) shows two defects. (1) Under the busy load the quit runs miss exactly one step per window in every run: 1/20 with one window, 4/74 with four (before the refactor 22–24 of 66–70 were missed, from the six-connection pool). A miss this regular is a step that cannot succeed, most likely one still reading Chromium's page network, which carries no window request since cards 681–691 (`harness/shakeout/connection_baselines.ts` and the drivers it uses were not in card 695's or 706's retarget lists). Name the step (make the driver print missed steps by name), find its cause by reading, fix it. If the app is at fault, fix the app. (2) W1 open run 5 of 10 never drew its last row ("none"); card 658 and stage 3 drew it in 10 of 10. Find why from that run's evidence (if the driver kept no trace, make it keep the trace of a run that does not draw, then reproduce at most once) and fix the cause.

Verifiable property: the quit runs report 0 missed steps under the busy load; W1 open draws its last row in 10 of 10; the driver names any missed step.

## prerequisites

- 707 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` entries for cards 658, 686, 695, 706, 707; `harness/shakeout/connection_baselines.ts` whole and every driver it imports from `harness/shakeout/lib/`; `process/planning/2026-12-04-connection-architecture-refactor/BASELINES-2026-12-04-connection.md` and `STAGE3-2026-12-05-integration.md`.
- For (2): `web/vm/electron_client.ts`, `electron/window_host/main.ts` (card 686's batching), the transcript's windowing (card 676).

## signal contract

### Emits

- Existing tags only.

### Invariants

- No tag outside the vocabulary; no status compared as a bare string; the shipped CSP stays enforced.

## artifact contract

### Files created or modified

- Named in the Signal Report once the causes are known.

### Command exit codes

- `npm run build`, `npm run gate:baselines` exit 0 with the numbers above.

## observation contract

- The missed step's name and cause; run 5's evidence and cause; the baselines' table after.

## done criteria

Nothing is missed under load, and every open draws.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the driver, the earlier records and the stream path.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (the baselines' two defects, both from milestone 1's run).
