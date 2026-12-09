---
id: 16
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 16 — the driver routes in `daemon/drivers/routes.py`

## scope

The driver route family leaves `Handler`: the CLI sign-in's five endpoints (`POST /api/cli/<name>/pty/start`, `GET …/pty/stream/<id>`, `POST …/pty/stdin/<id>`, `POST …/pty/close/<id>`, `POST /api/cli/<name>/logout`), the model roster (`GET /api/models`) and a CLI's sign-in status (`GET /api/cli/<name>/status`). The five methods become module-level functions of the exchange; the two GET bodies now inline in `do_GET` become functions beside them; the seven move to `daemon/drivers/routes.py`; the names `server.py` calls lose the underscore. The daemon answers every request as before. This is the fourth family of batch A7 (`process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r5.md`; the plan's `daemon/drivers/routes.py` row, section 3.1).

## prerequisites

- 15 (the workspace write routes)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler`, `do_GET`, `do_POST`), `daemon/workspace/routes_write.py` (the shape of a moved route module), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, and write each command out in full rather than storing it in a variable.

## what the Supervisor checked before this card

- No test reads `server.py` as text for these routes (`tests/test_session_patch_fields_parity_162.py`, the one that reads it, reads `_session_patch`).
- No row of `WORKING_AGREEMENT.md` names these routes, and no baseline file has an entry for them.
- Two comments outside `server.py` name `_cli_pty_stream_endpoint` beside `server.py`: `harness/daemon_events_parity.ts` lines 202 and 377. `scripts/check_server_refs.py` refuses commit 3 until they name `daemon/drivers/routes.py`, so commit 3 changes them.

## the four commits, in this order

1. **The five routes as functions, in place.** `Handler`'s `_cli_pty_start_endpoint`, `_cli_pty_stream_endpoint`, `_cli_pty_stdin_endpoint`, `_cli_pty_close_endpoint` and `_cli_logout_endpoint` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring and comments. Each takes `h: Exchange` in place of `self`, and its body reads `self` as `h`; nothing else in it changes. Their callers change only their call (`self._cli_logout_endpoint(cli_name)` becomes `_cli_logout_endpoint(self, cli_name)`). Commit: `server.py: the driver routes as functions of the exchange`.
2. **The two GET bodies as functions.** `do_GET`'s `/api/models` branch body (`self.json(agent_models(self.app))`) becomes `_models_endpoint(h: Exchange) -> None` with the docstring `"""GET /api/models: the model roster the terminal picks from."""`, and its `/status` branch body (`self.json(cli_status(cli_name))`) becomes `_cli_status_endpoint(h: Exchange, cli_name: str) -> None` with the docstring `"""GET /api/cli/<name>/status: whether the CLI is signed in."""`, both placed after the five. Each branch keeps its match, its `cli_name` parse and its `return`, and calls the function. The comment `# CLI auth read endpoints.` above the `/status` branch stays where it is. Neither body can refuse, so no `API_REFUSED.cause` changes. Commit: `server.py: the model roster and the sign-in status as functions beside the driver routes`.
3. **`daemon/drivers/routes.py`**, module docstring `"""The driver routes: CLI sign-in in a pty, sign-out, a CLI's sign-in status, and the model roster."""`. It holds, in `server.py`'s order, the seven functions of commits 1 and 2, each with the comment block directly above it. It imports `Exchange` from `daemon.exchange` and the names the bodies call from `daemon.drivers.login` and `daemon.drivers.roster`; `App` only under `TYPE_CHECKING` if an annotation names it. The two comments in `harness/daemon_events_parity.ts` name `daemon/drivers/routes.py`. Tests: `test_pty_routes_characterization.py`, `test_cli_adapter_discovery_133.py`, `test_server.py`, `test_server_security_boundary_110.py`, `test_server_signals.py`. Commit: `daemon/drivers/routes.py: the driver routes, from server.py`.
4. **Their interface names.** `server.py` calls all seven: each loses its leading underscore (`_cli_pty_start_endpoint` to `cli_pty_start_endpoint`, and so on for `cli_pty_stream_endpoint`, `cli_pty_stdin_endpoint`, `cli_pty_close_endpoint`, `cli_logout_endpoint`, `models_endpoint`, `cli_status_endpoint`), everywhere they appear: definitions, calls, imports, a test's expected `where`, and the two comments in `harness/daemon_events_parity.ts`. Commit: `daemon/drivers/routes.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only each method's signature, `self` to `h`, and the call sites. Commit 2 changes only the two branches and adds the two functions. Commit 3 changes nothing in the moved code. Commit 4 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` names the same function across commit 3, and commit 4 renames it with the function.
- `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route still reports that route's function name in `cause`; only its line number changes.
- `cli_status` and `agent_models` are the drivers' own functions, already in `daemon/drivers/login.py` and `roster.py`; the new functions call them by those names. Before each rename, check that the new name does not already occur as a whole word in the files it touches; stop and report any collision.
- `daemon/drivers/routes.py` sits in the `drivers` layer: it may import `daemon.exchange` and the other `daemon.drivers` modules, and nothing above them.
- **Write no comments.** The only text you write in code is the module docstring and the two function docstrings this card gives, and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. The sign-in routes write `CLI_STATUS_CHECKED`, `CLI_LOGIN_PROMPTED` and `CLI_LOGIN_FINISHED` with the same payloads.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/drivers/routes.py`

### Files modified

- `server.py`, `harness/daemon_events_parity.ts`, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?(cli_pty_(start|stream|stdin|close)|cli_logout|models|cli_status)_endpoint\b' server.py` prints 0.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After commit 3, `npm run build` returns 0 (a harness comment).
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not.

### UI driving steps

- `cli_login_signals.ts` signs a CLI in through the pty card and traces it; `npm run gate:signin-load` signs in with six streaming panes open, turns from the node and from the window; `model_down_drills.ts`, `no_default_model.ts` and `model_chip_indicator.ts` read the model roster; `fault_signals.ts` checks `API_REFUSED.cause` and `SERVER_FAULTED.where`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- `CLI_STATUS_CHECKED`, `CLI_LOGIN_PROMPTED`, `CLI_LOGIN_FINISHED` in order, as `cli_login_signals` checks them.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The seven driver routes live in `daemon/drivers/routes.py` under names without the underscore; `do_GET` and `do_POST` call them; every command returns its expected code; the four commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. If the hook refuses a commit on a file you may not edit, stop and report it. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Run `npm run test:py` after the last commit, whatever came between.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: five route methods and two inline bodies, about 120 lines.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed.
- [x] Signal contract: no new tag; the sign-in tags unchanged; no `cause` changes.
- [x] Artifact contract is gradable: a grep on `server.py`, the comment-path check, the test count.
- [x] Observation contract present: the sign-in gates, the roster gates and the fault gate.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module and its tests. Logged in the hand-author log when the sprint closes.
