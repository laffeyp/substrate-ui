# Sprint 697 — the close gate sees the host cut the daemon's socket

```yaml
---
id: 697
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 692)
---
```

## scope

Card 692's `harness/shakeout/close_and_cancel.ts` shows a pane's close cancelling its reads from the page's side only. Its reload step reads page tracker entries that the reload itself ends, so it proves nearly nothing about the host. Make the gate read the daemon's side: for each cancelled request, the daemon saw its connection close (the daemon's request trace, or a relay in front of `daemon.sock` as card 695's `plantHang` uses) within a bound after the close or reload; and for each surviving request (`/end`), the daemon answered it. Do it for a pane close, a window reload and a window close.

Also: when a window closes, nothing writes `REQUEST_CANCELLED` with reason `window_closed` (vocabulary 0.78 marks it reserved; the page dies with the window). The window host, on its stop, posts main the requests it still held (id, family); `electron/main.ts` writes `REQUEST_CANCELLED` (window_id, route_family, `window_closed`) for each into main.jsonl. Update the reason's note in a vocabulary patch bump. The gate's window-close step reads these tags.

Verifiable property: with the host's abort removed (a planted fault), the gate fails naming the request whose socket stayed open.

## prerequisites

- 692.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail; card 692's entry.
- `harness/shakeout/close_and_cancel.ts`, `harness/shakeout/lib/window_load.ts` (`plantHang`, the tracker), `harness/request_deadlines.ts` (the socket-cut check in Node), `electron/window_host/main.ts`.

## signal contract

### Emits

- `REQUEST_CANCELLED` (window_id, route_family, reason `window_closed`) from `electron/main.ts`.

### Invariants

- The gate's existing checks stay.

## artifact contract

### Files created or modified

- `harness/shakeout/close_and_cancel.ts` (modified); `lib/window_load.ts` only if the relay needs a connection-close record; `electron/window_host/main.ts`, `electron/main.ts` (the stop report and its tag); the vocabulary patch.

### Command exit codes

- `npm run gate:close-cancel` exits 0 in both turn modes; exits 1 with the planted fault.

## observation contract

- The gate's per-request table: close time, socket close time at the daemon, survivors answered.

## done criteria

The close gate proves the daemon stops working for a closed pane or window.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the gate and the relay.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
