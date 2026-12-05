# Sprint 661 — throwaway prototype: a window host per window, the service host, requests and streams over ports (round 2)

```yaml
---
id: 661
status: pending
phase: connection refactor stage 2a
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md
---
```

## scope

In `process/planning/2026-12-04-connection-architecture-refactor/prototype/`, outside `electron/`: a minimal Electron main that forks a service host at start and a window host for each of two windows; creates a `MessageChannelMain` per link and posts the ends with `webContents.postMessage`. Each window host streams one committed record (651's fixtures) from the dev daemon by Node `http` over the Unix socket with `since_seq` and the `end` event, and serves a burst of 50 short requests from its window while six streams are open in that window. A script compares each window's envelopes with 651's capture. Then kill one window host mid-stream and record what each window sees; and send one request with a 100 ms deadline to a route made slow, and record the typed timeout. Verifiable property: zero envelope differences; all 100 requests settle; the other window keeps streaming after the kill; the timeout arrives typed. Results in `prototype/RESULTS.md`, cited by stage 3's cards.

## prerequisites

- 651, 659 r2, 660 r2.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- 660 r2's bridge mappings; `server.py` `_session_events` and `:7181`; `harness/golden_master.ts`.

## signal contract

### Emits

None new unless the scope names one; any tag is from `web/vm/signals/versions/current.json`.

### Invariants

- No tag outside the locked vocabulary; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`.

## artifact contract

### Files created or modified

- `prototype/` (created; throwaway).
- `prototype/RESULTS.md` (created).

### Command exit codes

- `npx tsx harness/golden_master.ts --compare --dir <prototype captures>` exits 0.

## observation contract

- Run the prototype; compare; the burst; the kill; the deadline; write each result.

## done criteria

Stage 3 is written from measured results, not documentation alone.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code the card measures or changes.
- [x] No tag outside the vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
