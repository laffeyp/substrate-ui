---
id: 14
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 14 — the workspace search routes in `daemon/workspace/routes_search.py`

## scope

The second route family leaves `Handler`: the workspace search (`GET` and `POST /api/session/<id>/search`), the quick-open list (`/files/list`), the tree's find by name (`/files/find`) and the replace (`/search/replace`). Their four methods become module-level functions of the exchange; the POST search's body mapping, now inline in `do_POST`, becomes a function of its own beside them; the five move to `daemon/workspace/routes_search.py`; their names lose the underscore. The daemon answers every request as before; one refusal's `API_REFUSED.cause` names a different function, as below. This is the second family of batch A7 (`process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r5.md`; the plan's `daemon/workspace/routes_search.py` row, section 3.1).

## prerequisites

- 13 (the workspace read routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler`, `do_GET`, `do_POST`), `daemon/workspace/routes_read.py` (the shape of a moved route module), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable.

## the four commits, in this order

1. **The four routes as functions, in place.** `Handler`'s `_session_search`, `_session_files_list`, `_session_find_names` and `_session_search_replace` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`, and its body reads `self` as `h`; nothing else in it changes. Their callers change only their call: `do_GET`'s three calls and `do_POST`'s two (`self._session_search(...)` becomes `_session_search(self, ...)`). Commit: `server.py: the workspace search routes as functions of the exchange`.
2. **The POST search's body as a function.** The body of `do_POST`'s `if m_search:` branch (the `read_json_body` call, its 400, the `args` mapping and the call to `_session_search`) becomes a function `_session_search_posted(h: Exchange, session_id: str) -> None`, placed directly after `_session_search`, with the branch's comment (`# the search, with the editor's unsaved buffers in its body`) as its one-line docstring. Its body is the branch's lines with `self` read as `h` and `m_search.group(1)` as `session_id`, and the branch's own `return` after the 400 kept. The branch becomes `_session_search_posted(self, m_search.group(1))` and `return`. A POST search whose body is not JSON or too large still answers 400 with the same text; its `API_REFUSED.cause` is now `_session_search_posted:<line>` in place of `do_POST:<line>` (the 2026-12-08 agent-resolved entry on the route batch's refusals). No test pins that `cause`; add one to `tests/test_file_routes_characterization.py`'s search section: a POST search with a body that is not JSON answers 400, and the trace's `API_REFUSED` for it has a `cause` matching `_session_search_posted:\d+`. Commit: `server.py: the POST search's body read as a function beside the search`.
3. **`daemon/workspace/routes_search.py`**, module docstring `"""The workspace's search routes: the search, the quick-open list, the find by name, and the replace."""`. It holds, in `server.py`'s order, each with the comment block directly above it: `_session_search`, `_session_search_posted`, `_session_files_list`, `_session_find_names`, `_session_search_replace`. It imports `Exchange` and `BodyTooLarge` from `daemon.exchange`, `session_workspace_root` from `daemon.workspace.routes_read`, and the workspace functions the bodies call from the modules that hold them. Tests: `test_file_routes_characterization.py`, `test_files_list_441.py`, `test_server_signals.py`. Commit: `daemon/workspace/routes_search.py: the workspace search routes, from server.py`.
4. **Their interface names.** `server.py` calls all five: `_session_search` to `session_search`, `_session_search_posted` to `session_search_posted`, `_session_files_list` to `session_files_list`, `_session_find_names` to `session_find_names`, `_session_search_replace` to `session_search_replace`, everywhere they appear (definitions, calls, imports, the new test's pattern, and the comments in `electron/service_host/listing.ts` and `search.ts` that name them). Commit: `daemon/workspace/routes_search.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only each method's signature, `self` to `h`, and the call sites. Commit 2 changes only the branch and adds the function and its test. Commit 3 changes nothing in the moved code. Commit 4 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 3, and commit 4 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route still reports that route's function name in `cause`; only the line number and, for the POST search's 400, the function name (commit 2) change.
- `scripts/check_server_refs.py` runs in the hook: a comment that names `server.py` beside one of these names, once the new module is tracked, names `daemon/workspace/routes_search.py` instead.
- Before each rename, check that the new name does not already occur as a whole word in the files it touches; stop and report any collision.
- **Write no comments.** The only text you write in code is the module docstring this card gives, `_session_search_posted`'s one-line docstring, the new test, and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `cause` for the POST search's 400 names `_session_search_posted`.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/workspace/routes_search.py`

### Files modified

- `server.py`, `tests/test_file_routes_characterization.py`, the other test files named above if a move reaches them, and the comments `scripts/check_server_refs.py` finds

### Content assertions

- `grep -cE 'def _?session_(search|search_posted|files_list|find_names|search_replace)\b' server.py` prints 0.
- `grep -c 'session_search_posted' tests/test_file_routes_characterization.py` prints at least 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, `npm run test:py` returns 0 with one test more than before the first (the new `cause` test), and `npm run test:file-parity` prints `file_service_parity: ok`.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `editor_search.ts` searches the workspace from the editor and replaces; `editor_tree_find.ts` finds by name in the tree; `editor_quick_open.ts` lists files to open; `workspace_files_signals.ts` traces the file routes; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `API_REFUSED` with `cause` naming a route function or a `do_*` method, as `fault_signals` checks.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The five search routes live in `daemon/workspace/routes_search.py` under names without the underscore; `do_POST`'s search branch calls `session_search_posted`; the new test pins its `cause`; every command returns its expected code; the four commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: four route methods, one inline branch made a function, about 160 lines moved.
- [x] `context_files` covers what the builder needs; `routes_read.py` shows the shape.
- [x] Signal contract: no new tag; the one `cause` that changes is named, pinned by a new test, and covered by the 2026-12-08 decision.
- [x] Artifact contract is gradable: greps, the comment-path check, the test count, file parity.
- [x] Observation contract present: the editor's search, find and quick-open gates, and the two signal gates.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module and its tests. Logged in the hand-author log when the sprint closes.
