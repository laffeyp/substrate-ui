# Sprint 685 — main learns of a pane from a pane-link message, not from the trace

```yaml
---
id: 685
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, added 2026-12-05 after card 679)
---
```

## scope

Card 679 has `electron/main.ts` open and close a pane's port when the window's trace carries `PANE_OPENED` or `PANE_CLOSED` (`noteWindowRecord`, called from the `native:signal` and `native:signals` handlers). Card 679 forbade a new preload function, so the trace was the only channel. That makes observation records a control channel: a change to how a pane's signals are written, batched or sampled would silently break its port. The vocabulary is for observation (`sdd-kit-3/foundations/02`, "Signal Is Not Log"; the signal reports what happened, it does not cause it).

Add one narrow preload function, `native.paneLink(paneId: number, op: "open" | "close")`, sent with `ipcRenderer.send` on its own channel. The page's pane registry calls it where it opens and closes a pane. Main handles that channel with 679's sender checks (main's window table, main frame, the app's origin), validates `paneId` and `op`, and opens or closes the link. `noteWindowRecord` stops acting on trace records. The trace still carries `PANE_OPENED` and `PANE_CLOSED` as observation, unchanged.

Verifiable property: with the window's trace writing turned off for a pane's signals (a test seam, or by blocking `native:signals` in a probe), panes still receive their ports; with `paneLink` blocked, they do not. 679's probe results (ports per pane, pings, the stranger window refused, close, reload, host kill) hold unchanged.

## prerequisites

- 679 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first; `sdd-kit-3/foundations/02-sdd-practice.md` ("Signal Is Not Log").
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `electron/main.ts` (679's `senderWindow`, `noteWindowRecord`, the link helpers), `electron/preload.ts`, the pane registry's open and close sites in `web/` (find them by `PANE_OPENED`'s emit site).
- `runs/packaged/sprint-679-20261205T083229/probe.ts` and its results.
- `process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-05-electron-security-checklist-r2.md`.

## signal contract

### Emits

`PORT_OPENED`, `PORT_CLOSED`, as 679. No new tag.

### Invariants

- `PANE_OPENED` and `PANE_CLOSED` are written as today; nothing acts on them.
- The preload's new function is the only addition to `contextBridge`.

## artifact contract

### Files created or modified

- `electron/main.ts` and `electron/preload.ts` (modified); the pane registry's call site (one line each for open and close; named in the report).

### Command exit codes

- `npm run build` and `npm run signals` exit 0.
- 679's probe, rerun, exits 0; `npm run gate:window-trace` and `npx tsx harness/shakeout/electron_security.ts` exit 0.

## observation contract

- The probe's two added cases: trace blocked, ports still arrive; `paneLink` blocked, none arrive.

## done criteria

A pane gets its port because the page asked for it, not because a trace record was written.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the coupling and the SDD reason.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept; main and preload plus two call lines.
