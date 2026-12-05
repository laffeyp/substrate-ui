# Sprint 644 — the turn-index scan reads the record raw (kernel)

```yaml
---
id: 644
status: pending
phase: connection refactor stage P
pass_kind: functional
repo: ../substrate
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 644; SEQUENCE r3 stage P, "_next_turn_index_from_record reads with resolve_blobs=False")
---
```

## scope

`_next_turn_index_from_record` (`../substrate/src/substrate/session/registry.py:2047`) reads the whole record with `resolve_blobs=True` to find the highest `UserMessage.turn_index`. It runs once per session per daemon life (`next_turn_index` caches its answer, `:1239–1251`), so the first turn after each boot pays a resolved read of the whole record: 1.27 s on the 559 MB installed record against 0.25 s raw (`TARGET-2026-12-02-connection-architecture-language-stage.md`, the cost table), nearly all of it composed-prompt blobs the scan never looks at.

Read raw (`resolve_blobs=False`) and redeem only `UserMessage` payloads that are blob stubs, through `api.resolve_blob_payload(payload, record_root)`. The comment at the call says a long `UserMessage` is a blob; a raw stub carries no `turn_index`, so the redemption is required, not optional.

Verifiable property: on a fixture record with one inline `UserMessage` (turn 0), one blobbed `UserMessage` (turn 1) and one blobbed `PromptComposed`, the function returns 2 and the blob store is read for the `UserMessage` blob only.

## prerequisites

- none. The kernel's working tree holds another session's uncommitted moves (2026-12-04, 23:33); this card starts from the kernel's `main` once that work is committed, in its own worktree.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `../substrate/process/WORKING_AGREEMENT.md`; `../substrate/process/BLACKBOARD.md` decision entries and tail.
- `../substrate/src/substrate/session/registry.py` (`:1236–1256`, `:2040–2065`).
- `../substrate/src/substrate/kernel/log/record.py`: `resolve_blob_payload` (`:392`).
- `../substrate/tests/session/test_session_registry_lazy_turn_index.py`.

## signal contract

### Emits

None. No kernel vocabulary change.

### Invariants

- The function's return value is unchanged on every record.
- A torn tail still reads as "no known turn_index", as the `except` comment states.

## artifact contract

### Files modified

- `../substrate/src/substrate/session/registry.py`
- `../substrate/tests/session/test_session_registry_lazy_turn_index.py`

### Content assertions

- The call reads `api.read_record(record_root, resolve_blobs=False)`.
- The test adds the fixture case above and asserts the blob store reads (by patching `resolve_blob_payload` with a counting wrapper).

### Command exit codes

- `uv run python -m pytest tests/session/test_session_registry_lazy_turn_index.py -q` (in `../substrate`) returns 0.
- `uv run ruff check src tests && uv run ruff format --check src tests` (in `../substrate`) returns 0.

## observation contract

### Driving steps

- In `../substrate`, time `_next_turn_index_from_record` on the dev record `~/.substrate-dev/sessions/s_71722d3e901144b58b55783d/record` before and after the change (read only; nothing copied into the repo).

### Expected

- Same return value before and after; the after time is under 0.5 s (raw read measured at 0.41 s on 2026-12-02).

## done criteria

The first turn after a boot no longer resolves every blob on the record to find its index.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the blob API and the existing test.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
