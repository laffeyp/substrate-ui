# Sprint 721 — the sign-in terminal runs in the service host

```yaml
---
id: 721
status: pending
phase: connection refactor stage 6
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 6, written 2026-12-05 from sequence r8)
---
```

## scope

Move `/api/cli/<name>/pty/{start,stream,stdin,close}` to the service host with the pty card 720 chose: start (the CLI roster lookup, the 404 for a missing binary, the 500 for a spawn error), the byte stream (the daemon's exact SSE frames: base64 data, `event: exit` with its status, the close), stdin, close, and the session table's lifetime and forget-later timing. On any spawn failure both pty descriptors (or the helper) are closed, which the daemon does not do (the 2026-12-05 decision): state it as the one deliberate difference and test it. The window host routes these by its moved tables; refusals the service host cannot answer as the daemon does go to the daemon. Main writes the moved tags (`CLI_LOGIN_*` the daemon writes for these routes, read them) with a vocabulary patch bump. A parity harness `harness/pty_parity.ts` runs card 653's cases against the daemon and the service host and compares bytes. Two windows signing in at once each get their own pty.

Verifiable property: card 653's cases byte-equal on both (except the descriptor fix); `gate:signin-load` (node and window turns), `cli_login_signals`, `gate:daemon-events` pass with no daemon pty request (card 697's relay); a refused start leaks no descriptor (count open descriptors of the service host before and after ten refused starts).

## prerequisites

- 720.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first; `TECHNIQUES.md` #32 and #46 (bridge mapping before a bridge sprint).
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail (the 2026-12-05 entry settling the open questions binds stage 6: close both pty descriptors on any spawn failure).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 6).
- `server.py` `_cli_pty_start`, `_cli_pty_write`, `_cli_pty_forget_later`, `_cli_pty_close`, the `/api/cli/<name>/pty/{start,stream,stdin,close}` routes and the CLI roster they read; `tests/test_pty_routes_characterization.py` (card 653) whole.
- `web/reveal/transcript/AuthPromptCard.tsx`; `web/vm/window_link.ts`, `web/vm/route_family.ts`; `electron/service_host/main.ts`, `files.ts` (the host-link op pattern), `search.ts` (the worker pattern); `electron/window_host/main.ts` (`MOVED_REQUESTS`, `MOVED_STREAMS`); `electron/main.ts` (`noteServiceReport`); `harness/file_service_parity.ts` (the parity method); `harness/shakeout/signin_load.ts`, `cli_login_signals.ts`.

## signal contract

### Emits

- The pty routes' existing tags, written by main from the service host's report; `emit_site` moves are a typed proposal and a patch bump in this card.

### Invariants

- Behaviour preserved except the stated descriptor fix; no tag outside the vocabulary; no status compared as a bare string; the shipped CSP stays enforced.

## artifact contract

### Files created or modified

- `electron/service_host/pty.ts` (created, with its canonical-home row), `electron/window_host/main.ts` (moved tables), `electron/main.ts` (tags), `harness/pty_parity.ts` (created), `package.json` (`test:pty-parity`), the vocabulary files; the packaging config if card 720's choice needs it.

### Command exit codes

- `npm run build`, `npm run test:pty-parity`, `gate:signin-load` (both turn modes), `cli_login_signals`, `gate:daemon-events`, `gate:host-isolation` (a service-host kill ends a sign-in as the daemon's death did) exit 0; with routing removed (planted) the sign-in gates fail naming daemon pty requests.

## observation contract

- The parity table; the descriptor counts; the echo times under `gate:signin-load` against card 691's 8–151 ms.

## done criteria

Signing in to a CLI never reaches the daemon.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the daemon routes, card 653 and the host patterns.
- [x] Existing tags; emit_site moves proposed.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (the pty route group).
