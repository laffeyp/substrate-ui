# Sprint 667 — end-to-end test: the drawing thread stays free while a long session opens

```yaml
---
id: 667
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md
---
```

## scope

The window turns every envelope into rows and folds on its one thread (`SessionController.drainBatch`, `web/vm/session_controller.ts:1694`, time-sliced per frame; no Web Worker exists under `web/`). The design paper's round 3 moves that derivation to the window host (stage 7). This gate proves the drawing thread stays free. In the Electron shell from source: one window with an editor open on a workspace and a session pane streaming a turn; in a second pane of the same window, open the long-session gate's record (`harness/shakeout/long_session_open.ts` builds it: 20,000+ envelopes, a streaming bash of 10,000+ chunks). While it opens, type into the editor and scroll the first pane. Measure: frame times of the window (a `requestAnimationFrame` sampler), the delay from each keypress to its character drawn, and the time until the long session's last row is drawn. Assert: no frame over 100 ms, keypress-to-draw p99 under 50 ms, the editor's text exactly what was typed. It fails today if the drain blocks frames past those bounds; report the measured numbers either way. Verifiable property: the gate reports the frame-time distribution, keypress latency, and the long session's open time.

## prerequisites

- 656.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `web/vm/session_controller.ts` (`drainBatch` and its callers), `harness/shakeout/long_session_open.ts`, card 657's gate and `harness/shakeout/lib/`.

## signal contract

### Emits

None new unless the scope names one; any tag is from `web/vm/signals/versions/current.json`.

### Invariants

- No tag outside the locked vocabulary; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created or modified

- `harness/shakeout/drawing_thread_free.ts` (created).
- `package.json` (modified): `gate:drawing-free`.

### Command exit codes

- `npm run gate:drawing-free` runs to a verdict; `npx eslint` and `npx tsc -p harness --noEmit` on the file exit 0.

## observation contract

- The gate's output: frame-time p50, p99, max; keypress-to-draw p50, p99; the long session's open time; one screenshot after the open.

## done criteria

The drawing thread's freedom is measured while the heaviest derivation runs, and milestone 2 has the gate that must pass.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code the card measures or changes.
- [x] No tag outside the vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
