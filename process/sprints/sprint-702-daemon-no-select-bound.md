# Sprint 702 — the daemon watches descriptors without select's 1024 bound, and logs a refused accept

```yaml
---
id: 702
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 698)
---
```

## scope

Card 698 capped the daemon's open-file limit at 1024 because `server.py` calls `select.select` on a pty master (`_cli_pty_start` `_drain`) and on a watch stream's socket (`_files_watch`), and `select` raises `ValueError` for a descriptor of 1024 or more (`FD_SETSIZE`). That cap is a limit the refactor must not leave. Replace both calls with `selectors.DefaultSelector` (kqueue on macOS, no `FD_SETSIZE` bound), with the same timeouts and the same behaviour, and raise `OPEN_FILE_LIMIT_CAP` to 10240 (`OPEN_MAX`, `sys/syslimits.h`; `man setrlimit`). Grep `server.py` and the kernel code the daemon runs (`../substrate/src`) for every other `select.select` or `poll` on a descriptor the daemon owns, and convert each.

Also: `socketserver` swallows an `accept()` `OSError` (card 698 found 52 connections dropped with no word). Override the server's `get_request` (or `handle_error`) so an `EMFILE`/`ENFILE` on accept prints one line per burst (not per failure) to the daemon's stdout, naming the errno and the current soft limit.

Verifiable property: a descriptor numbered above 1100 is watched correctly by both converted paths (the test opens filler descriptors first, then runs a pty drain and a watch stream); with the limit forced low, a burst of refused accepts writes exactly one log line.

## prerequisites

- 698 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail, card 698's entry; `server.py` (`_raise_open_file_limit`, `_cli_pty_start`, `_files_watch`, `AppHTTPServer`); `tests/test_daemon_open_file_limit.py`, `tests/test_pty_routes_characterization.py`, `tests/test_file_routes_characterization.py`.
- Python 3.14 `selectors` docs.

## signal contract

### Emits

None (log lines).

### Invariants

- The pty and file-route characterization tests (cards 652, 653) pass unchanged.

## artifact contract

### Files created or modified

- `server.py` (modified); `tests/test_daemon_descriptor_bound.py` (created). Kernel files only if the grep finds a `select` the daemon runs (named in the report).

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_daemon_descriptor_bound.py tests/test_daemon_open_file_limit.py tests/test_pty_routes_characterization.py tests/test_file_routes_characterization.py -q` exits 0; ruff and mypy on `server.py` exit 0.

## observation contract

- The descriptor numbers watched; the one log line for a refused-accept burst.

## done criteria

The daemon has no descriptor bound short of the operating system's.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers both select sites and the accept path.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (the daemon's descriptor bounds).
