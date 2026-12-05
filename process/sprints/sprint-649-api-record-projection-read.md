# Sprint 649 — `/api/records/<name>/<projection>` reads only what the projection needs

```yaml
---
id: 649
status: pending
phase: connection refactor stage P
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 649)
---
```

## scope

`_api_record` (`server.py:6991–7033`) reads the whole record with `resolve_blobs=True` for every request, then applies one projection from `_PROJECTIONS` (`:4183`). The controller fetches `topology_graph` (`session_controller.ts:448`). First list which projections read payload contents (`events`, `narrate`, `narrate_full`, `io`, `explain`, the whole-run answer) and which read only kinds, seqs and ids (`run_graph`, `topology_graph`, `summary`), from each function's source; write the list in the Signal Report. Read raw for the second group and resolved for the first. Verifiable property: for every projection on two fixture records, the answer equals today's answer, and `topology_graph` and `run_graph` never open the blob store.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `server.py` `_api_record`, `_PROJECTIONS`, `_topology_graph`, `_io`, `_explain`.
- `../substrate/src/substrate/kernel/log/record.py` `resolve_blob_payload`.

## signal contract

### Emits

None new.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `server.py` (modified)
- `tests/test_api_record_projection.py` (created): per projection, equality against a resolved read; blob-store opens counted by patching `api.resolve_blob_payload`.

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/ -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.

## observation contract

- Dev app: open the graph lens on the dev record `s_71722d3e…`. The `topology_graph` request answers in the time of a raw read (0.41 s measured 2026-12-02), not a resolved one (1.08 s).

## done criteria

Projections that need no payload text stop resolving blobs.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
