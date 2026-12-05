# Sprint 705 — a window host's death touches only its own window, again

```yaml
---
id: 705
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after the post-704 gates:electron run)
---
```

## scope

The first full `gates:electron` since stage 3 (`runs/packaged/stage-4/gates_electron_after_704.log`) passed 136 gates and failed `window_host_isolation` (card 668) with 7 findings; it passed at card 689 and no card since ran it. (1) Window 2 drew `STREAM_RECONNECTING` twice while only window 1's host was killed: the isolation the stage exists for. Find the mechanism by reading the kept run's traces (`/var/folders/zy/6l9pgpls6fz1wmkf6m_5ct8m0000gn/T/electron-shakeout-state-EAmLaG`; `uv run --project ../substrate python scripts/read_trace.py --home <that dir>`) and the code changed since 689 (`git log fe032e0..HEAD -- electron web/vm`), not by reruns; fix it at its cause. (2) Six findings are "the watch stream opens: the files/watch response; last read 0" (`harness/shakeout/lib/window_load.ts` line ~524): the step reads card 695's tracker for an event stream on the window link, and the tracker records no answer for it. Find whether the tracker misses the `events` op's open reply (card 691's `open` message) or the gate installs the tracker too late, and fix the observer.

Verifiable property: `npm run gate:host-isolation` exits 0 with window 2's trace holding no `STREAM_RECONNECTING`; a planted fault of the cause found in (1) makes it fail again on that finding.

## prerequisites

- 704 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` entries for cards 682, 668, 689–704.
- `harness/shakeout/window_host_isolation.ts`, `harness/shakeout/lib/window_load.ts` whole; `electron/main.ts` (host restart, links, `release`, `held_unheard`), `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/window_link.ts`, `web/vm/daemon.ts`.

## signal contract

### Emits

- Existing tags only.

### Invariants

- No tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- Named in the Signal Report once the causes are known (the app's cause in at most two source files; the observer in `lib/window_load.ts`).

### Command exit codes

- `npm run build`, `npm run gate:host-isolation` exit 0; the planted fault exits 1.

## observation contract

- Window 2's trace across the kills, before and after; the mechanism stated from the trace lines.

## done criteria

Killing one window's host leaves every other window untouched, and the gate sees it.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the traces, the gate and the code since 689.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (isolation, with its observer).
