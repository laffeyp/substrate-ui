---
id: 21
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 21 — the session end and interrupt routes in `daemon/sessions/routes_end.py`

## scope

The session-end family leaves `Handler`: `POST /api/session/<id>/end` (`_session_end`, 79 lines) and `POST /api/session/<id>/interrupt` (`_session_interrupt`, 98 lines). The two methods become module-level functions of the exchange, move to `daemon/sessions/routes_end.py`, and lose the underscore. The daemon answers every request as before. This is the ninth family of batch A7 (the plan's `daemon/sessions/routes_end.py` row, section 3.1).

## prerequisites

- 20 (the session-turn routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._session_end`, `_session_interrupt`, `do_POST`'s suffix table), `daemon/sessions/routes_turn.py` (the shape of a moved route module, and the `functools.partial` table entry sprint 20 made), `scripts/complexity_baseline.json`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable. Run every command in the foreground; start no background shell.

## what the Supervisor checked before this card

- `_session_end` uses `self.app`, `self.error`, `self.fault`, `self.json`, `self.read_json_body`; `_session_interrupt` uses `self.app`, `self.error`, `self.json`, `self.path`. Neither uses a `server.py` name. Both are called only from `do_POST`'s suffix table: `("/end", self._session_end)` and `("/interrupt", self._session_interrupt)`.
- `scripts/complexity_baseline.json` has `"function": "Handler._session_end"` and `"function": "Handler._session_interrupt"` on `server.py`.
- `harness/fixtures/golden_master/` holds recorded kernel data whose qualnames contain `_session_end_factory.<locals>._session_end`, the kernel's own function. Those files are fixtures and do not change; the rename excludes `harness/fixtures/`.
- `session_end` already occurs as a word in `_session_end`'s docstring (`server.py` line 543) and in `tests/test_server_session_end.py` line 7, both naming the kernel's `session_end` producer. The rename of `_session_end` does not touch them (a whole-word match of `_session_end` does not match `session_end`). No test reads `server.py` as text for these routes; no row of `WORKING_AGREEMENT.md` and no comment outside `server.py` names them.

## the three commits, in this order

1. **The two routes as functions, in place.** `Handler._session_end` and `_session_interrupt` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else changes. The suffix table's two entries become `functools.partial(_session_end, self)` and `functools.partial(_session_interrupt, self)`, as sprint 20 made the `/turn` entry. The baseline entries' functions become `_session_end` and `_session_interrupt`, path still `server.py`. Tests: `test_server_session_end.py`, `test_server_session_interrupt.py`, `test_end_interrupts_running_turn_107.py`, `test_server_session_410_after_end.py`, `test_session_composite_cascade_end_225b.py`, `test_server_daemon_shutdown.py`, `test_server_signals.py`. Commit: `server.py: the session end and interrupt routes as functions of the exchange`.
2. **`daemon/sessions/routes_end.py`**, module docstring `"""Ending a session, and interrupting the turn it is running."""` (64 characters with its quotes). It holds the two functions, in `server.py`'s order. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entries' paths become `daemon/sessions/routes_end.py`. Tests: those of commit 1. Commit: `daemon/sessions/routes_end.py: the session end and interrupt routes, from server.py`.
3. **Their interface names.** `_session_end` to `session_end`, `_session_interrupt` to `session_interrupt`, everywhere they appear except under `harness/fixtures/`: definitions, the table's `partial` entries, imports, the baseline entries, a test's expected `where`. Commit: `daemon/sessions/routes_end.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, the two table entries and the baseline entries' function names. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 2, and commit 3 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`; `functools.partial` runs no Python frame of its own, so a refusal inside a moved route still reports its function's name in `cause`.
- `daemon/sessions/routes_end.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`.
- If the hook refuses a commit on a file you may not edit, stop and report it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `SESSION_ENDED`, `SESSION_INTERRUPTED`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name `session_end` and `session_interrupt` after commit 3.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified, and nothing under `harness/fixtures/` changes.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_end.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?session_(end|interrupt)\b' server.py` prints 0.
- `grep -cE '"function": "session_(end|interrupt)"' scripts/complexity_baseline.json` prints 2, both on the path `daemon/sessions/routes_end.py`.
- `git diff --stat <the card's commit>..HEAD -- harness/fixtures` prints nothing.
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

- `escape_order.ts`, `escape_interrupts_queued.ts` and `editor_escape_interrupt.ts` interrupt turns with Escape; `resume_ended_session.ts` and `resume_after_two_ends.ts` end sessions and resume them; `session_action_signals.ts` traces the session's end and interrupt; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the end and interrupt tags `session_action_signals` checks, in order.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`session_end` and `session_interrupt` live in `daemon/sessions/routes_end.py`; `do_POST`'s suffix table calls them; the baseline entries follow them; the fixtures are unchanged; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: two route methods, 177 lines, three commits.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, the fixtures and the kernel's `session_end` among them.
- [x] Signal contract: no new tag; `where` and `cause` follow the renames.
- [x] Artifact contract is gradable: greps on `server.py` and the baseline, the fixtures' diff, the comment-path check, the test count.
- [x] Observation contract present: the Escape gates, the end-and-resume gates, the session action trace, the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
