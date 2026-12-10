---
id: 30
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 30 — `Handler` in `daemon/handler.py`

## scope

`Handler(Exchange)`, the class whose five methods (`do_GET`, `do_POST`, `do_PUT`, `do_PATCH`, `do_DELETE`) send each request to the route function that answers it, leaves `server.py` for `daemon/handler.py`. `server.py` imports `Handler` back, because the two listener classes still in it serve with it. The daemon behaves exactly as before. This is the second of batch A8's five sprints (the plan's `daemon/handler.py` row, section 3.1); sprint 31 turns each `do_*` method's chain of `if` branches into a route table, as that row asks.

## prerequisites

- 29 (`App` in `daemon/app_state.py`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (the class `Handler`, lines 192–480, and its imports), `daemon/exchange.py`, `.importlinter`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 643 passed, 5 skipped, and the Supervisor runs the full suite after you report. Test files live under `tests/`; give pytest the `tests/` path.

## what the Supervisor checked before this card

- `Handler` uses no other `server.py` name: every name its five methods call is a route function, a plumbing member of `Exchange`, or a standard-library name, all imported into `server.py` today. `_UnixHTTPServer` and `AppHTTPServer`, which stay in `server.py` until sprint 32, use `Handler`.
- `API_REFUSED.cause` for an unknown route is `do_<METHOD>:<line>`, which `tests/test_server_signals.py` line 118 pins as `r"do_POST:\d+"`: the function name is unchanged by the move, only the line. Each `do_*` keeps its own 404 and its own `except` boundary.
- `tests/_serving.py` names `server.Handler` in its docstring only; no test reads `server.Handler` in code. No comment outside the frozen vocabulary and the records pairs `server.py` with `Handler`. No baseline entry names it.

## the one commit

**`daemon/handler.py`**, module docstring `"""The handler: each HTTP method's dispatch to the route that answers the request."""` (85 characters with its quotes). It holds `Handler(Exchange)` unchanged, with the imports its five methods use: `Exchange` and `BodyTooLarge` from `daemon.exchange`, every route function from its module, and the standard-library names (`functools`, `re`, `traceback`, `urllib.parse`, `pathlib`, …) as the methods use them. In `server.py`, `Handler` is gone and `from daemon.handler import Handler` takes its place; ruff removes the imports only `Handler` used, the route functions among them. Tests: `test_server_signals.py`, `test_server.py`, `test_server_security_boundary_110.py`, `test_server_uds_transport.py`, `test_file_routes_characterization.py`, `test_server_session_create.py`, `test_server_faults.py`. Commit: `daemon/handler.py: the handler's dispatch, from server.py`.

## the rules of the move

- `Handler` moves with its five methods, their bodies, docstrings, comments and `# noqa` codes unchanged, and in their order.
- No name changes. The route tables come in sprint 31.
- `daemon/handler.py` sits in the `handler` layer: it may import `daemon.app_state`, `daemon.sessions`, `daemon.runs` and everything below, never `daemon.listeners`, `daemon.process` or `server`. `lint-imports` checks it.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If `Handler` uses a `server.py` name, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED.cause` for an unknown route stays `do_<METHOD>:<line>`.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/handler.py`

### Files modified

- `server.py`, the test files named above if the move reaches them

### Content assertions

- `grep -c '^class Handler' server.py` prints 0.
- `grep -c '^class Handler(Exchange):' daemon/handler.py` prints 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before the commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files, with tests/> -q -p no:cacheprovider` returns 0.

## observation contract

The Supervisor runs these after the sprint, each alone, and `npm run test:py`; you do not. Every request passes through `Handler`.

### UI driving steps

- `lifecycle_gates.ts` boots and quits the daemon; `fault_signals.ts` and `invariant_signals.ts` drive refusals, faults and the ordering rules; `stream_resume.ts` drives a `do_GET` stream; `editor_tree.ts` and `editor_save.ts` drive `do_GET` and `do_PUT`; `naming_sessions.ts` drives `do_PATCH`; `csp_holds.ts` and `window_host_isolation.ts` drive the static page and the Unix socket; `npm run gate:daemon-fetch` drives kept-alive connections.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `API_REFUSED` with `cause` naming a route function or a `do_*` method, `SERVER_FAULTED` with `where`, as `fault_signals` checks.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`Handler` lives in `daemon/handler.py`; `server.py` imports it for its listeners; every command returns its expected code; the commit is on `origin/modular-refactor` with the message above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of the commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: the commit's hash and files; each command with its exit code and output tail; any test you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one class of 289 lines, one commit.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, the pinned `do_POST` cause among them.
- [x] Signal contract: no tag; `cause` keeps the `do_*` names.
- [x] Artifact contract is gradable: greps on `server.py` and the new module, the comment-path check.
- [x] Observation contract present: a gate for each `do_*` method and for the listeners, the fault gates; the full suite by the Supervisor.
- [ ] Sprint sweet spot: the commit touches `server.py` and the new module. Logged in the hand-author log when the sprint closes.
