# Sprint 666 — end-to-end test: main stays free under a signal flood and a growing server trace

```yaml
---
id: 666
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md
---
```

## scope

Main handles input, window moves and ⌘Q, and today also reads the daemon's `server.jsonl` with synchronous calls every 250 ms and before each record it checks (`electron/main.ts:145–171`), and receives, writes and checks every window signal over IPC (`:339–354`). The design paper's round 3 moves that work to the service host (stage 8). This gate proves main stays free. In the Electron shell from source: four windows, each with three panes streaming turns that emit many signals (long streaming bash, editor activity), while the daemon's `server.jsonl` grows past 50 MB. Throughout, measure main's event-loop delay (an in-process probe exposed to the gate, or the latency of a no-op `ipcMain.handle` round trip sampled every 100 ms) and the time from a window move or resize to the next frame, then ⌘Q. Assert: main's event-loop delay p99 under 50 ms, no sample over 200 ms, ⌘Q within 658's baseline. It fails today if main's own load exceeds those bounds; report the measured delays either way, and if today passes, say so plainly and state at what trace size it fails. Verifiable property: the gate reports main's event-loop delay distribution, the `server.jsonl` size and the signal rate at each sample.

## prerequisites

- 658 (the ⌘Q baseline and main's own load).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `electron/main.ts` (`:140–175`, `:329–356`, the quit path); card 657's gate and `harness/shakeout/lib/`; the design paper's "The trace off main".

## signal contract

### Emits

None new unless the scope names one; any tag is from `web/vm/signals/versions/current.json`.

### Invariants

- No tag outside the locked vocabulary; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created or modified

- `harness/shakeout/main_free.ts` (created).
- `package.json` (modified): `gate:main-free`.

### Command exit codes

- `npm run gate:main-free` runs to a verdict; `npx eslint` and `npx tsc -p harness --noEmit` on the file exit 0.

## observation contract

- The gate's output: event-loop delay p50, p99, max; `server.jsonl` size and signal rate; ⌘Q time.

## done criteria

Main's freedom is measured under the load that grows its work, and milestone 3 has the gate that must pass.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code the card measures or changes.
- [x] No tag outside the vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
