# Sprint 659 — the hosts' tags, vocabulary 0.77 (round 2)

```yaml
---
id: 659
status: pending
phase: connection refactor stage 2
pass_kind: docs
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md
---
```

## scope

Round 1 of this card named one record host; the design paper's round 3 has a window host per window and one service host. Ratify `NEW_TAG_PROPOSED` for: window host started and stopped (window_id, pid, reason), service host started and stopped (pid, reason), port opened and closed (pane_id or window_id, host, reason), request timed out (pane_id, route family, deadline_ms) and request cancelled (pane_id, route family, reason). Each with category, stratum, note and `emit_site`. Bump `web/vm/signals/versions/current.json` from 0.76 to 0.77 with a rationale entry. The `emit_site` moves of the trace writer and liveness signals are ratified in stage 8's cards, not here. Verifiable property: `npm run signals` passes with the new version.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `../sdd-kit-3/grammar/PRINCIPLES.md`; `web/vm/signals/versions/0.76.json`.

## signal contract

### Emits

None new unless the scope names one; any tag is from `web/vm/signals/versions/current.json`.

### Invariants

- No tag outside the locked vocabulary; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created or modified

- `web/vm/signals/versions/current.json` (and the 0.77 file per the folder's convention).
- `web/vm/signals/proposals.json`.

### Command exit codes

- `npm run signals` exits 0.

## observation contract

- Not applicable: a docs card.

## done criteria

Both hosts' events have names before the hosts exist.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code the card measures or changes.
- [x] No tag outside the vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
