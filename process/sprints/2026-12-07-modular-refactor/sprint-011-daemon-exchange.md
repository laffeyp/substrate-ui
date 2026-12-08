---
id: 11
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 11 — `daemon/exchange.py`: one HTTP request and its answer

## scope

Split `server.py`'s `Handler` in two. The plumbing every route answers through (the Host and Origin checks, the body cap and the body read, JSON, error, fault and stream answers, static files, the connection's state) moves to a base class `Exchange(BaseHTTPRequestHandler)` in `daemon/exchange.py`; `Handler(Exchange)` stays in `server.py` with the `do_*` methods and the routes. First, `_host_ok` stops naming `_UnixHTTPServer`, a class in `server.py` that `daemon/` must not import, and tests `socketserver.UnixStreamServer`, the class `_UnixHTTPServer` derives from. The daemon behaves exactly as before. This is batch A6 of `process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r5.md`.

## prerequisites

- 10 (`daemon/sessions/` continuation and attachments)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (the `Handler` class and the three module-level names below), `daemon/trace.py` (`call_site`, `fault_where`), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`.

## the two commits, in this order

1. **`_host_ok` tests the base class.** In `server.py`, `Handler._host_ok`'s `isinstance(self.server, _UnixHTTPServer)` becomes `isinstance(self.server, socketserver.UnixStreamServer)`. Nothing else changes: `_UnixHTTPServer` derives from `socketserver.ThreadingUnixStreamServer`, a `UnixStreamServer`, and `AppHTTPServer` derives from `ThreadingHTTPServer`, which is not one, so each server answers as before. Tests: `test_server_uds_transport.py`, `test_server_security_boundary_110.py`. Commit: `server.py: _host_ok tests socketserver.UnixStreamServer, the class _UnixHTTPServer derives from`.
2. **`daemon/exchange.py`**, module docstring `"""One HTTP request and its answer: the Host and Origin checks, the body cap, JSON, error, fault and stream answers, and static files."""`. It holds, in this order:
   - from `server.py`'s top level, each with the comment block directly above it: `_MAX_BODY_BYTES`, `BodyTooLarge`, `_CT`;
   - `class Exchange(BaseHTTPRequestHandler):` with the docstring `"""The plumbing of one HTTP exchange; \`Handler\` adds the routes."""`, then these members of `Handler`, in the order they have there, each with its comments: the comment block and `protocol_version`, the comment and `_answered`, `_body_read`, `app`, `log_message`, `handle_one_request`, `send_response`, `_body_unread`, `_begin_stream`, `_send`, `_json`, `_error`, `_fault`, `_host_ok`, `_origin_ok`, `_refuse_foreign_host`, `_read_json_body`, `_client_hung_up`, `_static`, `_static_root`.

   `Handler`'s line becomes `class Handler(Exchange):`, and it keeps every other member where it is. `server.py` imports `Exchange` and `BodyTooLarge` (its routes catch it) from `daemon.exchange`. A test that reached `server._MAX_BODY_BYTES` reaches `exchange._MAX_BODY_BYTES`. The comment in `harness/shakeout/language_load.ts` that says `server.py _MAX_BODY_BYTES` says `daemon/exchange.py _MAX_BODY_BYTES`. Tests: `test_no_size_limit_471.py`, `test_server_security_boundary_110.py`, `test_server_signals.py`, `test_server_uds_transport.py`, `test_server_faults.py`, `test_server_session_sse.py`, `test_pty_routes_characterization.py`, `test_file_routes_characterization.py`. Commit: `daemon/exchange.py: the request plumbing as Exchange, Handler's base, from server.py`.

## the rules of the move

- A member moves with its body, its name, its docstring and its comments unchanged.
- `app` returns `App`, which stays in `server.py`: `daemon/exchange.py` imports it as `if TYPE_CHECKING: from server import App`, and imports nothing from `server.py` at run time. It imports `TRACE`, `api_area`, `call_site` and `fault_where` from `daemon.trace`, `WEB` from `daemon.paths`, and `waits` (for `waits.readable_within`, called through its module as in `server.py`).
- No name changes: a subclass calling its base class's `_json` or `_error` is the class's own use. The names change when route functions in other modules call them (batch A7).
- `call_site` skips frames by function name only, so `API_REFUSED.cause` still names the route's `do_*` method and its line in `server.py`. `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function as before.
- **Write no comments.** The only text you write in code is the module docstring and the class docstring this card gives, and a `# noqa:` code where a check requires one. Nothing in code says where code came from, what moved, which sprint, or what you changed: that goes in the commit message.

If a moved member uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED` and `SERVER_FAULTED` carry the same fields with the same values.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes, and `server.py` holds no copy of one.

## artifact contract

### Files created

- `daemon/exchange.py`

### Files modified

- `server.py`, the test files named above, `harness/shakeout/language_load.ts` (one comment)

### Content assertions

- `grep -cE '^(_MAX_BODY_BYTES|_CT|class BodyTooLarge)|^    def (handle_one_request|send_response|_body_unread|_begin_stream|_send|_json|_error|_fault|_host_ok|_origin_ok|_refuse_foreign_host|_read_json_body|_client_hung_up|_static|_static_root)\b' server.py` prints 0.
- `grep -c '^class Handler(Exchange):' server.py` prints 1.
- `grep -c 'isinstance(self.server, socketserver.UnixStreamServer)' daemon/exchange.py` prints 1, and `grep -c 'isinstance(self.server, _UnixHTTPServer)' server.py daemon/exchange.py` prints 0 for each.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line, the count to match at the end.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate lint-imports` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not. Every request passes through `Exchange`; these gates press on its parts.

### UI driving steps

- `gate:daemon-fetch` and `gate:daemon-events` drive the window host's kept-alive connections (`protocol_version`, `Content-Length`, `Connection: close`); `stream_resume.ts` and `transcript_follow.ts` drive event streams (`_begin_stream`); `fault_signals.ts` and `invariant_signals.ts` drive refusals and faults (`_send`, `_fault`); `csp_holds.ts`, `electron_security.ts` and `window_host_isolation.ts` drive the Host and Origin checks and the Unix socket; `lifecycle_gates.ts` boots, kills and quits the daemon.

### Expected log substrings

- each gate's pass line (`<gate>: ok`, `<gate>: PASS`, `lifecycle_gates: all passed`), and exit 0.

### Expected runtime signals

- the tags `fault_signals` and `invariant_signals` check today: `API_REFUSED` with its `cause`, `SERVER_FAULTED` with its `where`.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`Exchange` holds the plumbing, `Handler(Exchange)` holds the routes, `_host_ok` tests `socketserver.UnixStreamServer`, every command above returns its expected code, and the two commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`): every commit goes to GitHub as it is made. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit, never a rewrite of a pushed one.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one base class of 20 members and three module-level names, about 230 lines, and one changed `isinstance`.
- [x] `context_files` covers what the builder needs, `daemon/trace.py` included for the two stack readers.
- [x] Signal contract's `Emits` names no tag; `cause` and `where` keep their values.
- [x] Artifact contract is gradable: greps on `server.py` and `daemon/exchange.py`, runnable commands.
- [x] Observation contract present: ten gates that press on the plumbing, run by the Supervisor.
- [ ] Sprint sweet spot: the move commit touches `server.py`, the new module and its tests, more than two files. Logged as a hard rule 6 bypass in the hand-author log when the sprint closes, as for sprints 3 to 10.
