# Sprint 661 — throwaway prototype: utility process, port relay, one record

```yaml
---
id: 661
status: superseded by r2
phase: connection refactor stage 2a
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 661)
---
```

## scope

In `process/planning/2026-12-04-connection-architecture-refactor/prototype/`, outside `electron/`: a minimal Electron main that forks a utility process, creates a `MessageChannelMain`, posts one end to the host and one to a window; the host streams one committed record's events from the dev daemon over Node `http` on the Unix socket (`SUBSTRATE_DAEMON_SOCK` or `<SUBSTRATE_HOME>/daemon.sock`, `server.py:7181`) with `since_seq` and the `end` event; the window collects envelopes. A script compares them with 651's capture. Then kill the host mid-stream and record what the window sees. Verifiable property: zero differences, and the kill's effect written into `RESULTS.md`.

## prerequisites

- 651, 659, 660.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- 660's bridge mappings; `server.py` `_session_events`; `process/planning/2026-11-30-connection-architecture/repro/`.

## signal contract

### Emits

None; a prototype emits nothing into the app's vocabulary.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `prototype/` (created; throwaway)
- `prototype/RESULTS.md` (created)

### Command exit codes

- `npx tsx harness/golden_master.ts --compare --input prototype/out.json` returns 0.

## observation contract

- Run the prototype; compare; kill the host mid-stream; write what the window received and whether it noticed.

## done criteria

Stage 3's requirements cite measured results.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
