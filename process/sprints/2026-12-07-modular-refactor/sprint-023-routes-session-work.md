---
id: 23
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 23 — the session-work routes in `daemon/sessions/routes_work.py`

## scope

The session-work family leaves `Handler`: a session's background tasks (`GET /api/session/<id>/tasks`, `POST …/tasks/<task>/stop`), its runs (`GET …/runs`, `POST …/runs/<run>/stop`) and its delegate children (`GET …/children`). The five methods become module-level functions of the exchange, move to `daemon/sessions/routes_work.py`, and lose the underscore. The daemon answers every request as before. This is the tenth family of batch A7 (the plan's `daemon/sessions/routes_work.py` row, section 3.1).

## prerequisites

- 22 (the merge of `main`, `process/planning/2026-12-07-modular-refactor/MERGE-2026-12-09-main-into-modular-refactor.md`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._session_tasks`, `_session_task_stop`, `_session_children`, `_session_runs`, `_session_run_stop`, `do_GET`, `do_POST`), `daemon/sessions/routes_end.py` (the shape of a moved route module), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground.

## what the Supervisor checked before this card

- Each of the five uses only `self.app`, `self.error` and `self.json`, and no `server.py` name. `do_GET` calls `_session_tasks`, `_session_children` and `_session_runs`; `do_POST` calls `_session_task_stop` and `_session_run_stop`, each once, as `self._<name>(...)`.
- No file outside `server.py` names them, outside `process/`, `runs/`, `_deprecated/`, `harness/fixtures/`, the vocabulary versions and the records. No baseline entry and no row of `WORKING_AGREEMENT.md` names them. No test reads `server.py` as text for them.
- The new names `session_tasks`, `session_task_stop`, `session_children`, `session_runs`, `session_run_stop` occur nowhere in `server.py`, `daemon/` or `tests/`.

## the three commits, in this order

1. **The five routes as functions, in place.** The five methods become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else changes. The five calls in `do_GET` and `do_POST` change only their shape (`self._session_tasks(x)` becomes `_session_tasks(self, x)`). Tests: `test_session_tasks_endpoints_105.py`, `test_run_routes_182.py`, `test_reread_endpoints_characterization.py`, `test_server.py`, `test_server_signals.py`. Commit: `server.py: the session-work routes as functions of the exchange`.
2. **`daemon/sessions/routes_work.py`**, module docstring `"""A session's background work: its tasks, its runs and its delegate children, and their stops."""` (98 characters with its quotes). It holds the five functions, in `server.py`'s order. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. Tests: those of commit 1. Commit: `daemon/sessions/routes_work.py: the session-work routes, from server.py`.
3. **Their interface names.** Each of the five loses its leading underscore, everywhere it appears: definitions, calls, imports, a test's expected `where`. Commit: `daemon/sessions/routes_work.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, and call shapes. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 2, and commit 3 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route still reports its function's name in `cause`.
- The route tables keep their order: in `do_POST`, the `runs/<id>/stop` and `tasks/<id>/stop` branches stay before the `/turn`, `/end`, `/interrupt` suffix table.
- `daemon/sessions/routes_work.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name the new functions after commit 3.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_work.py`

### Files modified

- `server.py`, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?session_(tasks|task_stop|children|runs|run_stop)\b' server.py` prints 0.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, whatever came between, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `tasks_gate.ts` drives a session's background tasks and their stop; `run_panes.ts` opens a session's runs in panes and stops one; `delegate_pane.ts` opens a delegate child; `npm run gate:fanout` polls tasks, runs and children from many panes at once; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the tags each gate checks today, unchanged.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The five session-work routes live in `daemon/sessions/routes_work.py` under names without the underscore; `do_GET` and `do_POST` call them; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: five route methods, 57 lines, three commits.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed.
- [x] Signal contract: no new tag; `where` and `cause` follow the renames.
- [x] Artifact contract is gradable: a grep on `server.py`, the comment-path check, the test count.
- [x] Observation contract present: the tasks, runs, delegate and fan-out gates, and the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module and its tests. Logged in the hand-author log when the sprint closes.
