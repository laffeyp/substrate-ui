---
id: 18
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 18 — the session-edit routes in `daemon/sessions/routes_edit.py`

## scope

The session-edit family leaves `Handler`: `PATCH /api/session/<id>` (`_session_patch`, 206 lines, which changes a session's name, controls, driver or tools) and `DELETE /api/session/<id>` (`_session_delete`). The two methods become module-level functions of the exchange, move to `daemon/sessions/routes_edit.py`, and lose the underscore. `_session_patch` moves whole, its validation with it (`BREAKDOWN-2026-12-07-modular-refactor-r5.md`, "After the batches"). The daemon answers every request as before. This is the sixth family of batch A7 (the plan's `daemon/sessions/routes_edit.py` row, section 3.1).

## prerequisites

- 17 (the session-create route)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._session_delete`, `Handler._session_patch`, `do_PATCH`, `do_DELETE`), `daemon/sessions/routes_open.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, `tests/test_session_patch_fields_parity_162.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable. Run every command in the foreground; start no background shell.

## what the Supervisor checked before this card

- `_session_patch` uses `self.app`, `self.error`, `self.json`, `self.read_json_body`; `_session_delete` uses `self.app`, `self.error`, `self.send_response`, `self.send_header`, `self.end_headers`. Neither uses a `server.py` name. `do_PATCH` and `do_DELETE` are their only callers.
- `tests/test_session_patch_fields_parity_162.py` reads `_session_patch` as text: `SOURCE` is `server.py`'s text, and `_patch_section()` takes it from `_PATCHABLE = {` to the first `self.json(` after `if "driver_params" in body:`. Commit 1 turns that `self.json(` into `h.json(`; left as it is, the search would run past the function and the section would grow silently. So commit 1 changes the test's search to `"h.json("`, and commit 2 points `SOURCE` at `daemon/sessions/routes_edit.py`.
- `scripts/complexity_baseline.json` has `"function": "Handler._session_patch"` on `server.py`. No row of `WORKING_AGREEMENT.md` and no comment outside `server.py` names either method.

## the three commits, in this order

1. **The two routes as functions, in place.** `Handler._session_delete` and `Handler._session_patch` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else in it changes. `do_DELETE` and `do_PATCH` change only their calls. The baseline entry's function becomes `_session_patch`, path still `server.py`. In `tests/test_session_patch_fields_parity_162.py`, `"self.json("` becomes `"h.json("`. Tests: `test_session_patch_fields_parity_162.py`, `test_server_session_patch.py`, `test_server_session_patch_bundle.py`, `test_server_session_patch_guidance_161.py`, `test_server_session_patch_per_turn.py`, `test_server_session_patch_tools.py`, `test_server_session_delete.py`, `test_session_composite_cascade_delete_225b.py`. Commit: `server.py: the session-edit routes as functions of the exchange`.
2. **`daemon/sessions/routes_edit.py`**, module docstring `"""Editing a session: a change to its name, controls, driver or tools, and its deletion."""` (91 characters with its quotes). It holds the two functions, in `server.py`'s order, each with the comment block directly above it, if any. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entry's path becomes `daemon/sessions/routes_edit.py`. In the parity test, `SOURCE` reads `daemon/sessions/routes_edit.py` (`parents[1] / "daemon" / "sessions" / "routes_edit.py"`). Tests: those of commit 1. Commit: `daemon/sessions/routes_edit.py: the session-edit routes, from server.py`.
3. **Their interface names.** `_session_patch` to `session_patch`, `_session_delete` to `session_delete`, everywhere they appear: definitions, calls, imports, the baseline entry, a test's expected `where`. Commit: `daemon/sessions/routes_edit.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only the signatures, `self` to `h`, the call sites, the baseline entry's function name and the parity test's one search string. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 2, and commit 3 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route still reports its function's name in `cause`; only its line number changes.
- `daemon/sessions/routes_edit.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`.
- The parity test must still find both lists after each commit: run it, and if it passes with a section that runs past `_session_patch`, it proves nothing; print `len(_patch_section())` before commit 1 and after commit 2, and report both (they should be equal).
- Before the rename, check that the new names do not already occur as whole words in the files they touch; stop and report any collision.
- If the hook refuses a commit on a file you may not edit, stop and report it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `SESSION_CHANGED`, `SESSION_DELETED`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name `session_patch` and `session_delete` after commit 3.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_edit.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, `tests/test_session_patch_fields_parity_162.py`, the other test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?session_(patch|delete)\b' server.py` prints 0.
- `grep -c '"function": "session_patch"' scripts/complexity_baseline.json` prints 1, on the path `daemon/sessions/routes_edit.py`.
- `grep -c 'routes_edit.py' tests/test_session_patch_fields_parity_162.py` prints 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, whatever came between, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not. No gate deletes a session; the delete is held by `test_server_session_delete.py` and `test_session_composite_cascade_delete_225b.py`.

### UI driving steps

- `naming_sessions.ts` renames a session through PATCH and reloads; `controls_mid_session.ts` changes a session's controls mid-session; `slash_choice_keys.ts` sends slash commands that patch the session; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the session's change on its record as each gate checks it; `API_REFUSED` with `cause` naming a route function or a `do_*` method.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`session_patch` and `session_delete` live in `daemon/sessions/routes_edit.py`; `do_PATCH` and `do_DELETE` call them; the baseline and the parity test follow them; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; the parity test's section length before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: two route methods, 233 lines, three commits.
- [x] `context_files` covers what the builder needs, the parity test that reads source included.
- [x] Signal contract: no new tag; `where` and `cause` follow the renames.
- [x] Artifact contract is gradable: greps on `server.py`, the baseline and the parity test, the section length, the test count.
- [x] Observation contract present: the gates that patch a session, the fault gate; the delete's tests named.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
