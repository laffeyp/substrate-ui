# Sprint 673 — end-to-end test: closing a pane releases its requests, and a request has a deadline

```yaml
---
id: 673
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gap: every row has no deadline and no cancel; card 665)
---
```

## scope

No request the window sends has a deadline or a cancel. `client.ts:17` declares `FetchOpts.timeoutMs` and `BrowserSubstrateClient.fetchJson` (`:45-84`) ignores it; `daemonFetch` passes `init` straight to `fetch`; no `AbortController` exists under `web/` outside tests. A pane that closes unmounts its component and drops its controller, and the requests it sent stay pending until the daemon answers. The design paper's stage 4 adds both ("each request carries a deadline and is cancelled when its pane or window closes", and a typed timeout). No gate checks either, in the app as it is or after stage 4. Card 661 r2's prototype checks a timeout in a throwaway copy.

The held request this card uses is one the daemon takes a long time to answer and that does not end with the session. The record generator of card 663 gives one: a `GET .../language` on a record large enough that the answer takes at least 10 s. (Closing a pane with a live session also sends `POST .../end`, `App.tsx:391`, which would end a held `POST .../turn` and hide the result.)

In the Electron shell from source, on the deterministic driver, with `PANES` (default 4) streaming panes as card 657 builds them:

1. **Close releases.** Open the large session in a further pane with the switch on, so its attach sends `/language`. While it computes, close the pane (⌘W). Assert: within 2 s the request ends in the window's network events (`requestfailed`, aborted, or its typed cancellation after stage 4) and the pool's occupancy falls by the pane's stream and the request. Today the request stays pending until the daemon answers, 10 s or more, and the gate exits 1 naming it.
2. **The deadline.** With `DEADLINE_MS` set (the value stage 4's card names; unset today, so this part is skipped and the gate says so), hold the same request without closing the pane and assert it ends at the deadline with the typed timeout, and the pane shows the failure and does not retry in a loop.
3. **A window reload releases.** Reload a window that holds the same pending request (`webContents.reload()`, as `main.ts:791` does) and assert the pool the other window shares is freed within 2 s.

Verifiable property: today the gate exits 1 on part 1, naming the request, its age at the close and the pool's occupancy before and after; with the pane closed first by a different path (`WINDOWS=1`, no held request) it exits 0. It runs as `npm run gate:close-cancel`, outside `gates:electron` until milestone 1, where it must pass with part 2 on and joins the chain.

## prerequisites

- 663 (its generator of the large record, in `harness/shakeout/lib/` or exported from `language_load.ts`), 657, 665.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole), `RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r4.md` ("The client seam", "Two kinds of host process"), `SEQUENCE-2026-12-05-connection-architecture-refactor-r5.md` (stage 4).
- `web/vm/client.ts`, `web/vm/daemon.ts`, `web/vm/pane_registry.ts` (`close`), `web/app/App.tsx` (the pane close path, `:385-395`).
- `harness/shakeout/language_load.ts` (once 663 is built), `connection_budget.ts`, `harness/shakeout/lib/`.

## signal contract

### Emits

None new. Reads `STREAM_CLOSED`, `PANE_CLOSED` and the tags card 659 round 2 ratifies for a request timed out and a request cancelled, once they exist.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`.
- Nothing read from or written to `~/.substrate*`; the large record is generated at gate time and not committed.

## artifact contract

### Files created

- `harness/shakeout/close_and_cancel.ts`.

### Files modified

- `package.json`: `gate:close-cancel`.

### Content assertions

- The gate prints the request, its age at the close, and the pool's occupancy before and after.
- `npx eslint harness/shakeout/close_and_cancel.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:close-cancel` exits 1 today on part 1, naming the request; `WINDOWS=1` with no held request exits 0.

## observation contract

### UI driving steps

- Open the large session in its pane with the switch on; ⌘W on that pane; for part 3 reload a second window through the harness.

### Expected log substrings

- The gate's lines for each part: the request, its age, the pool before and after, and "deadline part skipped" when `DEADLINE_MS` is unset.

### Expected runtime signals

- `STREAM_CLOSED` for the closed pane; after stage 4, the request-cancelled tag with the pane's id.

### Expected screenshot / visual state

- None.

## done criteria

A closed pane's requests are shown to end, and stage 4's deadline has a gate that must turn green at milestone 1.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the client, the close path and the generator.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
