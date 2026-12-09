---
id: 20
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 20 — the session-turn routes in `daemon/sessions/routes_turn.py`

## scope

The session-turn family leaves `Handler`: a turn posted to a session (`POST /api/session/<id>/turn`, `_session_turn`, 192 lines), the refusal a turn gets while the daemon stops (`_answer_turn_refusal`), and the MCP calls a session's tools make (`POST /api/session/<id>/mcp`, `_session_mcp`). The three methods become module-level functions of the exchange, move with `_SKILL_NAME` to `daemon/sessions/routes_turn.py`, and the names other code calls lose the underscore. `_session_turn` moves whole (`BREAKDOWN-2026-12-07-modular-refactor-r5.md`, "After the batches"). The daemon answers every request as before. This is the eighth family of batch A7 (the plan's `daemon/sessions/routes_turn.py` row, section 3.1).

## prerequisites

- 19 (the session catalog routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`_SKILL_NAME`, `Handler._answer_turn_refusal`, `_session_turn`, `_session_mcp`, `_agent`, `do_POST`), `daemon/sessions/routes_catalog.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, `tests/test_server_signals.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable. Run every command in the foreground; start no background shell.

## what the Supervisor checked before this card

- `_answer_turn_refusal` uses `self.error`, `self.json`; `_session_turn` uses `self.app`, `self.error`, `self.fault`, `self.json`, `self.read_json_body`, `self._answer_turn_refusal` and the module-level `_SKILL_NAME`; `_session_mcp` uses `self.app`, `self.error`, `self.json`, `self.read_json_body`, `self.send`. None uses another `server.py` name.
- Callers: `do_POST` calls `_session_turn` and `_session_mcp`; `_session_turn` and `_agent` call `_answer_turn_refusal`. `_agent` stays in `Handler` this sprint, so `_answer_turn_refusal` is called from `server.py` after the move and loses its underscore. `_SKILL_NAME` is used only by `_session_turn` and keeps its underscore.
- `tests/test_server_signals.py` pins `_session_turn` in `API_REFUSED.cause` (lines 119, 120: `r"_session_turn:\d+"`) and in `SERVER_FAULTED.where` (line 122). They hold through commits 1 and 2 and change in commit 3.
- `scripts/complexity_baseline.json` has `"function": "Handler._session_turn"` on `server.py`. No row of `WORKING_AGREEMENT.md`, no comment outside `server.py` and no test reading `server.py` as text names these. `answer_turn_refusal`, `session_turn` and `session_mcp` occur nowhere in `server.py`, `daemon/` or `tests/`.

## the three commits, in this order

1. **The three routes as functions, in place.** `Handler._answer_turn_refusal`, `_session_turn` and `_session_mcp` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`; nothing else changes. The calls change only their shape: `do_POST`'s two calls, `_session_turn`'s `self._answer_turn_refusal(...)` becoming `_answer_turn_refusal(h, ...)`, and `_agent`'s becoming `_answer_turn_refusal(self, ...)`. The baseline entry's function becomes `_session_turn`, path still `server.py`. Tests: `test_server_session_turn.py`, `test_server_session_turn_context.py`, `test_server_signals.py`, `test_turn_attachments_388.py`, `test_turn_attachments_446.py`, `test_turn_attachments_453.py`, `test_server_session_queue_cap.py`, `test_quit_queued_turn_699.py`, `test_dellm_slash_122.py`, `test_server_session_410_after_end.py`. Commit: `server.py: the session-turn routes as functions of the exchange`.
2. **`daemon/sessions/routes_turn.py`**, module docstring `"""A turn: the message posted to a session, its refusals, and the MCP calls a session makes."""` (95 characters with its quotes). It holds, in `server.py`'s order, `_SKILL_NAME` with the comment above it, then the three functions. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entry's path becomes `daemon/sessions/routes_turn.py`. Tests: those of commit 1. Commit: `daemon/sessions/routes_turn.py: the session-turn routes, from server.py`.
3. **Their interface names.** `_answer_turn_refusal` to `answer_turn_refusal`, `_session_turn` to `session_turn`, `_session_mcp` to `session_mcp`, everywhere they appear: definitions, calls, imports, the baseline entry, and `tests/test_server_signals.py` lines 119, 120 and 122 (`r"session_turn:\d+"`, `"where": "session_turn"`). Commit: `daemon/sessions/routes_turn.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, call shapes and the baseline entry's function name. Commit 2 changes nothing in the moved code. Commit 3 changes only names, the three pinned test values among them.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names `_session_turn` across commit 2, and commit 3 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so the turn's refusals still report `_session_turn` (then `session_turn`) in `cause`; only their line numbers change.
- `daemon/sessions/routes_turn.py` sits in the `sessions` layer: it may import `daemon.sessions` modules and anything below, never `daemon.runs`.
- If the hook refuses a commit on a file you may not edit, stop and report it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App` and `_SKILL_NAME`, stop and report it.

## signal contract

### Emits

- none new. `TURN_ACCEPTED`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `cause` and `where` name `session_turn` after commit 3, as `tests/test_server_signals.py` will pin.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_turn.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, `tests/test_server_signals.py`, the other test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?(answer_turn_refusal|session_turn|session_mcp)\b|^_SKILL_NAME' server.py` prints 0.
- `grep -c '"function": "session_turn"' scripts/complexity_baseline.json` prints 1, on the path `daemon/sessions/routes_turn.py`.
- `grep -c 'session_turn' tests/test_server_signals.py` prints 3, and `grep -c '_session_turn' tests/test_server_signals.py` prints 0.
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

- `input_bar.ts` sends turns from panes and the meta pane; `turn_ack_after_attach.ts` sends a turn after an attach and waits for its ack; `turn_attachments_signals.ts` sends turns with attachments; `escape_interrupts_queued.ts` queues a turn and interrupts it; `slash_menu.ts` sends slash commands; `delegate_pane.ts` delegates through a session's MCP tool; `fault_signals.ts` and `invariant_signals.ts` check `API_REFUSED`, `SERVER_FAULTED` and the turn's ordering rules.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `TURN_ACCEPTED` with its attachment counts, as `turn_attachments_signals` checks; `API_REFUSED.cause` naming a route function or a `do_*` method.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`answer_turn_refusal`, `session_turn` and `session_mcp` live in `daemon/sessions/routes_turn.py` with `_SKILL_NAME`; `do_POST` and `_agent` call them; the baseline and the pinned test values follow them; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three route methods and one constant, about 220 lines.
- [x] `context_files` covers what the builder needs, the pinned test included; the Supervisor's pre-checks are listed.
- [x] Signal contract: no new tag; `cause` and `where` follow the rename, pinned by the existing test.
- [x] Artifact contract is gradable: greps on `server.py`, the baseline and the pinned test, the comment-path check, the test count.
- [x] Observation contract present: the turn, attachment, interrupt, slash and delegate gates, and the two signal gates.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
