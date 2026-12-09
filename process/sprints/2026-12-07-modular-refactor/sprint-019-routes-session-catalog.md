---
id: 19
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 19 — the session catalog routes in `daemon/sessions/routes_catalog.py`

## scope

The session-catalog family leaves `Handler`: the session list (`GET /api/session`), one session (`GET /api/session/<id>`), a session by name (`GET /api/session/by-name/<name>`), the by-workspace page (`GET /api/sessions/by-workspace`), and the recent workspaces (`GET` and `POST /api/workspaces`). The three methods become module-level functions of the exchange; the three bodies now inline in `do_GET` and `do_POST` become functions beside them; the six move to `daemon/sessions/routes_catalog.py`; their names lose the underscore. The daemon answers every request as before; the refusals of the three former inline branches report their new function in `API_REFUSED.cause`. This is the seventh family of batch A7 (the plan's `daemon/sessions/routes_catalog.py` row, section 3.1).

## prerequisites

- 18 (the session-edit routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._session_list`, `_session_get`, `_session_by_name`, `do_GET`, `do_POST`), `daemon/sessions/routes_edit.py` (the shape of a moved route module), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable. Run every command in the foreground; start no background shell.

## what the Supervisor checked before this card

- The three methods use `self.app`, `self.error`, `self.json`, and no `server.py` name; `do_GET` alone calls them.
- The three inline branches: `do_POST`'s `if path == "/api/workspaces":` (the folder add, with a 400), `do_GET`'s `if path == "/api/workspaces":` (the list), and `do_GET`'s `if path == "/api/sessions/by-workspace":` (the page, with two 400s). Each has a comment block above it or inside it that states what it does.
- No test reads `server.py` as text for these; no row of `WORKING_AGREEMENT.md`, no baseline entry and no comment outside `server.py` names them. No Python test calls `/api/sessions/by-workspace` or `/api/workspaces` over HTTP; `test_workspace_temp_paths_093c.py` calls `recent_workspaces` directly.
- The six new names (`session_list`, `session_get`, `session_by_name`, `workspace_add`, `workspaces_list`, `sessions_by_workspace`) occur nowhere in `server.py`, `daemon/` or `tests/`.

## the four commits, in this order

1. **The three routes as functions, in place.** `Handler._session_list`, `_session_get` and `_session_by_name` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else changes. `do_GET` changes only its calls. Tests: `test_server_session_list.py`, `test_server_session_by_name.py`, `test_server_composition_111.py`, `test_server_signals.py`, `test_server_uds_transport.py`. Commit: `server.py: the session catalog routes as functions of the exchange`.
2. **The three inline bodies as functions.** Each branch's body becomes a function placed after the three of commit 1, its comment block made its docstring word for word (the `#` and the line breaks go; the words stay), its body the branch's lines with `self` read as `h`:
   - `_workspace_add(h: Exchange) -> None`, from `do_POST`'s `/api/workspaces` branch and the comment above it (`A folder picked in the OS dialog is added to ~/.substrate/recent-workspaces.json, which the Records surface offers.`);
   - `_workspaces_list(h: Exchange) -> None`, from `do_GET`'s `/api/workspaces` branch and the comment inside it;
   - `_sessions_by_workspace(h: Exchange) -> None`, from the `/api/sessions/by-workspace` branch and the comment above it, its inner comment (`# A per-session sandbox root collapses …`) kept where it is.
   Each branch keeps its `if` and becomes the call and `return`; the moved comment blocks leave `do_GET` and `do_POST`. The refusals' `API_REFUSED.cause` change from `do_POST:<line>` and `do_GET:<line>` to `_workspace_add:<line>` and `_sessions_by_workspace:<line>` (the 2026-12-08 agent-resolved entry on the route batch's refusals). Add one test to `tests/test_server_session_list.py`: `GET /api/sessions/by-workspace` with no `path` answers 400 with `path=<workspace> required`, and the trace's `API_REFUSED` for it has a `cause` matching `_sessions_by_workspace:\d+` (read the trace as `tests/test_server_signals.py` does). Commit: `server.py: the workspace list, the folder add and the by-workspace page as functions beside the catalog`.
3. **`daemon/sessions/routes_catalog.py`**, module docstring `"""The session catalog: the session list, one session, a session by name, and the workspaces."""` (96 characters with its quotes). It holds the six functions, in `server.py`'s order. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them (`daemon.sessions.catalog`, `daemon.sessions.workspaces`, `daemon.paths`); `App` only under `TYPE_CHECKING` if an annotation names it. Tests: those of commit 1 and the new test. Commit: `daemon/sessions/routes_catalog.py: the session catalog routes, from server.py`.
4. **Their interface names.** All six lose the leading underscore, everywhere they appear: definitions, calls, imports, the new test's pattern, a test's expected `where`. Commit: `daemon/sessions/routes_catalog.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, and call sites. Commit 2 changes only the three branches, adds the three functions and the test, and moves the three comment blocks into docstrings unchanged in their words. Commit 3 changes nothing in the moved code. Commit 4 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 3, and commit 4 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route reports its function's name in `cause`; only the three former inline branches change function name, in commit 2.
- `daemon/sessions/routes_catalog.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`.
- The route tables keep their order: the `/api/session/by-name/` branch stays before the `/api/session/<id>` branch in `do_GET`.
- If the hook refuses a commit on a file you may not edit, stop and report it.
- **Write no comments.** The only text you write in code is the module docstring this card gives, the three docstrings made from the moved comment blocks, the new test, and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED` and `SERVER_FAULTED` carry the same fields; the three former inline branches' refusals name their new functions in `cause`.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_catalog.py`

### Files modified

- `server.py`, `tests/test_server_session_list.py`, the other test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?(session_list|session_get|session_by_name|workspace_add|workspaces_list|sessions_by_workspace)\b' server.py` prints 0.
- `grep -c 'sessions_by_workspace' tests/test_server_session_list.py` prints at least 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, whatever came between, `npm run test:py` returns 0 with one test more than before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `records_workspace_box.ts`, `left_folds_workspace.ts` and `ws_column_opens_down.ts` draw the recent workspaces and their session pages; `choose_folder_starts_session.ts` adds a folder through `POST /api/workspaces`; `git_workspace_label.ts` reads a workspace row; `naming_sessions.ts` reads the session list and one session; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `API_REFUSED` with `cause` naming a route function or a `do_*` method.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The six catalog routes live in `daemon/sessions/routes_catalog.py` under names without the underscore; `do_GET` and `do_POST` call them; the new test pins the by-workspace refusal's `cause`; every command returns its expected code; the four commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three route methods and three inline bodies, about 150 lines.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed.
- [x] Signal contract: no new tag; the three `cause` changes named and covered by the 2026-12-08 decision, one pinned by a new test.
- [x] Artifact contract is gradable: greps, the comment-path check, the test count.
- [x] Observation contract present: the workspace and catalog gates, the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module and its tests. Logged in the hand-author log when the sprint closes.
