# Sprint 659 — the record host's three tags, vocabulary 0.77

```yaml
---
id: 659
status: superseded by r2
phase: connection refactor stage 2
pass_kind: docs
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 659)
---
```

## scope

Ratify three `NEW_TAG_PROPOSED`: `RECORD_HOST_STARTED` (pid, store), `RECORD_PORT_OPENED` (pane_id, session_id), `RECORD_PORT_CLOSED` (pane_id, reason), each with category, stratum, note and `emit_site` (`electron/record_host/main.ts`). Bump `web/vm/signals/versions/current.json` from 0.76 to 0.77 and add a rationale entry. Verifiable property: `npm run signals` passes with the new version.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `../sdd-kit-3/grammar/PRINCIPLES.md`; `web/vm/signals/versions/0.76.json`.

## signal contract

### Emits

None at runtime.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `web/vm/signals/versions/current.json` (modified; 0.77 file written per the folder's convention)
- `web/vm/signals/proposals.json` (modified)

### Command exit codes

- `npm run signals` returns 0.
- `npm run test:unit` returns 0.

## observation contract

- Not applicable: a docs card.

## done criteria

The host's tags exist before the host.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
