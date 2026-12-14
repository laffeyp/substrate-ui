---
id: 237
card: daemon DM30
status: closed
phase: 6
pass_kind: functional
---

# Sprint 237 — a second daemon leaves the first daemon's store alone

## scope

A second daemon on the same store refuses to start before unlinking the first daemon's
socket, constructing the session registry or scanning manifests. The first daemon still
answers through its Unix socket and its running session remains live. Implement the
guard in server.py; DM5 later moves this process responsibility to its final home.

## prerequisites

Sprint 236 (master store-1) closed.

## context_files

Read only the SDD kit AGENTS.md, this card, additional supervisor instructions, and
relevant source. The user's builder reading rule overrides the kit's wider startup list.
- server.py; daemon/listeners.py; daemon/process.py
- orchestration/registry/catalog.py and record_status.py
- tests/_quit_daemon.py and _quit_stand_in_driver.py
- tests/test_server_uds_transport.py; tests/test_server_long_state_path_106.py
- command_line/daemon_client.py for the existing connection behavior

## signal contract

### Emits

No new product tag. A refused second startup prints a clear reason to stderr and exits
nonzero, suitable for electron-main M18 to report. It must not emit STORE_SCANNED.

### Consumes

Existing daemon startup and session trace events, the first daemon's HTTP answers and
the held session's manifest bytes.

### Invariants

One daemon owns a store, including when the configured socket differs or TCP fallback
is used. A stale socket after a dead process must not permanently prevent a restart.
The guard must not create a check-then-unlink race between simultaneous starts.
Only scratch stores, sockets, HOME folders and local deterministic/scripted drivers
are used by tests. Never interact with the installed app or real store.

## artifact contract

### Files created

- tests/test_second_daemon_refused.py

### Files modified

- server.py

### Content assertions

- First commit the failing test, recording its actual failure on the old code.
- Start one real daemon on a scratch store, hold a session in flight with the scripted
  driver, and snapshot its socket identity and manifest. Starting another on that store
  exits nonzero before the socket or manifest changes. The first socket still serves
  /api/applications and the original session remains running.
- Assert the refusal reason and absence of STORE_SCANNED for the second process.
- Ensure the guard protects the store's lifetime, not merely one socket path.
- Verify the same store can start again after the owning process exits, including an
  abandoned socket. Existing long-path TCP fallback remains operational.
- Do not import server in new tests to exercise only a helper: drive the real entry point.
- Keep source files under 500 lines at 100 columns; full-word names; only a descriptive
  file header, tool directives and command help docstrings. Do not raise baselines.

### Command exit codes

Minimal checks:
1. tests/test_second_daemon_refused.py: nonzero before fix, 0 afterwards.
2. tests/test_server_uds_transport.py and tests/test_server_long_state_path_106.py: 0.
3. Required commit hooks and targeted changed-file checks: 0.
No full Python suite, Electron suite, package build or whole-stage checks.

## observation contract

The regression test supplies the observation: two real processes, one store, first socket
still answering, unchanged first manifest and running session, second refusal before scan.
Report process exit codes, refusal text and the decisive assertions. Stop only processes
the test started. Preserve the initial red failure evidence outside git.

## done criteria

The held-session reproduction fails on the original startup and passes with the guard;
restart and existing transport tests pass. No other daemon refactor is included.

## notes

server.py currently calls App/install_registry before unconditionally unlinking the
socket. The guard must be placed earlier. Do not use daemon_client.is_running alone:
its TCP fallback can refer to a different store, and a connection probe alone is not
an exclusive lifetime claim. Also recognize an already answering daemon from the older
version, which does not yet acquire a new lock. The exact locking implementation is the builder's choice,
grounded in the installed standard library. A released claim must not unlink a lock
file in a way that lets concurrent starters lock different inodes.

## self-review checklist

- [x] One concept: exclusive daemon ownership of a store.
- [x] Regression is tested before implementation.
- [x] No new vocabulary; existing refusal evidence is explicit.
- [x] Source paths checked against the current checkout.
- [x] Two implementation/test files; minimal checks.
- [x] Full verification belongs at the stage integrator.

## where to work

