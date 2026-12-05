# Sprint 674 — the daemon accepts every connection a host opens at once

```yaml
---
id: 674
status: pending
phase: connection refactor stage 3
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (added by sequence r5)
---
```

## scope

Both of the daemon's listeners keep socketserver's default `request_queue_size` of 5: `_UnixHTTPServer` (`server.py:120`) and `AppHTTPServer` (`:275`). Chromium's six-connection pool hid it. The prototype (card 661 r2, `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md`) saw about 30 of 50 simultaneous connects to `daemon.sock` refused with `ECONNREFUSED`. A stand-alone server of the same class refused 19 of 50 at a queue of 5 and 0 of 200 at 128.

Set `request_queue_size = socket.SOMAXCONN` on both classes. This machine's value is 128 (`sysctl kern.ipc.somaxconn`). The design paper's round 4 rules out pacing or retrying connects in the hosts, so the fix is here.

Verifiable property: a test opens 200 simultaneous connections to each listener (the Unix socket and the TCP port) of a server built as `main()` builds it, sends `GET /` on each, and gets 200 answers with none refused. The same test against the classes with the queue at 5 shows refusals, which proves the test can fail.

This changes no answer the window sees. It only stops refusing connections the window's current six-connection traffic never opens.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r4.md` ("The daemon's listen queue").
- `process/planning/2026-12-04-connection-architecture-refactor/prototype/RESULTS.md` and `runs/backlog_probe.txt`.
- `server.py` (`:110–140`, `:270–290`, `main()`'s listener setup near `:7284`).

## signal contract

### Emits

None new.

### Invariants

- No answer, status or signal changes.

## artifact contract

### Files created or modified

- `server.py` (modified): `request_queue_size = socket.SOMAXCONN` on `_UnixHTTPServer` and `AppHTTPServer`.
- `tests/test_daemon_listen_queue.py` (created).

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_daemon_listen_queue.py -q -p no:cacheprovider` exits 0.
- `uv run --project ../substrate ruff check` and `ruff format --check` on the two files exit 0.

## observation contract

- The test's own counts: connects attempted, accepted and refused, per listener, before and after the change.

## done criteria

The daemon accepts every connection a host opens at once, so stage 3's hosts need no pacing or retry.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers both listeners and the prototype's measurement.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
