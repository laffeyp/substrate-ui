# Sprint 719 — the file parity test runs in minutes

```yaml
---
id: 719
status: pending
phase: connection refactor stage 5
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 5, found by card 716)
---
```

## scope

`npm run test:file-parity` takes about 3 hours since card 716 (2,653 checks, 749 parity rows, 9,993 generated regex patterns run through the daemon's Python one by one). A check that slow is not run, and a check not run protects nothing. Find where the time goes by measuring each group and each case (a timing line per case), then cut it without dropping a case: batch the generated patterns into one daemon call per batch (one Python process evaluating many, through the daemon's own `_search_regex`), share fixtures across cases, run independent groups in parallel where they share no daemon state. Keep the full generated sweep behind `FILE_PARITY_FULL=1` only if, after batching, it still costs more than the rest together; the default run keeps every hand-written case and a fixed seeded sample of the generated ones large enough to keep killing card 716's four mutants. The output is line-buffered.

Verifiable property: the default `npm run test:file-parity` runs in under 10 minutes on this machine with the same PASS count for hand-written cases; card 716's four killed mutants are still killed by the default run.

## prerequisites

- 716 (built). Runs beside 718 (no Electron); it runs daemons.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail; `harness/file_service_parity.ts` whole; `server.py` `_search_regex`, `_workspace_search`, `_workspace_replace`; `package.json`.

## signal contract

### Emits

None.

### Invariants

- No hand-written case removed; no check weakened.

## artifact contract

### Files created or modified

- `harness/file_service_parity.ts` (and a helper beside it if the batched Python call needs one); `package.json` (`test:file-parity:full` if kept).

### Command exit codes

- `npm run test:file-parity` exits 0 in under 10 minutes; each of the four mutants makes it exit 1.

## observation contract

- The per-group timing table before and after.

## done criteria

The file parity test is fast enough to run on every stage-5 card.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the harness and the daemon's search code.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
