---
id: 24
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 24 — the event-stream routes in `daemon/sessions/routes_events.py`

## scope

The session-events family leaves `Handler`: a session's event stream (`GET /api/session/<id>/events`, `_session_events`, 82 lines) and a record's stream by its folder (`GET /api/records/by-path/events`, `_record_events_by_path`, 54 lines). The two methods become module-level functions of the exchange, move to `daemon/sessions/routes_events.py`, and lose the underscore. The query parsing `do_GET` does before calling each stays in `do_GET`, as the plan's row names only the two methods. The daemon answers every request as before. This is the twelfth family of batch A7 (the plan's `daemon/sessions/routes_events.py` row, section 3.1).

## prerequisites

- 23 (the session-work routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._session_events`, `_record_events_by_path`, `do_GET`), `daemon/sessions/routes_work.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, and each file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground.

## what the Supervisor checked before this card

- `_session_events` uses `self.app`, `self.begin_stream`, `self.error`, `self.headers`, `self.wfile`; `_record_events_by_path` uses `self.begin_stream`, `self.error`, `self.wfile`. Neither uses a `server.py` name. `do_GET` alone calls each, once.
- `scripts/complexity_baseline.json` has `"function": "Handler._record_events_by_path"` and `"function": "Handler._session_events"` on `server.py`.
- Five comments outside `server.py` pair `server.py` with these names, and `scripts/check_server_refs.py` refuses commit 2 until they name `daemon/sessions/routes_events.py`: `electron/window_host/requests.ts` lines 88 and 92, `harness/golden_master.ts` line 255, `harness/shakeout/window_trace_characterization.ts` line 219, `web/vm/client.ts` line 111. `do_GET`'s own comment above the by-path branch names `_record_events_by_path`. `WORKING_AGREEMENT.md` line 467 is a hand-author log row, a record, and keeps the old name.
- No test reads `server.py` as text for these routes; the new names `session_events` and `record_events_by_path` occur nowhere in `server.py`, `daemon/` or `tests/`.

## the three commits, in this order

1. **The two routes as functions, in place.** `Handler._session_events` and `_record_events_by_path` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else changes. `do_GET`'s two calls change only their shape. The baseline entries' functions become `_session_events` and `_record_events_by_path`, path still `server.py`. Tests: `test_server_session_sse.py`, `test_server_piece_b_review_folds.py`, `test_server_security_boundary_110.py`, `test_server_session_interrupt.py`, `test_server_signals.py`. Commit: `server.py: the event-stream routes as functions of the exchange`.
2. **`daemon/sessions/routes_events.py`**, module docstring `"""A session's event stream, and a record's stream by its folder."""` (68 characters with its quotes). It holds the two functions, in `server.py`'s order. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entries' paths become `daemon/sessions/routes_events.py`. The five comments named above say `daemon/sessions/routes_events.py` in place of `server.py`; change only the path. Tests: those of commit 1. Commit: `daemon/sessions/routes_events.py: the event-stream routes, from server.py`.
3. **Their interface names.** `_session_events` to `session_events`, `_record_events_by_path` to `record_events_by_path`, everywhere they appear except under `process/`, `runs/`, `_deprecated/`, `harness/fixtures/`, `web/vm/signals/` and the three records: definitions, calls, imports, the baseline entries, `do_GET`'s comment, the five comments, a test's expected `where`. Commit: `daemon/sessions/routes_events.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, call shapes and the baseline entries' function names. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- The streams hold their connection open and write with `h.wfile`; the move changes none of that. `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 2, and commit 3 renames it with the function. `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route still reports its function's name in `cause`.
- `daemon/sessions/routes_events.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`. If a body needs `runs_dir()`, it reads it from `daemon.paths`, which is below.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives, the path and name changes in the comments named above, and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. The streams' frames, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name the new functions after commit 3.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_events.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, the five files whose comments are named above, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?(session_events|record_events_by_path)\b' server.py` prints 0.
- `grep -cE '"function": "(session_events|record_events_by_path)"' scripts/complexity_baseline.json` prints 2, both on the path `daemon/sessions/routes_events.py`.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After commit 2, `npm run build` returns 0 (TypeScript comments).
- After the last commit, whatever came between, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `stream_resume.ts` checks the stream's `id:` frames and its resume from `Last-Event-ID`; `transcript_follow.ts` and `stream_follows_bottom.ts` follow a live stream; `resume_after_two_ends.ts` reattaches to an ended session's stream; `window_trace_characterization.ts` traces a record's stream by path and its error; `record_open_signals.ts` opens records by path; `npm run gate:daemon-events` drives the window host's event streams; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the stream tags `window_trace_characterization` and `stream_resume` check, in order.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`session_events` and `record_events_by_path` live in `daemon/sessions/routes_events.py`; `do_GET` calls them; the baseline entries and the five comments follow them; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: two route methods, 136 lines, three commits.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, the five comments among them.
- [x] Signal contract: no new tag; `where` and `cause` follow the renames.
- [x] Artifact contract is gradable: greps on `server.py` and the baseline, the comment-path check, the test count.
- [x] Observation contract present: the stream, follow, resume, by-path and window-host gates, and the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline, five comment files and its tests. Logged in the hand-author log when the sprint closes.