Use only the worktree and branch named by the supervisor at dispatch.
Push each commit, including the intentionally red regression commit; never merge,
use --no-verify, reset shared work or stash another worker's changes. Stage explicit
files. Commit messages state the change without attribution. If a necessary file
outside the listed scope is discovered, report it before changing it.

## signal report

Report the red and green commits, exact commands, exits and test counts, the held-session
observation, and Rubber Duck observations for missing pairs, order, vocabulary, payload,
timing and tone. Leave closure to the supervisor. One card, then report and stop.


## builder report and supervisor review — 2026-12-13

Red commit a4b8b88438218b3abed60b551269ac330da2eaee: four failures, one pass.
Fix a3347d263e7f3f230c1ffdafc77793178fb2a008: five regression cases and four
existing transport cases pass. Both commits pushed with normal hooks. Only server.py
and tests/test_second_daemon_refused.py changed; no new signal, dependency or baseline.

The store directory is exclusively locked with nonblocking fcntl.flock until process
teardown, before registry construction or store scan. Default and configured Unix
sockets are checked before removal. The old answering-daemon case uses an answering
socket with a different store lock. Legacy TCP-only or unknown-custom-socket owners
cannot be identified reliably through these socket paths; upgraded owners are protected
by the store lock even when their socket differs or they use TCP fallback.

Observation: old startup emitted SERVER_STARTED (port 62128), TRACE_OPENED and
STORE_SCANNED (one found, one interrupted, zero parked/ended/skipped, 2 ms). The second
process remained alive and was killed by the test. Red output is preserved at
/var/folders/zy/6l9pgpls6fz1wmkf6m_5ct8m0000gn/T/dm30-red.DdMEDhFun0 .
After the fix the second process exits 1 with `another daemon already owns the store
at <store>`, announces no port and emits no STORE_SCANNED. The first socket keeps its
inode and device, serves /api/applications, and reports the held session running.
Its manifest bytes remain identical; the turn and scripted driver remain alive.
An abandoned socket is reclaimed on restart; HTTP serves and SIGTERM exits 0.

Commands, all from the paired builder UI worktree:
- `../substrate/.venv/bin/python -m pytest -q --tb=short tests/test_second_daemon_refused.py`
  exits 1 before and 0 after the fix (4 failed/1 passed, then 5 passed).
- `../substrate/.venv/bin/python -m pytest -q --tb=short tests/test_server_uds_transport.py tests/test_server_long_state_path_106.py`
  exits 0, 4 passed.
- `../substrate/.venv/bin/ruff check server.py tests/test_second_daemon_refused.py`
  and the same paths with `ruff format --check` exit 0.
- `../substrate/.venv/bin/ruff check server.py --select C901 --config "lint.mccabe.max-complexity=11"`
  exits 0 with the existing baseline unchanged.
- `../substrate/.venv/bin/python -m mypy --follow-imports=silent server.py tests/test_second_daemon_refused.py`
  exits 0.
- `git diff --check 0a5610a0..HEAD` exits 0. Normal commit hooks pass.

Supervisor read both changed files and independently ran all three targeted test files
in one command: exit 0, 9 passed in 6.60 seconds. Merge 911d2a4256c82810bbad8479e0cefa532f5390c1
is pushed with normal hooks. CI 49197576667 is pending; this card remains pending until
its result is reviewed.

Rubber Duck Pass: missing pairs, vocabulary gaps, timing surprises and tone anomalies
absent. The red startup's order violation and interrupted-session payload anomaly are
resolved here: ownership is established before registry scan, and answering sockets
are retained. No full local suite ran; stage-end verification remains outstanding.

## close

Closed 2026-12-13. Independent review and nine focused tests passed. Merge 911d2a42
is pushed; CI passed all four jobs: https://github.com/laffeyp/substrate-ui/actions/runs/49197576667 .
The report above records both contracts, runtime observation and Rubber Duck Pass.

## verification supplement

Reopened 2026-12-13 pending the omitted plan section 9 smallest-test selector. The
prior focused checks and CI remain valid; closure will be restored only after the
selected command completes successfully.

Selector completed: `npx tsx scripts/smallest_test_set.ts --base 0a5610a0 --run`
exited 0, 554 passed and five explicitly opt-in live-driver cases skipped in 327.64s.
Log /private/tmp/card-second-daemon-selected-tests.log. Closure restored 2026-12-13.
