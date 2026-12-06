# Sprint 718 — a search cannot stall the service host

```yaml
---
id: 718
status: pending
phase: connection refactor stage 5
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 5, found by card 716)
---
```

## scope

Card 716 runs search and replace on the service host's event loop. A regex with catastrophic backtracking on one line (e.g. `(a+)+$` over a long run of `a`) blocks that loop, and the service host serves every window's watch, reads, listing and diff, so one window's search stalls every window's file work; the per-slice pacer cannot interrupt a single match. The design rule is that no work can stall the app by where it is placed. Run each search and replace in a `worker_threads` Worker (Node 24.22.0; read the installed Electron's Node docs for `Worker`, `terminate()`, `resourceLimits` and transfer of the body string), so the host's loop stays free; a cancel or the request's deadline calls `terminate()`, which stops a match mid-regex. Keep answers byte-equal (card 716's parity group). A pool of workers, or one per request, is chosen on measurement and named.

Verifiable property: with a pathological regex searching in window 1, window 2's watch reports a change and its file read answers within 500 ms; window 1's cancel ends the worker within 100 ms (its thread gone); card 716's search parity group passes unchanged.

## prerequisites

- 716 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail, card 716's entries; `electron/service_host/search.ts`, `py_regex.ts`, `files.ts`, `listing.ts`, `daemon_forms.ts`, `electron/service_host/main.ts`; `harness/file_service_parity.ts`; Node's `worker_threads` documentation for the installed version.

## signal contract

### Emits

- Existing tags; a search ended by its deadline writes `REQUEST_TIMED_OUT` as other requests do.

### Invariants

- Answers unchanged; no tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- `electron/service_host/search.ts` (worker side and dispatch), `electron/service_host/search_worker.ts` if the worker entry needs its own file (name it, with its canonical-home row); a parity case and a stall case in `harness/file_service_parity.ts`.

### Command exit codes

- `npm run build`, `FILE_PARITY_ONLY=search npm run test:file-parity`, the stall case, `editor_search`: exit 0. With search moved back onto the loop (planted), the stall case fails.

## observation contract

- Window 2's read latency during window 1's pathological search, before and after; the worker's end time after cancel.

## done criteria

No search, however slow, holds up another window's file work.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the search code and the worker API.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
