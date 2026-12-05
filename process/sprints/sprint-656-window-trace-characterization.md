# Sprint 656 — the window trace of a scripted session

```yaml
---
id: 656
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md (card 656)
---
```

## scope

Record the order and payloads of `STREAM_*` and the editor signals for a scripted session (attach, two turns, open the editor, read a file, touch a file, detach, reattach), and a checker that compares a new trace with it, ignoring timestamps and ids. Verifiable property: the checker passes on today's build twice and fails when one `STREAM_ATTACHED` is dropped.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r4.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r5.md`.
- `web/vm/signals/versions/current.json`; the window trace writer in `electron/main.ts` (`:329–352`).

## signal contract

### Emits

- Reads `STREAM_ATTACHED`, `STREAM_RECONNECTING`, `STREAM_CLOSED` and the editor tags from the window trace.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `harness/shakeout/window_trace_characterization.ts` (created)
- `harness/fixtures/window_trace/scripted_session.json` (created)

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.

## observation contract

- Run twice: pass both. Drop one `STREAM_ATTACHED` in a copy of the trace: fail.

## done criteria

Stages 3 to 5 can show the window says the same thing.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
