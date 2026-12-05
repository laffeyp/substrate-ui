# Sprint 671 — end-to-end test: the CLI sign-in card, against the real daemon, with the pool full

```yaml
---
id: 671
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gap: D20-D24, E03, C20; card 665)
---
```

## scope

The sign-in card is the one place the window holds a long stream and sends a request per keystroke:

- picking a CLI driver in an unbound pane asks `GET /api/cli/<cli>/status` (`session_controller.ts:1127-1140`, row C20);
- a not-signed-in answer draws `AuthPromptCard`, which sends `POST .../pty/start`, opens `GET .../pty/stream/<sid>` (row E03, a stream that lasts until the CLI exits) and sends `POST .../pty/stdin/<sid>` for each keystroke (row D23, not serialized: a fast typist has several in flight);
- the stream's `exit` event sends `GET .../status` again; the card's unmount and its cancel send `POST .../pty/close/<sid>` (rows D21, D22, D24).

`cli_login_signals.ts` answers every one of these calls in the page, so the daemon is not in it; card 653 pins the routes against a scripted child on an idle daemon. Neither loads the window's requests under the pool. Today the card's stream is a seventh connection that never opens when six are held, and each keystroke queues.

In the Electron shell from source: `PANES` (default 6) panes hold streaming turns as card 657 builds them, so the pool is full. A scripted CLI on `PATH` under a name the daemon hosts the login for (card 653 builds the script: it prints a prompt, echoes stdin, exits 0 after a line; read `server.py` `_cli_pty_start_endpoint` and the roster's `cli_login_supported` for the names). In a further pane pick that CLI driver. Measure, each request named:
- the status probe and the card's draw;
- the pty start and the first stream frame;
- twenty keystrokes typed at 50 ms: each echo's delay and the number of stdin requests in flight at the peak;
- the exit, the second status, and the cancel.

Assert: the card is drawn within 5 s of the pick; the first frame within 5 s of the start; each typed byte echoes within 2 s; the exit shows within 2 s. Verifiable property: the gate prints each step's time and the peak of stdin requests in flight, and exits 1 naming the pending requests if a bound is missed. If it passes today, it says so and gives the smallest `PANES` at which it fails.

It runs as `npm run gate:signin-load`, outside `gates:electron` until milestone 1, where it must pass. At stage 6 the pty moves to the service host and the same gate must still pass.

## prerequisites

- 653 (the scripted child), 657 (the streaming-pane driver), 665.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 6).
- `web/reveal/transcript/AuthPromptCard.tsx` (whole); `web/vm/session_controller.ts` (`pickDriver`, `maybeOpenAuthPrompt`, `openAuthPrompt`).
- `server.py` `_cli_pty_start_endpoint` through `_cli_pty_stdin_endpoint` and the CLI table; the test file card 653 writes.
- `harness/shakeout/cli_login_signals.ts` (the page-level fake this card does not use), `connection_budget.ts`, `harness/shakeout/lib/`.

## signal contract

### Emits

None new. Reads `CLI_STATUS_CHECKED`, `CLI_LOGIN_PROMPTED`, `CLI_LOGIN_FINISHED`, `STREAM_ATTACHED`.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`.
- Nothing read from or written to `~/.substrate*`; the scripted CLI lives in the gate's scratch directory, put first on the daemon's `PATH` for the launch.
- No real CLI runs and no box sign-in matters.

## artifact contract

### Files created

- `harness/shakeout/signin_load.ts`.

### Files modified

- `package.json`: `gate:signin-load`.

### Content assertions

- The gate prints each step's time and the stdin requests in flight at the peak.
- `npx eslint harness/shakeout/signin_load.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:signin-load` runs to a verdict: exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.

## observation contract

### UI driving steps

- Six streaming panes; open a pane; open its model picker and pick the scripted CLI; type twenty characters into the card; let the script exit; start a second card and cancel it.

### Expected log substrings

- The gate's own lines, one per step with its bound and time, and the stdin peak.

### Expected runtime signals

- `CLI_STATUS_CHECKED` authed false, `CLI_LOGIN_PROMPTED`, `CLI_LOGIN_FINISHED` signed_in or failed, and dismissed for the cancel, in the card's pane.

### Expected screenshot / visual state

- One screenshot of the card with the typed bytes echoed.

## done criteria

The sign-in card's stream and per-key requests are loaded against the real daemon with the pool full, and stage 6 has the gate that must keep passing.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the card, the routes and the scripted child.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
