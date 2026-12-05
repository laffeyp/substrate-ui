# Sprint 651 — Golden Master of the envelopes each pane receives

```yaml
---
id: 651
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 651)
---
```

## scope

Capture, through today's `EventSource` path, the sequence of (seq, kind, payload) each pane receives for each committed record the harness uses, and write a comparator that reads a capture and a new run and reports the first differing envelope. Captures are committed fixtures generated from harness records, never from a user store. Verifiable property: altering one envelope's payload in a capture makes the comparator exit non-zero naming that seq; an unaltered rerun exits 0.

## prerequisites

- 641, 642.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `web/vm/client.ts` (`_openSse`, `:98–123`); `web/vm/session_controller.ts` (`attachStream`, `:1612–1626`).
- `harness/vm_smoke.ts` (how the harness starts its own server).

## signal contract

### Emits

None new; reads `STREAM_ATTACHED` and `STREAM_CLOSED` to bound each capture.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `harness/golden_master.ts` (created): capture and compare modes.
- `harness/fixtures/golden_master/` (created): one capture per committed record.

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.
- `npx tsx harness/golden_master.ts --compare` returns 0; with one envelope altered, returns 1.

## observation contract

- Run compare twice on an unchanged tree (exit 0 both); alter one payload byte; run compare (exit 1, names the seq).

## done criteria

Every later stage can show its streams deliver what today's path delivers.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
