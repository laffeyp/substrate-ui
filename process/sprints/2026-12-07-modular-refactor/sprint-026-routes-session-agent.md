---
id: 26
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 26 — the `/api/agent` bridge in `daemon/sessions/routes_agent.py`

## scope

The agent bridge leaves `Handler`: `POST /api/agent` (`_agent`, 116 lines), which finds or creates a session by name and runs one turn on it. The method becomes a module-level function of the exchange, moves to `daemon/sessions/routes_agent.py`, and is renamed `agent_turn`: `do_POST` calls it, and the bare word `agent` names nothing once it leaves `Handler`, so the name says what it does, as the 2026-12-08 decision on renames did for `run_is_live` and `session_worktree_diff`. The daemon answers every request as before. This is the fourteenth family of batch A7 and the last of `daemon/sessions/` (the plan's `daemon/sessions/routes_agent.py` row, section 3.1).

## prerequisites

- 25 (the language route)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._agent`, `do_POST`), `daemon/sessions/routes_turn.py` (`answer_turn_refusal`, which `_agent` calls), `daemon/sessions/language.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 641 passed, 5 skipped, and the Supervisor runs the full suite after you report.

## what the Supervisor checked before this card

- `_agent` uses `self.app`, `self.error`, `self.fault`, `self.json`, and calls `answer_turn_refusal` (from `daemon/sessions/routes_turn.py`); it uses no `server.py` name. `do_POST` alone calls it: `self._agent(parse_qs(urlparse(self.path).query))`.
- `scripts/complexity_baseline.json` has `"function": "Handler._agent"` on `server.py`.
- No file outside `server.py` names `_agent`, outside `process/`, `runs/`, `_deprecated/`, `harness/fixtures/`, the vocabulary versions and the records. No test reads `server.py` as text for it. `agent_turn` occurs nowhere in the repository.
- Nothing in `web/`, `electron/` or `harness/` calls `/api/agent`; its tests are `test_server_agent_compat.py`, `test_server_composition_111.py`, `test_server_security_boundary_110.py`, `test_server_signals.py`.

## the three commits, in this order

1. **The route as a function, in place.** `Handler._agent` becomes a module-level function `_agent(h: Exchange, q: dict[str, list[str]]) -> None` in `server.py`, placed directly above `class Handler(Exchange):`, with its docstring and comments; its body reads `self` as `h`, its call `answer_turn_refusal(self, ...)` becoming `answer_turn_refusal(h, ...)`; nothing else changes. `do_POST`'s call becomes `_agent(self, parse_qs(urlparse(self.path).query))`. The baseline entry's function becomes `_agent`, path still `server.py`. Tests: the four named above. Commit: `server.py: the /api/agent bridge as a function of the exchange`.
2. **`daemon/sessions/routes_agent.py`**, module docstring `"""The /api/agent bridge: one turn on a session found or made by its name."""` (77 characters with its quotes). It holds `_agent`. It imports `Exchange` from `daemon.exchange`, `answer_turn_refusal` from `daemon.sessions.routes_turn`, and the names the body calls from the modules that hold them; `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entry's path becomes `daemon/sessions/routes_agent.py`. Tests: the four named above. Commit: `daemon/sessions/routes_agent.py: the /api/agent bridge, from server.py`.
3. **Its interface name.** `_agent` to `agent_turn`, everywhere it appears: the definition, the call, the import, the baseline entry, a test's expected `where`. Rename only the whole word `_agent`; the many uses of the word `agent` elsewhere do not change. Commit: `daemon/sessions/routes_agent.py: the bridge named agent_turn`.

## the rules of the move

- Commit 1 changes only the signature, `self` to `h`, the two call shapes and the baseline entry's function name. Commit 2 changes nothing in the moved code. Commit 3 changes only the name.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names `_agent` across commit 2, and `agent_turn` after commit 3. `call_site` skips `send`, `json`, `error` and `fault`, so the bridge's refusals report its function's name in `cause`.
- `daemon/sessions/routes_agent.py` sits in the `sessions` layer: it may import `daemon.sessions` modules (`routes_turn` among them) and anything below, never `daemon.runs`.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If the moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `SESSION_CREATED`, `TURN_ACCEPTED`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name `agent_turn` after commit 3.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/sessions/routes_agent.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?agent(_turn)?\b' server.py` prints 0.
- `grep -c '"function": "agent_turn"' scripts/complexity_baseline.json` prints 1, on the path `daemon/sessions/routes_agent.py`.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.

## observation contract

No gate drives `/api/agent`: nothing in the app calls it. The Supervisor runs `npm run test:py` and `fault_signals.ts` after the sprint; you do not.

### UI driving steps

- `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where` on the daemon after the move.

### Expected log substrings

- `fault_signals: ok`, and exit 0.

### Expected runtime signals

- `API_REFUSED` and `SERVER_FAULTED` as `fault_signals` checks them.

### Expected screenshot / visual state

- none.

## done criteria

`agent_turn` lives in `daemon/sessions/routes_agent.py`; `do_POST` calls it; the baseline entry follows it; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one route method, 116 lines, three commits.
- [x] `context_files` covers what the builder needs, `routes_turn.py` for the call it makes; the Supervisor's pre-checks are listed.
- [x] Signal contract: no new tag; `where` and `cause` follow the rename.
- [x] Artifact contract is gradable: greps on `server.py` and the baseline, the comment-path check.
- [x] Observation contract present: no gate drives the route, so its four test files and the fault gate, by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
