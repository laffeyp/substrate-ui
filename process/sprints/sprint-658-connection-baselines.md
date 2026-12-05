# Sprint 658 — baselines: ⌘Q, W1 open, main's own load

```yaml
---
id: 658
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md (card 658)
---
```

## scope

Measure three numbers later stages must not worsen: ⌘Q time on a busy page (1.0 s measured), the W1 gate's open time (`long_session_open`, 37,603 rows), and main's own load (records checked per second and time in `readServerRecords`, `electron/main.ts:144–171`). Ten runs each; write median and p90 with the machine and commit. Verifiable property: the results file holds all three with run counts.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r6.md`.
- `electron/main.ts` `:144–171`; the W1 gate in `harness/shakeout/`.

## signal contract

### Emits

- Reads the window's quit and open tags.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `harness/shakeout/connection_baselines.ts` (created)
- `process/planning/2026-12-04-connection-architecture-refactor/BASELINES-2026-12-04-connection.md` (created)

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.

## observation contract

- Run the script; the results file's numbers match the log.

## done criteria

Stages 3 to 9 have numbers to hold.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
