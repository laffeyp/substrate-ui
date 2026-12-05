# Sprint 654 — characterization tests of the four re-read endpoints

```yaml
---
id: 654
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md (card 654)
---
```

## scope

Pin the answers of the tasks (`server.py:5601`), runs, children and language endpoints on committed harness records that hold background tasks, topology runs, a delegate child and language frames. These answers are what stage 7's folds must equal. Verifiable property: each endpoint has a case on a record where its answer is non-empty; the file passes today.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `server.py` the four handlers; `web/vm/session_controller.ts` `:710`, `:728`, `:750`, `:789–795`.

## signal contract

### Emits

None.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `tests/test_reread_endpoints_characterization.py` (created)
- `tests/fixtures/reread_records/` (created, built by a script from harness topologies)

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/ -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.

## observation contract

- Planted break in one endpoint; its case fails; revert.

## done criteria

Stage 7's folds have a reference to equal.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
