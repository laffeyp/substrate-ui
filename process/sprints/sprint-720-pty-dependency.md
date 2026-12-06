# Sprint 720 — how the service host makes a pseudo-terminal

```yaml
---
id: 720
status: dropped
phase: connection refactor stage 6
pass_kind: bridge
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 6, written 2026-12-05 from sequence r8)
---
```

## scope

The daemon spawns a CLI's sign-in under a pty with Python's `pty.openpty()` and `subprocess.Popen`. Node has no pty in its standard library. Decide how the service host gets one, on measurement and source, not reputation: at least (a) `node-pty` (a native module: read its installed source or its repository at the version that builds against Electron 44.9.1's Node ABI, its rebuild step with electron-builder, its macOS code-signing and notarization needs, its maintenance record), (b) a small helper the service host runs that owns the pty (Python with the same `pty` calls the daemon uses, from the bundled runtime; or `/usr/bin/script`), speaking bytes over its stdio, (c) any other option the sources show. For each: what the CLI sees (a real tty: `isatty`, window size, `SIGWINCH`, echo), how bytes and exit status come back, failure modes, and what the packaged app must carry. Build a probe for the leading two that runs `claude`-style interactive prompts (a scripted fake CLI that reads a line with echo off, as `tests/test_pty_routes_characterization.py` uses) and compare byte streams with the daemon's. Record the decision as an agent-resolved entry and write the bridge mapping into `WORKING_AGREEMENT.md`; a new dependency is recorded there as the kit requires.

Verifiable property: the probe for the chosen option produces the same byte stream and exit status as the daemon's pty for card 653's scripted CLI; the bridge mapping and the decision exist.

## prerequisites

- Stage 5 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first; `TECHNIQUES.md` #32 and #46 (bridge mapping before a bridge sprint).
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail (the 2026-12-05 entry settling the open questions binds stage 6: close both pty descriptors on any spawn failure).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 6).
- `server.py` `_cli_pty_start`, `_cli_pty_write`, `_cli_pty_forget_later`, `_cli_pty_close`, the `/api/cli/<name>/pty/{start,stream,stdin,close}` routes and the CLI roster they read; `tests/test_pty_routes_characterization.py` (card 653) whole.
- `web/reveal/transcript/AuthPromptCard.tsx`; `web/vm/window_link.ts`, `web/vm/route_family.ts`; `electron/service_host/main.ts`, `files.ts` (the host-link op pattern), `search.ts` (the worker pattern); `electron/window_host/main.ts` (`MOVED_REQUESTS`, `MOVED_STREAMS`); `electron/main.ts` (`noteServiceReport`); `harness/file_service_parity.ts` (the parity method); `harness/shakeout/signin_load.ts`, `cli_login_signals.ts`.

## signal contract

### Emits

None (a probe and a decision).

### Invariants

- No product code changes.

## artifact contract

### Files created or modified

- `WORKING_AGREEMENT.md` (bridge mapping; dependency list if one is added); probes under `process/planning/2026-12-04-connection-architecture-refactor/prototype/pty/` (kept, throwaway).

### Command exit codes

- Each probe exits 0 and prints its byte-stream comparison.

## observation contract

- The comparison table per option: bytes equal, exit status, tty checks, packaged-app needs.

## done criteria

The way the service host makes a pty is chosen on measured evidence and written down.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the daemon's pty code and card 653.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
