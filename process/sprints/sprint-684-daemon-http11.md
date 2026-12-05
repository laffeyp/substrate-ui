# Sprint 684 — the daemon answers HTTP/1.1, so a host's connection serves its next request

```yaml
---
id: 684
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (added by sequence r8)
---
```

## scope

The daemon's `Handler` (`server.py`, the `BaseHTTPRequestHandler` subclass) sets no `protocol_version`, so it answers HTTP/1.0 and closes the connection after every answer (Python `http.server` documentation: `protocol_version` defaults to `"HTTP/1.0"`; with `"HTTP/1.1"` the handler keeps the connection open, and every answer must then carry `Content-Length` or close the connection). Card 680 measured 0 of 200 requests on a reused connection.

Set `protocol_version = "HTTP/1.1"` on the handler. Make every non-stream answer carry an exact `Content-Length`: find every place the handler writes a response (`_json`, `_error`, the static route, the file and bytes routes, every `send_response` site; list them in the Signal Report with line numbers) and fix any that does not. Make every streaming answer (the session stream, the by-path stream, the watch, the pty stream) send `Connection: close`, so it holds its connection to its end as today. In `electron/window_host/requests.ts`, retry once a request that fails with `ECONNRESET` before any byte of its answer, the case a reused socket the daemon closed produces.

Behaviour bar: every answer's status, headers that the window reads, and body bytes are unchanged; only connection reuse changes. Cards 652 (file routes), 653 (pty routes), 654 (re-read endpoints), 649's projection test and 656's window trace must pass unchanged.

Verifiable property: in `npm run test:window-host`, two sequential requests from one host go over one socket (Node's `request.reusedSocket` true on the second), and 200 requests over 64 sockets reuse them (reused count above 0); the characterization tests pass unchanged.

## prerequisites

- 680 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Node 24.22.0 `http` bridge mapping); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` ("How a host connects to the daemon").
- `server.py`: `Handler`, every `send_response` and `end_headers` site, `_json`, `_error`, `_static`, the stream handlers.
- `electron/window_host/requests.ts`, `harness/window_host_requests.ts`.
- `tests/test_file_routes_characterization.py`, `tests/test_pty_routes_characterization.py`, `tests/test_reread_endpoints_characterization.py`, `tests/test_api_record_projection.py`.

## signal contract

### Emits

None new.

### Invariants

- Every answer's status and body bytes unchanged.
- No tag outside the locked vocabulary.

## artifact contract

### Files created or modified

- `server.py` (modified).
- `electron/window_host/requests.ts` (modified): the retry-once on `ECONNRESET`, and `harness/window_host_requests.ts`'s reuse checks if the test file needs them (named in the report).

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_file_routes_characterization.py tests/test_pty_routes_characterization.py tests/test_reread_endpoints_characterization.py tests/test_api_record_projection.py -q -p no:cacheprovider` exits 0.
- `npm run test:window-host` exits 0 with reuse counted.
- `npm run gate:window-trace` exits 0.

## observation contract

- The test's reuse counts before and after; the list of response sites and what each sends for length and connection.

## done criteria

A host's connection to the daemon serves its next request, so the pool card 675 sizes is a pool of reused connections.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers every response site and the characterization that proves nothing changed.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
