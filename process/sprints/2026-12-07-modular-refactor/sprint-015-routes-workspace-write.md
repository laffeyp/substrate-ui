---
id: 15
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 15 — the workspace write routes in `daemon/workspace/routes_write.py`

## scope

The third and last workspace route family leaves `Handler`: the save (`PUT /api/session/<id>/file`), the service host's report of a save it made (`POST /api/session/<id>/file/written`), and the record append both share. Their three methods become module-level functions of the exchange, move to `daemon/workspace/routes_write.py`, and the two that `server.py` calls lose the underscore. The daemon answers every request as before. This is the third family of batch A7 (`process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r5.md`; the plan's `daemon/workspace/routes_write.py` row, section 3.1).

## prerequisites

- 14 (the workspace search routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler`, `do_PUT`, `do_POST`), `daemon/workspace/routes_search.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable.

## the three commits, in this order

1. **The three routes as functions, in place.** `Handler`'s `_session_file_write`, `_append_file_written` and `_session_file_written` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`, and its body reads `self` as `h`; nothing else in it changes. Their callers change only their call: `do_PUT`'s `self._session_file_write(...)` becomes `_session_file_write(self, ...)`, `do_POST`'s `self._session_file_written(...)` becomes `_session_file_written(self, ...)`, and the two calls to `self._append_file_written(...)` inside the moved functions become `_append_file_written(h, ...)`. `scripts/complexity_baseline.json`'s entry `"function": "Handler._session_file_write"` becomes `"function": "_session_file_write"`, path still `server.py`, complexity unchanged. Tests: `test_file_routes_characterization.py`, `test_file_written_route.py`, `test_file_write_encodings_465.py`, `test_workspace_write_387.py`, `test_no_size_limit_471.py`. Commit: `server.py: the workspace write routes as functions of the exchange`.
2. **`daemon/workspace/routes_write.py`**, module docstring `"""The workspace's write routes: a save, and the record of a save the service host made."""`. It holds, in `server.py`'s order, each with the comment block directly above it, the three functions of commit 1. It imports `Exchange` from `daemon.exchange`, `session_workspace_root` from `daemon.workspace.routes_read`, and the names the bodies call from the modules that hold them. The baseline entry's path becomes `daemon/workspace/routes_write.py`. Tests: the five of commit 1. Commit: `daemon/workspace/routes_write.py: the workspace write routes, from server.py`.
3. **Their interface names.** `server.py` calls two of them: `_session_file_write` to `session_file_write`, `_session_file_written` to `session_file_written`, everywhere they appear (definitions, calls, imports, the baseline entry, and the comments in `electron/service_host/write.ts` and the docstring of `tests/test_file_written_route.py`, which names `Handler._append_file_written`: that docstring says `_append_file_written`). `_append_file_written` is called only inside the module and keeps its underscore. Commit: `daemon/workspace/routes_write.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only each method's signature, `self` to `h`, the call sites and the baseline entry's function name. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 2, and commit 3 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route still reports that route's function name in `cause`; only its line number changes.
- `scripts/check_server_refs.py` runs in the hook: a comment that names `server.py` beside one of these names, once the new module is tracked, names `daemon/workspace/routes_write.py` instead.
- A test that reads a name `server.py` imported only for these routes reads it from where it lives (`signals_gen` for an enum).
- Before each rename, check that the new name does not already occur as a whole word in the files it touches; stop and report any collision.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `FILE_WRITTEN`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/workspace/routes_write.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, the test files named above if a move reaches them, and the comments `scripts/check_server_refs.py` finds

### Content assertions

- `grep -cE 'def _?(session_file_write|append_file_written|session_file_written)\b' server.py` prints 0.
- `grep -c '"function": "session_file_write"' scripts/complexity_baseline.json` prints 1, on the path `daemon/workspace/routes_write.py`.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first, and `npm run test:file-parity` prints `file_service_parity: ok`.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `editor_save.ts` saves from the editor and meets a conflict; `editor_save_on_send.ts` saves before a turn is sent; `editor_encodings.ts` saves in each encoding; `editor_edit_any_file.ts` edits and saves a large file; `workspace_files_signals.ts` traces the write and a stale write's refusal; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `FILE_WRITTEN` on the record for each save, as `workspace_files_signals` checks; `API_REFUSED` with `cause` naming a route function or a `do_*` method.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The three write routes live in `daemon/workspace/routes_write.py`, the two that `server.py` calls without the underscore; the baseline entry follows them; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three route methods, about 160 lines, three commits.
- [x] `context_files` covers what the builder needs, the baseline included.
- [x] Signal contract: no new tag; `cause` keeps its function names.
- [x] Artifact contract is gradable: greps, the baseline entry, the comment-path check, file parity.
- [x] Observation contract present: the editor's save gates and the two signal gates.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
