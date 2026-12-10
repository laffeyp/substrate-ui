---
id: 33
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 33 — the open-file limit and the quit in `daemon/process.py`

## scope

What `main` alone calls leaves `server.py` for `daemon/process.py`:
- the open-file limit: `OPEN_FILE_LIMIT_CAP`, `_kern_maxfilesperproc` and `_raise_open_file_limit`;
- the quit machinery nested in `main` today: `_say`, `_shutdown_sequence`, `_claim_shutdown` with its lock and hard-exit timer, the self-pipe with its SIGTERM handler and waiter thread, and the parent watchdog with `_app_alive`.

The nested functions become module-level functions that take the `App`, the two servers and the socket path as arguments. `main` keeps:
- its arguments;
- the boot scan;
- binding both listeners;
- the port readback;
- the serve loop.

`_raise_open_file_limit` is called from `server.py`, so it becomes `raise_open_file_limit` (the recorded naming rule of 2026-12-08). The daemon behaves exactly as before. This is the last of batch A8's five sprints (the plan's `daemon/process.py` row, section 3.1). After it, `server.py` holds `main`.

## prerequisites

- 32 (the listeners in `daemon/listeners.py`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (all of it), `daemon/sessions/lifecycle.py` (`SHUTDOWN_HARD_DEADLINE_S`, `shutdown_all_sessions`), `daemon/app_state.py` (`App.shutdown_started`), `.importlinter`, `scripts/complexity_baseline.json`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`. The baseline is 714 passed, 5 skipped, and the Supervisor runs the full suite after you report. Test files live under `tests/`.

## what the Supervisor checked before this card

- **The layers.** `.importlinter` puts `daemon.listeners` and `daemon.process` side by side (`(listeners) | (process)`), and siblings import nothing from each other. So `daemon/process.py` never imports `daemon.listeners`. It types the two servers as `socketserver.BaseServer`, the class that defines `shutdown()`, which both listeners derive from. It may import `daemon.sessions.lifecycle`, `daemon.app_state` and `daemon.trace`.
- **Tests that patch the open-file limit.** Launcher strings in `tests/test_daemon_descriptor_bound.py` (line 260) and `tests/test_daemon_open_file_limit.py` (line 45) set `server._raise_open_file_limit` and then call `server.main()`. That patch takes effect because `main` looks the name up in `server`'s globals. `server.py` imports the function, so the lookup still lands in `server`'s globals after the move.
- `tests/test_daemon_open_file_limit.py` lines 216–222 also read three names: `server._raise_open_file_limit()`, `server.OPEN_FILE_LIMIT_CAP` and `server._kern_maxfilesperproc()`. After the move, `server.py` uses only the first of the three, so the test reads the other two from `daemon.process`.
- **The deadline.** No test patches `SHUTDOWN_HARD_DEADLINE_S` or any part of the quit. `main` copies the deadline into a local today (`_SHUTDOWN_HARD_DEADLINE_S = SHUTDOWN_HARD_DEADLINE_S`). `_claim_shutdown` reads `SHUTDOWN_HARD_DEADLINE_S` imported from `daemon.sessions.lifecycle`, which is the same value.
- **Tests that drive the quit.** Each starts the daemon as a process:
  - `tests/test_server_sigterm_109.py` sends SIGTERM.
  - `tests/test_server_orphan_reaper_515.py` passes a dead `SUBSTRATE_PARENT_PID`.

  The waiter thread is named `shutdown-waiter`; the watchdog thread has no name. Both keep those.
- **The lock.** `_claim_shutdown`'s lock is made once per `main` call today. A module-level `threading.Lock()` gives one per process, the same thing for a daemon that runs `main` once.
- **The baseline.** `scripts/complexity_baseline.json` has `main` on `server.py` at 31.

## the three commits, in this order

1. **The limit.** Add **`daemon/process.py`**, with the module docstring `"""The daemon process: its open-file limit, and its quit on SIGTERM or the app's death."""`. It holds `OPEN_FILE_LIMIT_CAP` with the comment above it, `_kern_maxfilesperproc` and `_raise_open_file_limit`, unchanged and in that order. `server.py` imports `_raise_open_file_limit` from it; ruff removes what only the three used. In `tests/test_daemon_open_file_limit.py`, add `from daemon import process as daemon_process`, and change `server.OPEN_FILE_LIMIT_CAP` and `server._kern_maxfilesperproc` to `daemon_process.OPEN_FILE_LIMIT_CAP` and `daemon_process._kern_maxfilesperproc`. Tests: `test_daemon_open_file_limit.py`, `test_daemon_descriptor_bound.py`, `test_server_composition_111.py`. Commit: `daemon/process.py: the open-file limit, from server.py`.
2. **The quit.** In `daemon/process.py`, after the limit, add these module-level functions, in this order:
   - `_say(msg)`, its body and comment unchanged.
   - `_shutdown_sequence(app: App, srv: BaseServer, uds_srv: BaseServer | None)`, its docstring and body unchanged; it reads `app`, `srv` and `uds_srv` from its arguments.
   - `_SHUTDOWN_CLAIM_LOCK = threading.Lock()`.
   - `_claim_shutdown(app: App) -> bool`, its docstring and body unchanged. It uses `_SHUTDOWN_CLAIM_LOCK` and `SHUTDOWN_HARD_DEADLINE_S` in place of the two locals.
   - `install_sigterm_quit(app: App, srv: BaseServer, uds_srv: BaseServer | None) -> None`, with the docstring `"""Quit on SIGTERM: the handler writes a byte to a pipe; a waiter thread runs the quit."""`. Its body is `main`'s lines from the self-pipe comment to `signal.signal(...)`: the pipe, the nested `_sigterm_handler` and `_shutdown_waiter` with their comments, the waiter thread's start, and the handler's install.
   - `_app_alive(app_pid: int | None) -> bool`, its body unchanged.
   - `_ppid_watchdog(app, srv, uds_srv, uds_path: Path, parent_pid_at_start: int, app_pid: int | None)`, its body and comments unchanged.
   - `start_parent_watchdog(app: App, srv: BaseServer, uds_srv: BaseServer | None, uds_path: Path) -> None`, with the docstring `"""Start the thread that quits when the parent process or the app is gone."""`. Its body is `main`'s watchdog comments, `parent_pid_at_start`, and the `app_pid` read with its `try`, then the thread start, `threading.Thread(target=_ppid_watchdog, args=(...), daemon=True).start()`.

   `App` comes in under `if TYPE_CHECKING:`, as the domain modules bring it in. In `main`:
   - the nested functions and locals are gone;
   - `install_sigterm_quit(app, srv, uds_srv)` and `start_parent_watchdog(app, srv, uds_srv, uds_path)` take their place, at the same point and in that order;
   - nothing else in `main` changes.

   Ruff removes the imports `main` no longer uses. In `scripts/complexity_baseline.json`, `main` loses its entry if it measures 10 or under; otherwise it keeps the entry at its new value. A new function over 10 is not added to the baseline: say so in your report, and stop. Tests: `test_server_sigterm_109.py`, `test_server_orphan_reaper_515.py`, `test_server_daemon_shutdown.py`, `test_quit_queued_turn_699.py`, `test_quit_clocks_519.py`, `test_server_composition_111.py`, `test_daemon_descriptor_bound.py`. Commit: `daemon/process.py: the quit on SIGTERM and on the app's death, from main's nested functions`.
3. **The rename.** `_raise_open_file_limit` becomes `raise_open_file_limit` everywhere it is used:
   - in `daemon/process.py`;
   - in `server.py`'s import and `main`;
   - in the two launcher strings;
   - in `tests/test_daemon_open_file_limit.py`, at line 8 of its docstring and at line 216.

   Nothing else changes. Tests: `test_daemon_open_file_limit.py`, `test_daemon_descriptor_bound.py`. Commit: `daemon/process.py: _raise_open_file_limit named raise_open_file_limit, used from server.py`.

## the rules

- Every body, docstring, comment and `# noqa` code moves unchanged. The only change inside a body is a closure variable that becomes a parameter, read by the same name.
- The order of what `main` does is unchanged:
  1. the limit;
  2. `release_python_home`;
  3. the fault hooks;
  4. arguments, the config, the `App`, the catalog;
  5. both listeners;
  6. the readback and the summary;
  7. `SERVER_STARTED` and `TRACE_OPENED`;
  8. the UDS serve thread and the boot scan thread;
  9. the SIGTERM quit;
  10. the watchdog;
  11. the serve loop and its `finally`.
- `daemon/process.py` never imports `daemon.listeners` or `server`; `lint-imports` checks it.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write is the module docstring and the two function docstrings this card gives.

## signal contract

### Emits

- none new. `SERVER_STOPPED` is still emitted by `_shutdown_sequence`, after the sweep and before `TRACE.flush_loss()`.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- On SIGTERM, the daemon logs `SIGTERM received; ending sessions cleanly...`, then the `shutdown:` line, and exits 0. When its parent dies, it logs `parent process died` and exits 0. The hard-exit timer is armed once, on the first claim.

## artifact contract

### Files created

- `daemon/process.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, `tests/test_daemon_open_file_limit.py`, `tests/test_daemon_descriptor_bound.py`

### Content assertions

- `grep -cE '^    def ' server.py` prints 1 (the nested `_run_boot_scan`; the plan's `daemon/process.py` row leaves the boot scan in `main`).
- `grep -cE '^def ' server.py` prints 1 (`main`).
- `git grep -c '_raise_open_file_limit' -- ':!process' ':!runs' ':!BLACKBOARD.md'` prints nothing after commit 3.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run each command from the repository root before each commit. Report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- These return 0:
  - `uv run --project ../substrate ruff check .`
  - `uv run --project ../substrate ruff format --check .`
  - `uv run --project ../substrate mypy server.py daemon`
  - `uv run --project ../substrate lint-imports`
  - `uv run --project ../substrate python scripts/check_complexity.py`
  - `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`
- `uv run --project ../substrate python -m pytest <the commit's test files, with tests/> -q -p no:cacheprovider` returns 0.

## observation contract

The Supervisor runs these after the sprint, each alone, along with `npm run test:py`; the builder does not. Every boot and quit passes through the moved code.

### UI driving steps

- `lifecycle_gates.ts` boots and quits the app.
- `npm run gate:close-cancel` closes while turns run.
- `orphan_reaper` (or the gate that kills the parent, as `harness/shakeout` names it) checks that the daemon leaves when the app dies.
- `npm run gate:daemon-fetch` exercises the serving daemon.
- `npm run gate:windows` exercises four windows.
- A packaged build (`npm run dist`, or the packaged gate the plan names for chain A's end) is left for chain A's end, as the breakdown has it.

### Expected log substrings

- `SIGTERM received; ending sessions cleanly...`, `shutdown: ended=`, each gate's pass line, and exit 0.

### Expected runtime signals

- `SERVER_STARTED`, `TRACE_OPENED`, `STORE_SCANNED`, then `SERVER_STOPPED` at quit, as `lifecycle_gates` checks.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`daemon/process.py` holds the open-file limit and the quit. `server.py` holds `main` alone, calling `raise_open_file_limit`, `install_sigterm_quit` and `start_parent_watchdog`. Every command returns its expected code. The three commits are on `origin/modular-refactor` with the messages above, and no background process is left running at report time.

## notes

- You are the builder. The Supervisor grades your work and records it, including the canonical home registry's row. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report. It gives:
  - each commit's hash and files;
  - each command with its exit code and output tail;
  - `main`'s complexity and line count, before and after;
  - the baseline's change;
  - any test you changed, and how;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three names moved, seven nested functions made module-level, one rename.
- [x] `context_files` covers what the builder needs. The pre-checks name the sibling-layer limit, the launcher patches and the subprocess quit tests.
- [x] Signal contract: `SERVER_STOPPED`'s place in the quit named, and the stdout lines the tests read.
- [x] Artifact contract is gradable: function counts in `server.py`, the old name's absence, the comment-path check.
- [x] Observation contract present: boot and quit, close during turns, the parent's death, load; the full suite by the Supervisor.
- [ ] Sprint sweet spot: `server.py` and the new module, plus two tests' names. Logged in the hand-author log when the sprint closes.
