# Sprint 680 — the window host's connection to the daemon: streams, reused connections, deadlines

```yaml
---
id: 680
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 3, written 2026-12-05 from sequence r7)
---
```

## scope

Create `electron/window_host/requests.ts`, used by the window host, with no window wiring yet. It opens record streams to the daemon with Node `http` over `daemon.sock` (`SUBSTRATE_DAEMON_SOCK` or `<SUBSTRATE_HOME>/daemon.sock`, `server.py:7181`): `/api/session/<id>/events` with `since_seq`, honouring the `end` event, and the by-path stream ending in `error` when the socket ends without `end`, exactly as 651's captures record. Short requests go through one `http.Agent` with `keepAlive: true` and a socket count set from a constant card 675 will replace. Every request carries a deadline (an `AbortController` on a timer; the `timeout` option is not a deadline, bridge mapping 660 r2), answers a typed `timeout` or `cancelled` distinguished by `error.cause`, and retries a refused connect with backoff from 10 ms inside its deadline, counting the retries. Verifiable property: a Node test against a daemon started on fixture records receives 651's envelopes for all three committed records with zero differences, a 100 ms deadline on a held route answers typed timeout, and 100 requests at once all answer with no refusal surfacing.

## prerequisites

- 674 (built). Can run beside 677–679: it touches only its own files.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the bridge mappings "Electron 44.9.1: utility processes and ports" and "Node 24.22.0: `http` over a Unix socket", and the canonical home rows for `electron/window_host/`, `electron/service_host/`, `web/vm/electron_client.ts`); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` ("Two kinds of host process", "How a host connects to the daemon") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 3).
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and the prototype files it names (`main.cjs`, `window_host.cjs`, `service_host.cjs`, `preload.cjs`): the measured shape this card builds in the app.
- `harness/golden_master.ts` and `harness/fixtures/golden_master/`; `server.py` `_session_events` and `_record_events_by_path`.

## signal contract

### Emits

- `REQUEST_TIMED_OUT` and `REQUEST_CANCELLED` are emitted in stage 4, when requests reach panes; this card only produces the typed results.

### Invariants

- No tag outside `web/vm/signals/versions/current.json` (0.77); a tag that gains its emit site leaves `web/vm/signals/unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows today is unchanged except where the scope names an addition.

## artifact contract

### Files created or modified

- `electron/window_host/requests.ts` (created).
- `harness/window_host_requests.ts` (created): the Node test, run as `npm run test:window-host` (script added).

### Command exit codes

- `npm run test:window-host` exits 0; `npx eslint` and the electron `tsc` on the files exit 0.

## observation contract

- The test's own output: envelopes compared, the deadline result, the 100-request burst with refusals and retries counted.

## done criteria

The window host can carry streams and requests to the daemon the way the prototype proved, with deadlines.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the prototype's measured shape and the bridge mappings.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
