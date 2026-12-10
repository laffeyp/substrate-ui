---
id: 31
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 31 — `do_GET` and `do_POST` over route tables

## scope

`Handler.do_GET` (161 lines, complexity 39) and `Handler.do_POST` (78 lines, complexity 20) each find their route through a chain of `if` branches. Each becomes a loop over a table of `(matcher, answer)` entries kept in today's order: a matcher returns the route's arguments or `None`, and an answer calls the route function. The matchers reproduce today's conditions exactly, edge cases included; the four branches that refuse a request inline become named functions. A characterization test of the dispatch, written first against today's chains, holds the tables to the same choices. `do_PUT`, `do_PATCH` and `do_DELETE` each serve one route and keep their single branch. This is the third of batch A8's five sprints (the plan's `daemon/handler.py` row, section 3.1: "each over its own route table").

## prerequisites

- 30 (`Handler` in `daemon/handler.py`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `daemon/handler.py` (all of it), `daemon/exchange.py`, `daemon/trace.py` (`call_site`), `scripts/complexity_baseline.json`, `tests/test_server_signals.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 643 passed, 5 skipped, and the Supervisor runs the full suite after you report. Test files live under `tests/`.

## what the Supervisor checked before this card

- Today's branches match a path in six ways: equality (`path == "/api/session"`); a regex `re.fullmatch` with groups; a prefix and a suffix with the id sliced between them (`path.startswith(A) and path.endswith(B)`, then `path[len(A):-len(B)]`); a prefix with the rest sliced after it (`path.startswith(A)`, then `path[len(A):]`); a prefix whose rest holds no `/` (`session_get`); and the CLI pty forms (`path.startswith("/api/cli/") and "/pty/<kind>/" in path`, then `path.rpartition("/pty/<kind>/")`).
- The prefix-and-suffix form has an edge a regex would lose: `/api/session/turn` starts with `/api/session/` and ends with `/turn`, sharing the slash, so today `session_turn(self, "")` is called. The matchers must keep that: `_between(A, B)` returns `(path[len(A):-len(B)],)` exactly when `path.startswith(A) and path.endswith(B)`.
- Four `do_GET` branches refuse a request themselves: `/api/topology/<name>/status` (400 when `run_id` is missing), `/api/session/<id>/events` (400 when `since_seq` is not an integer), `/api/records/by-path/events` (400 when `path` is missing or `since_seq` is not an integer). One more answers inline without refusing: `/api/applications`. Each becomes a named function, so its 400s report that function in `API_REFUSED.cause` in place of `do_GET:<line>` (the 2026-12-08 decision on the route batch's refusals). No test pins those causes today.
- `API_REFUSED.cause` for an unknown route stays `do_GET:<line>` and `do_POST:<line>`: each method keeps its own 404 (and `do_GET` its `self._static(path)` fall-through) and its own `except` boundary, which `do_GET` keeps printing the traceback in. `tests/test_server_signals.py` line 118 pins `r"do_POST:\d+"`.
- No test patches anything in `daemon.handler` today. The answers must call each route function by its name at call time (a lambda or a function body that names it), not hold the function object, so the characterization test can stand each route in.
- `scripts/complexity_baseline.json` has `Handler.do_GET` (39) and `Handler.do_POST` (20) on `daemon/handler.py`; `scripts/check_complexity.py`'s limit is 10.

## the three commits, in this order

1. **The dispatch's characterization test.** A new `tests/test_handler_dispatch.py`. For each case it builds a `Handler` without a socket (`Handler.__new__(Handler)`), sets `path` and `command`, makes `_refuse_foreign_host` answer `False`, and stands in, through `monkeypatch.setattr(daemon.handler, <name>, …)`, every route function `do_GET` and `do_POST` call, plus `error`, `json`, `fault` and `_static`, each recording its name and its arguments after the handler. It then calls `do_GET` or `do_POST` and asserts the one recorded call. Cases: one path per branch of each method, with a query string where the branch reads one; the edge cases `/api/session/turn`, `/api/session//end`, `/api/session/a/b/interrupt`, `/api/session/x/y` (GET: not `session_get`), `/api/session/by-name/a%20b`, `/api/records/by-path/events` without `path`, `/api/session/s/events?since_seq=x`, `/api/topology/t/status` without `run_id`, `/api/cli/claude/pty/stream/abc`, `/api/cli/a/pty/stdin/b/c`, an unknown `/api/nope` for each method, and `/index.html` for `do_GET`. Record the expected calls from today's code; the test must pass on it. Commit: `tests/test_handler_dispatch.py: which route each path reaches, before the route tables`.
2. **The tables.** In `daemon/handler.py`:
   - six matchers, module-level, each a function of a path returning a tuple of arguments or `None`: `_exact(route)`, `_regex(pattern)` (compiled once, returning `m.groups()` on a `fullmatch`), `_between(prefix, suffix)`, `_after(prefix)`, `_flat_after(prefix)` (the rest only when it holds no `/`), `_cli_pty(kind)` (the `rpartition` form, returning `(cli_name, sid)`);
   - five named answers for the branches that answered inline: `_applications_list(h)`, `_topology_status_query(h, topology_name)`, `_session_events_query(h, session_id)`, `_record_events_by_path_query(h)`, and the query read each needs, their bodies the branches' lines with `self` read as `h`, their 400s and `return`s kept;
   - `_GET_ROUTES` and `_POST_ROUTES`, tuples of `(matcher, answer)` in exactly the order of today's branches, each answer a lambda that calls its route function by name (`lambda h, session_id: session_tasks(h, session_id)`), passing `parse_qs(urlparse(h.path).query)` or `unquote(…)` where today's branch did; today's comments on the branches move beside their entries, unchanged;
   - `do_GET` and `do_POST`: after the host check and the path, `for match, answer in _GET_ROUTES:` (or `_POST_ROUTES`), `args = match(path)`, and when `args is not None`, `answer(self, *args)` and `return`; then the method's own 404 (`do_POST`) or `self._static(path)` (`do_GET`), inside the same `try` and `except` as today.

   `scripts/complexity_baseline.json`: a function that now measures at or under 10 loses its entry, one still over keeps it at its new value; no total rises. Add one test to `tests/test_server_signals.py`: `GET /api/session/<id>/events?since_seq=x` answers 400, and the trace's `API_REFUSED` for it has a `cause` matching `_session_events_query:\d+`. Tests: `test_handler_dispatch.py` (unchanged, and it must pass), `test_server_signals.py`, `test_server.py`, `test_server_security_boundary_110.py`, `test_file_routes_characterization.py`, `test_server_session_sse.py`, `test_server_topology_status_225d.py`, `test_pty_routes_characterization.py`. Commit: `daemon/handler.py: do_GET and do_POST over route tables`.
3. Nothing to rename: the new names are internal to `daemon/handler.py` and keep their underscore. There is no third commit.

## the rules

- The test in commit 1 is written and passing before `daemon/handler.py` changes, and changes not at all in commit 2.
- Every table entry's matcher reproduces its branch's condition exactly, and its answer makes its branch's call with the same arguments. Order is today's order. Nothing else in `daemon/handler.py` changes.
- `do_PUT`, `do_PATCH` and `do_DELETE` do not change.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the new test, the new signal test, and a one-line docstring for each of the six matchers and five answers; the comments that move with the branches move unchanged.

## signal contract

### Emits

- none new. `API_REFUSED.cause` for the 400s of the four inline branches names their new function; for an unknown route it stays `do_GET:<line>` or `do_POST:<line>`.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function, an answer function or a `do_*` method, never `send`, `json`, `error`, `fault` or `<lambda>`.

## artifact contract

### Files created

- `tests/test_handler_dispatch.py`

### Files modified

- `daemon/handler.py`, `scripts/complexity_baseline.json`, `tests/test_server_signals.py`

### Content assertions

- `grep -c '_GET_ROUTES\|_POST_ROUTES' daemon/handler.py` prints at least 4.
- `grep -cE '^\s+m_[a-z_]+ = re\.fullmatch' daemon/handler.py` prints 0.
- `uv run --project ../substrate python -m pytest tests/test_handler_dispatch.py -q -p no:cacheprovider` passes at commit 1 and at commit 2 with the same test file.
- `wc -l < daemon/handler.py` prints fewer lines than before.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `uv run --project ../substrate python scripts/check_server_refs.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files, with tests/> -q -p no:cacheprovider` returns 0.

## observation contract

The Supervisor runs these after the sprint, each alone, and `npm run test:py`; you do not. Every request passes through the tables.

### UI driving steps

- `lifecycle_gates.ts`, `fault_signals.ts`, `invariant_signals.ts`, `stream_resume.ts`, `editor_tree.ts`, `editor_search.ts`, `naming_sessions.ts`, `run_panes.ts`, `records_keys.ts`, `cli_login_signals.ts`, `language_lens_views.ts`, `csp_holds.ts`, and `npm run gate:daemon-fetch`: a gate for each family the tables reach.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `API_REFUSED` with `cause` naming a route, an answer or a `do_*` method, as `fault_signals` checks.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`do_GET` and `do_POST` loop over `_GET_ROUTES` and `_POST_ROUTES`; the dispatch test, written first, passes unchanged after; the events 400 names `_session_events_query`; the baseline holds no stale entry; every command returns its expected code; the two commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; each command with its exit code and output tail; the dispatch test's case count; the baseline's change; `daemon/handler.py`'s line count before and after; any test you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: two methods' dispatch made tables, one characterization test first.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks name the six match forms and the edge a regex would lose.
- [x] Signal contract: no new tag; the four inline 400s' `cause` changes named, one pinned by a new test.
- [x] Artifact contract is gradable: greps on the handler, the dispatch test passing before and after, the line count.
- [x] Observation contract present: a gate for each route family, the full suite by the Supervisor.
- [ ] Sprint sweet spot: one file of code, its baseline and two test files. Logged in the hand-author log when the sprint closes.
