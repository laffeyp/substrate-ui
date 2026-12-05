# Sprint 686 — the window host delivers envelopes in batches; a long session opens as fast as before

```yaml
---
id: 686
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, added by the integration of 2026-12-05)
---
```

## scope

Stage 3's integration (`process/planning/2026-12-04-connection-architecture-refactor/STAGE3-2026-12-05-integration.md`) measured W1, the 37,606-envelope session, opening 32% slower through the window host: last row drawn at 6850 ms median against card 658's 5203 ms, and a working set of 454 MB against 413 MB. The host posts one port message per envelope (`electron/window_host/main.ts:59`), and the page handles each separately (`web/vm/electron_client.ts:142`).

First, measure where the time goes: per-envelope `postMessage` and structured clone in the host, port delivery, and the page's handling. Compare against today's `EventSource` path on the same record, using the browser client in a probe. Write the numbers in the Signal Report. Then deliver envelopes in batches: the host posts each chunk it parsed from the socket as one `envelopes` message (an array, order kept), and the client hands them to `onEnvelope` in order. The controller's own batching (`drainBatch`) is unchanged.

The behaviour bar holds: the envelope sequence each pane receives is unchanged (651's Golden Master), and so is the window trace (656).

Verifiable property: `npm run gate:baselines` (the W1 open) shows the last row drawn at no more than card 658's median plus 5% (5463 ms), with the working set no more than 413 MB plus 5%. The Golden Master and the window trace pass unchanged.

## prerequisites

- 681 (built); stage 3's integration run.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/STAGE3-2026-12-05-integration.md`, `BASELINES-2026-12-04-connection.md`.
- `electron/window_host/main.ts`, `electron/window_host/requests.ts` (the SSE parser), `web/vm/electron_client.ts`, `web/vm/client.ts` (`_openSse`), `web/vm/session_controller.ts` (`drainBatch`, the envelope queue).
- `harness/shakeout/connection_baselines.ts`, `harness/golden_master.ts`.

## signal contract

### Emits

None new; `STREAM_BATCH_FOLDED` and the transcript's tags as today.

### Invariants

- The envelope sequence and the window trace are unchanged.
- No tag outside the locked vocabulary.

## artifact contract

### Files created or modified

- `electron/window_host/main.ts` (modified).
- `web/vm/electron_client.ts` (modified).

### Command exit codes

- `npm run build`, `npm run golden-master`, `npm run gate:window-trace` exit 0.
- `BASELINES=w1-open npm run gate:baselines` (or the script's switch for the W1 open) meets the bound in scope.

## observation contract

- The time breakdown before the change; W1's open time and working set after it, ten runs, median and p90.

## done criteria

Moving a pane's stream into its window host costs the long session nothing in open time.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers both ends of the port and the measurement.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
