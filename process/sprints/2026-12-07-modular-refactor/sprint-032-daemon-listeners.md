---
id: 32
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 32 — the listeners in `daemon/listeners.py`

## scope

The three listener classes leave `server.py` for `daemon/listeners.py`:
- `_NamesRefusedAccepts`, the `TCPServer` that logs one line when `accept()` fails with EMFILE or ENFILE;
- `_UnixHTTPServer`, the Unix-socket server;
- `AppHTTPServer`, the TCP server.

`server.py`'s `main` imports the two servers back. `_UnixHTTPServer` is built in another module, so it becomes `UnixHTTPServer` (the recorded naming rule of 2026-12-08). `_NamesRefusedAccepts` is used only inside its new module and keeps its underscore. The daemon behaves exactly as before. This is the fourth of batch A8's five sprints (the plan's `daemon/listeners.py` row, section 3.1).

## prerequisites

- 31 (`do_GET` and `do_POST` over route tables)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (lines 23–118 and `main`'s uses of the listeners), `daemon/handler.py`'s imports, `daemon/exchange.py` line 59, `vulture_whitelist.py` lines 28–52, `.importlinter`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`. The baseline is 714 passed, 5 skipped, and the Supervisor runs the full suite after you report. Test files live under `tests/`.

## what the Supervisor checked before this card

- The three classes use, from `server.py`'s imports: `errno`, `resource`, `socket`, `socketserver`, `ThreadingHTTPServer`, `Any`, `App` (in the two `__init__` annotations) and `Handler`. `daemon.listeners` sits above `daemon.handler` in `.importlinter`'s layers (`(listeners) | (process)`), so it may import both `daemon.handler` and `daemon.app_state`.
- After the move, `server.py` no longer uses `errno`, `socket`, `socketserver`, `ThreadingHTTPServer` or `Handler`. It still uses `resource` and `Any`, through the open-file limit and `main`.
- `tests/test_daemon_descriptor_bound.py` lines 222, 232, 236 and 244 patch `server.socketserver.TCPServer`, which stops resolving once `server.py` no longer imports `socketserver`. Patching `socketserver.TCPServer` patches the same class, since every module shares one `socketserver`.
- Tests build the servers as `server.AppHTTPServer` and `server._UnixHTTPServer`:
  - `tests/_serving.py` line 25;
  - `test_daemon_descriptor_bound.py` line 218;
  - `test_daemon_listen_queue.py` lines 97–171;
  - `test_daemon_open_file_limit.py` lines 49 and 59, in a launcher string;
  - `test_server_uds_transport.py` lines 51 and 58.

  `server.py` keeps both names through its import, so `server.AppHTTPServer` holds. `server._UnixHTTPServer` changes with the rename.
- Comments that name `_UnixHTTPServer`:
  - `daemon/exchange.py` line 59, the docstring of `Exchange.app`;
  - `vulture_whitelist.py` lines 33, 37 and 51.

  Line 37 also says the docstring is in `server.py`, which the move makes wrong. `scripts/check_server_refs.py` flags none of them today, because no listener name follows `server.py`.

## the two commits, in this order

1. **The move.** Add **`daemon/listeners.py`**, with the module docstring `"""The listeners: the TCP and Unix-socket servers the handler answers on."""` (76 characters with its quotes). It holds `_NamesRefusedAccepts`, `_UnixHTTPServer` and `AppHTTPServer` unchanged, in that order, with the imports they use. In `server.py`, the three classes are gone, and `from daemon.listeners import AppHTTPServer, _UnixHTTPServer` takes their place. Ruff removes the imports only the classes used.
   - `vulture_whitelist.py` line 37: `(its docstring, server.py)` becomes `(its docstring, daemon/listeners.py)`.
   - `tests/test_daemon_descriptor_bound.py`: import `socketserver`, and make the four patches `socketserver.TCPServer`.

   Tests: `test_daemon_descriptor_bound.py`, `test_daemon_listen_queue.py`, `test_daemon_open_file_limit.py`, `test_server_uds_transport.py`, `test_server.py`, `test_server_security_boundary_110.py`, `test_server_composition_111.py`, `test_server_daemon_shutdown.py`. Commit: `daemon/listeners.py: the three listener classes, from server.py`.
2. **The rename.** `_UnixHTTPServer` becomes `UnixHTTPServer` at every use: in `daemon/listeners.py` (the class and the comment on `AppHTTPServer`'s `request_queue_size`), in `server.py`'s import and `main`, in the tests that name it, in `daemon/exchange.py` line 59, and in `vulture_whitelist.py` lines 33, 37 and 51. Nothing else changes. Tests: the same eight files. Commit: `daemon/listeners.py: _UnixHTTPServer named UnixHTTPServer, used from server.py`.

## the rules of the move

- The classes move with their bodies, docstrings, comments and attributes unchanged, in their order.
- In commit 1, the only change to a test is the `socketserver` patch target. In commit 2, the only change is the name.
- `daemon/listeners.py` never imports `daemon.process` or `server`; `lint-imports` checks it.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write is the module docstring this card gives and the comment edits it names.

## signal contract

### Emits

- none. The listeners emit no signal.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- The daemon's first stdout line is still `substrate-ui port=<n>`, and the `accept refused:` line still prints once per run of EMFILE or ENFILE failures.

## artifact contract

### Files created

- `daemon/listeners.py`

### Files modified

- `server.py`, `daemon/exchange.py`, `vulture_whitelist.py`, and the test files named above

### Content assertions

- `grep -cE '^class ' server.py` prints 0.
- `grep -c '^class ' daemon/listeners.py` prints 3.
- `git grep -c '_UnixHTTPServer' -- ':!process' ':!runs' ':!BLACKBOARD.md'` prints nothing after commit 2.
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

The Supervisor runs these after the sprint, each alone, along with `npm run test:py`; the builder does not. Every request arrives through a listener.

### UI driving steps

- `lifecycle_gates.ts` boots, binds and quits.
- `window_host_isolation.ts` drives the Unix socket.
- `csp_holds.ts` drives the static page over TCP.
- `npm run gate:daemon-fetch` holds kept-alive connections.
- `npm run gate:many-windows` drives four windows of streams, if the script exists; otherwise the Supervisor runs `connection_load.ts`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `SERVER_STARTED` and `TRACE_OPENED`, then `SERVER_STOPPED` at quit, as `lifecycle_gates` checks.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The three classes live in `daemon/listeners.py`, and `server.py` imports `AppHTTPServer` and `UnixHTTPServer` for `main`. No file outside the records names `_UnixHTTPServer`. Every command returns its expected code. The two commits are on `origin/modular-refactor` with the messages above, and no background process is left running at report time.

## notes

- You are the builder. The Supervisor grades your work and records it, including the canonical home registry's row. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report. It gives:
  - each commit's hash and files;
  - each command with its exit code and output tail;
  - any test you changed, and how;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three classes of 58 lines, a move and a rename.
- [x] `context_files` covers what the builder needs. The pre-checks name every test that builds or patches a listener and every comment that names one.
- [x] Signal contract: no tag; the two stdout invariants named.
- [x] Artifact contract is gradable: class counts, the old name's absence, the comment-path check.
- [x] Observation contract present: boot, the socket, TCP, kept-alive connections, many windows; the full suite by the Supervisor.
- [ ] Sprint sweet spot: the rename touches eight files with one name. Logged in the hand-author log when the sprint closes.
