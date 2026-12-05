# Sprint 648 — `/language` computes once per record size, concurrent callers wait

```yaml
---
id: 648
status: pending
phase: connection refactor stage P
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 648)
---
```

## scope

`_session_language` (`server.py:5942–5987`) caches by record size but fills the cache only when a computation finishes, so two requests that arrive during one computation each run their own; the controller fires one on every attach and after every `Returned` (`session_controller.ts:1069`, `:2074`). Add single-flight keyed by (session id, size): the first caller computes, later callers for the same key wait on its result; an exception reaches every waiter and leaves no cache entry. Verifiable property: ten concurrent requests against one record call `language_view` once.

## prerequisites

- none. Pairs with 647 for stage P's one-second condition.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `server.py` `_session_language` and `App.language_cache` (`:161–182`).

## signal contract

### Emits

None new.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `server.py` (modified)
- `tests/test_session_language_single_flight.py` (created): ten threads, a patched `language_view` counting calls and sleeping 0.5 s; one call; all ten answers equal; an exception case.

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/ -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.

## observation contract

- Dev app, a session with language on: open it in two panes at once. The daemon log shows one language computation for the record size; both lenses draw.

## done criteria

Concurrent requests for one record share one computation.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
