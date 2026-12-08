---
id: 13
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 13 — the plumbing's interface names, and the workspace read routes in `daemon/workspace/routes_read.py`

## scope

The route functions moved from here on are module-level functions in other modules that answer through `Exchange`, so the `Exchange` members they call lose their leading underscore first. Then the first route family leaves `Handler`: the workspace read routes (`/files`, `/files/watch`, `/bytes`, `/lines`, `/diff`) and the workspace-root lookup they share become module-level functions of the handler, then move to `daemon/workspace/routes_read.py` with the watch helpers only they use, then their interface names lose the underscore. The daemon behaves exactly as before. This opens batch A7 of `process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r5.md`.

## prerequisites

- 12 (the checks that hold the moves)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler`, the watch helpers), `daemon/exchange.py`, `daemon/trace.py` (`call_site`), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write a command out in full rather than storing it in a variable.

## the four commits, in this order

1. **`Exchange`'s interface names.** In `daemon/exchange.py` and `server.py`, rename `_json` to `json`, `_error` to `error`, `_send` to `send`, `_fault` to `fault`, `_begin_stream` to `begin_stream`, `_read_json_body` to `read_json_body`, `_client_hung_up` to `client_hung_up`, `_body_read` to `body_read`: the `def` lines, every `self.<name>` use, and the four names in `_send`'s `call_site(("_send", "_json", "_error", "_fault"))`, which become `("send", "json", "error", "fault")` so `API_REFUSED.cause` still names the route's `do_*` method. Rename only these member uses: `tests/test_server_shutdown_skips_fresh_sessions.py`'s `import json as _json` is a module alias and stays. `tests/test_session_patch_fields_parity_162.py` reads `server.py` as text for `"self._json("`; it reads `"self.json("`. The comments that name these methods change with them: `electron/service_host/daemon_forms.ts` and `search.ts` (`_read_json_body`), `files.ts` (`Exchange._begin_stream`, `Exchange._send`), `web/vm/client.ts` and `web/vm/electron_client.ts` (`Exchange._error`). `_answered`, `_body_unread`, `_host_ok`, `_origin_ok`, `_refuse_foreign_host`, `_static` and `_static_root` keep their underscore: only `Exchange` and `Handler`'s `do_*` methods use them. `self.error` in `_LanguageFlight` is that class's own attribute and is not a collision. Tests: `test_server_signals.py`, `test_server_faults.py`, `test_session_patch_fields_parity_162.py`, `test_no_size_limit_471.py`, `test_server_security_boundary_110.py`. Commit: `daemon/exchange.py: the members route functions call, without the underscore`.
2. **The six routes as functions, in place.** `Handler`'s `_session_workspace_root`, `_session_files_watch`, `_session_bytes`, `_session_lines`, `_session_files` and `_session_diff` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` as its first parameter in place of `self`, and its body reads `self` as `h`; nothing else in it changes. Their callers change only their call: `do_GET`'s `self._session_bytes(sid, ...)` becomes `_session_bytes(self, sid, ...)`, and so on, and the five `Handler` methods that call `self._session_workspace_root(...)` (`_session_file_write`, `_session_search_replace`, `_session_files_list`, `_session_search`, `_session_find_names`) call `_session_workspace_root(self, ...)`. Commit: `server.py: the workspace read routes as functions of the exchange`.
3. **`daemon/workspace/routes_read.py`**, module docstring `"""The workspace's read routes: a file's bytes and lines, the folder listing, the git diff, and the
change watch."""` (wrapped as given). It holds, in `server.py`'s order, each with the comment block directly above it: `WATCH_MAX_FILES`, `WATCH_POLL_S`, `_workspace_snapshot`, `_workspace_changes`, then the six functions of commit 2. `Exchange` is imported from `daemon.exchange`; `App`, if an annotation names it, only under `TYPE_CHECKING`. The moved bodies call the workspace modules through the names `server.py` used. Tests: `test_file_routes_characterization.py`, `test_workspace_watch_349.py`, `test_file_bytes_463.py`, `test_file_lines_469.py`, `test_workspace_files_348.py`, `test_reread_endpoints_characterization.py`, `test_server_signals.py`. Commit: `daemon/workspace/routes_read.py: the workspace read routes, from server.py`.
4. **Their interface names.** `server.py` calls all six: `_session_workspace_root` to `session_workspace_root`, `_session_files_watch` to `session_files_watch`, `_session_bytes` to `session_bytes`, `_session_lines` to `session_lines`, `_session_files` to `session_files`, `_session_diff` to `session_diff`, everywhere they appear (definitions, calls, imports, a test's expected `where`, comments). `_workspace_snapshot`, `_workspace_changes` and the two `WATCH_*` constants are used only in the module. Commit: `daemon/workspace/routes_read.py: interface names without the underscore`.

## the rules of the move

- A function moves with its body, its name, its docstring and its comments unchanged, in its commit's order, with the comment block directly above it. Commit 2 changes only `self` to `h`, the signature and the call sites; commit 3 changes nothing in the moved code.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function before and after commit 3; commit 4 renames it with the function, and a test that pins it changes in the same commit.
- `call_site` skips frames by name: after commit 1 it skips `send`, `json`, `error`, `fault`, so `API_REFUSED.cause` names the frame above them. For a refusal inside a moved route, that frame was the method and is now the function of the same name, so `cause` keeps its function name; its line number is the line in the new file.
- Before each rename, check that the new name does not already occur as a whole word in the files it touches; the known non-collisions are named above. Stop and report any other.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one. Nothing in code says where code came from, what moved, which sprint, or what you changed: that goes in the commit message.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `API_REFUSED.cause` and `SERVER_FAULTED.where` name the same functions until commit 4, which renames `where`'s values for the six routes with them.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` still names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/workspace/routes_read.py`

### Files modified

- `daemon/exchange.py`, `server.py`, the test files named above, the six TypeScript files whose comments name a renamed member

### Content assertions

- `grep -cE 'self\._(json|error|send|fault|begin_stream|read_json_body|client_hung_up|body_read)\b' server.py daemon/exchange.py` prints 0 for each.
- `grep -c 'call_site(("send", "json", "error", "fault"))' daemon/exchange.py` prints 1.
- `grep -cE 'def _?session_(workspace_root|files_watch|bytes|lines|files|diff)\b|^WATCH_' server.py` prints 0.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After commit 1, `npm run build` returns 0 (TypeScript comments).
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first, and `npm run test:file-parity` prints `file_service_parity: ok`.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `editor_tree.ts`, `editor_dots.ts` and `editor_dots_repositories.ts` list folders and draw the diff's marks; `editor_bytes.ts` and `editor_any_size.ts` read files by bytes and by lines; `editor_follow.ts` follows the change watch; `workspace_files_signals.ts` traces the file routes; `fault_signals.ts` and `invariant_signals.ts` check `API_REFUSED.cause` and `SERVER_FAULTED.where` after the plumbing's rename.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `API_REFUSED` with `cause` naming a `do_*` method or a route function, `SERVER_FAULTED` with `where`, as `fault_signals` checks them.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`Exchange`'s route-facing members have no underscore and `cause` is unchanged; the six workspace read routes live in `daemon/workspace/routes_read.py` under names without the underscore; every command returns its expected code; the four commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- A local variable that would shadow a new name is renamed in the commit that needs it, and named in your report.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: eight member renames, six route functions and four helpers, about 230 lines moved.
- [x] `context_files` covers what the builder needs, `daemon/trace.py` for `call_site`.
- [x] Signal contract: no new tag; `cause` held by renaming `call_site`'s skip list in the same commit.
- [x] Artifact contract is gradable: greps on `server.py` and `daemon/exchange.py`, the comment-path check, runnable commands, the file-parity run.
- [x] Observation contract present: the editor's workspace gates and the two signal gates, run by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module and its tests, more than two files. Logged in the hand-author log when the sprint closes.
