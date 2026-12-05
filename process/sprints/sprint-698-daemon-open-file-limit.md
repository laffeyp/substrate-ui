# Sprint 698 — the daemon raises its open-file limit and refuses no connection at full load

```yaml
---
id: 698
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 675)
---
```

## scope

Every connection the window hosts hold is an open file in the daemon. A process launchd starts gets a soft limit of 256 (`launchctl limit maxfiles`); a shell may raise it, so the gates may never meet it. At four windows of six streaming panes the hosts hold up to 124 connections (card 675), and the daemon also holds record files, blobs, sockets to models and pty descriptors. At start, `server.py` raises `RLIMIT_NOFILE`'s soft limit to its hard limit (capped at a stated value, e.g. 10240, with the grounds), and logs both. Verifiable property: launched with a soft limit of 256 (`ulimit -n 256` before the daemon starts), the daemon reports the raised limit, and 300 connections held open at once against it all answer; with the raise removed (planted), the same test fails with `EMFILE` or a refused connection.

## prerequisites

- 675 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` ("Host pool size (sprint 675)"); `BLACKBOARD.md` tail, card 675's entry.
- `server.py` (startup); `resource` module docs (Python 3.14).

## signal contract

### Emits

- None new (a log line, no tag).

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status or tag compared as a bare string.

## artifact contract

### Files created or modified

- `server.py` (modified); `tests/test_daemon_open_file_limit.py` (created).

### Command exit codes

- `uv run python -m pytest tests/test_daemon_open_file_limit.py` exits 0; `ruff` on both files exits 0.

## observation contract

- The test's numbers: soft limit before and after; connections held; the planted failure's error.

## done criteria

The daemon can hold every connection the app can open.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code and the failing gate.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
