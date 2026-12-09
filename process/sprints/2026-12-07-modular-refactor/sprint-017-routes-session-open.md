---
id: 17
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 17 — the session-create route in `daemon/sessions/routes_open.py`

## scope

The session-open family leaves `Handler`: `POST /api/session`, the method `_session_create` (223 lines), which reads and checks the body and registers the session. It becomes a module-level function of the exchange, moves to `daemon/sessions/routes_open.py`, and loses the underscore. It moves whole: the plan keeps its validation blocks together until a later card per function (`BREAKDOWN-2026-12-07-modular-refactor-r5.md`, "After the batches"). The daemon answers every request as before. This is the fifth family of batch A7 (the plan's `daemon/sessions/routes_open.py` row, section 3.1).

## prerequisites

- 16 (the driver routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._session_create`, `do_POST`), `daemon/drivers/routes.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable.

## what the Supervisor checked before this card

- `_session_create` uses `self.app`, `self.error`, `self.fault`, `self.json` and `self.read_json_body`, and no `server.py` name; only `do_POST` calls it.
- No test reads `server.py` as text for it (`tests/test_session_patch_fields_parity_162.py` reads `_session_patch`). No row of `WORKING_AGREEMENT.md` names it, and no comment outside `server.py` names it.
- `scripts/complexity_baseline.json` has `"function": "Handler._session_create"` on `server.py`.

## the three commits, in this order

1. **The route as a function, in place.** `Handler._session_create` becomes a module-level function `_session_create(h: Exchange) -> None` in `server.py`, placed directly above `class Handler(Exchange):`, with its docstring and comments. Its body reads `self` as `h`; nothing else in it changes. `do_POST`'s call becomes `_session_create(self)`. The baseline entry's function becomes `_session_create`, path still `server.py`. Tests: `test_server_session_create.py`, `test_server_session_create_tools.py`, `test_server_session_isolate.py`, `test_plain_folder_497.py`, `test_continue_from_494.py`, `test_old_tilde_workspace_159.py`, `test_server_signals.py`. Commit: `server.py: the session-create route as a function of the exchange`.
2. **`daemon/sessions/routes_open.py`**, module docstring `"""Opening a session: the create route, which checks its body and registers the session."""` (91 characters with its quotes). It holds `_session_create` with the comment block directly above it, if any. It imports `Exchange` from `daemon.exchange` and the names the body calls from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entry's path becomes `daemon/sessions/routes_open.py`. Tests: those of commit 1. Commit: `daemon/sessions/routes_open.py: the session-create route, from server.py`.
3. **Its interface name.** `_session_create` to `session_create`, everywhere it appears: definition, call, import, the baseline entry, a test's expected `where`. Commit: `daemon/sessions/routes_open.py: interface name without the underscore`.

## the rules of the move

- Commit 1 changes only the signature, `self` to `h`, the call site and the baseline entry's function name. Commit 2 changes nothing in the moved code. Commit 3 changes only the name.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 2, and commit 3 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside the route still reports `_session_create` (then `session_create`) in `cause`; only its line number changes.
- `daemon/sessions/routes_open.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below (`drivers`, `workspace`, `exchange` and the leaves), never `daemon.runs`.
- Before the rename, check that `session_create` does not already occur as a whole word in the files it touches; stop and report any collision.
- If the hook refuses a commit on a file you may not edit, stop and report it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If the moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `SESSION_CREATED`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name `session_create` after commit 3.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_open.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?session_create\b' server.py` prints 0.
- `grep -c '"function": "session_create"' scripts/complexity_baseline.json` prints 1, on the path `daemon/sessions/routes_open.py`.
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

- `choose_folder_starts_session.ts` and `model_half_starts_session.ts` start sessions from the picker; `both_session_shapes.ts` creates one of each shape; `session_start_line.ts` reads the opened session's first line; `length_tone_rows.ts` sends the create-time controls; `delegate_pane.ts` creates a child session; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `SESSION_CREATED` for each started session, and the controls `length_tone_rows` checks in it.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`session_create` lives in `daemon/sessions/routes_open.py`; `do_POST` calls it; the baseline entry follows it; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Run commands in the foreground. Do not start a background shell.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one route method, 223 lines, three commits.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed.
- [x] Signal contract: no new tag; `where` and `cause` follow the rename.
- [x] Artifact contract is gradable: greps on `server.py` and the baseline, the comment-path check, the test count.
- [x] Observation contract present: the gates that start sessions and the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
