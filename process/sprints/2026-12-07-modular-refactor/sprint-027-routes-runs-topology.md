---
id: 27
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 27 — the topology-run routes in `daemon/runs/routes_topology.py`

## scope

The runs-topology family leaves `Handler`: a run of an application's topology (`POST /api/topology/<name>/run`, `_topology_run`, 142 lines, with its nested `_run_background`), a run's status (`GET /api/topology/<name>/run/<id>`, `_topology_status`), and the composite launch of two sessions that `_topology_run` hands `runs = "session_composite"` applications to (`_topology_run_composite`). The three methods become module-level functions of the exchange, move to `daemon/runs/routes_topology.py`, and the two that `server.py` calls lose the underscore. `_topology_run` moves whole (`BREAKDOWN-2026-12-07-modular-refactor-r5.md`, "After the batches"). The daemon answers every request as before. This is the fifteenth family of batch A7 (the plan's `daemon/runs/routes_topology.py` row, section 3.1).

## prerequisites

- 26 (the `/api/agent` bridge)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (`Handler._topology_run`, `_topology_status`, `_topology_run_composite`, `do_GET`, `do_POST`), `daemon/sessions/routes_agent.py` (the shape of a moved route module), `scripts/complexity_baseline.json`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 641 passed, 5 skipped, and the Supervisor runs the full suite after you report.

## what the Supervisor checked before this card

- `_topology_run` uses `self.app`, `self.error`, `self.fault`, `self.json`, `self.read_json_body` and `self._topology_run_composite`; `_topology_status` uses `self.app`, `self.error`, `self.json`; `_topology_run_composite` uses `self.app`, `self.error`, `self.json`, `self.read_json_body`. None uses a `server.py` name, and none uses a name from `daemon/sessions/`, so `daemon/runs/` keeps importing nothing from `daemon.sessions`.
- Callers: `do_POST` calls `_topology_run`; `do_GET` calls `_topology_status`; `_topology_run` alone calls `_topology_run_composite`, which so keeps its underscore after the move.
- `scripts/complexity_baseline.json` has `"function": "Handler._topology_run"` on `server.py`.
- `tests/test_server.py` defines its own helper `_topology_run(app, base, ...)` (line 191) that posts to the route. It is the test's, not the daemon's: the rename leaves it as it is.
- `tests/test_server_faults.py` line 82 pins `"where": "_run_background"`, the function nested in `_topology_run`. It moves with `_topology_run` and keeps its name, and `fault_where` counts frames under `daemon/`, so the pin holds through every commit.
- No file outside `server.py` names these three, apart from the test helper above; `topology_run` and `topology_status` occur nowhere in `server.py`, `daemon/` or `tests/`.

## the three commits, in this order

1. **The three routes as functions, in place.** `Handler._topology_run`, `_topology_status` and `_topology_run_composite` become module-level functions in `server.py`, placed together directly above `class Handler(Exchange):` in the order they have in `Handler`, each with its docstring, comments and nested functions. Each takes `h: Exchange` in place of `self`; its body reads `self` as `h`, `_topology_run`'s `self._topology_run_composite(...)` becoming `_topology_run_composite(h, ...)`; nothing else changes. `do_POST`'s and `do_GET`'s calls change only their shape. The baseline entry's function becomes `_topology_run`, path still `server.py`. Tests: `test_server_topology_run_225a.py`, `test_server_topology_status_225d.py`, `test_pair_coding_composite_225c.py`, `test_server.py`, `test_server_faults.py`, `test_app_cli_folder_115.py`, `test_server_signals.py`. Commit: `server.py: the topology-run routes as functions of the exchange`.
2. **`daemon/runs/routes_topology.py`**, module docstring `"""Topology runs: launching one, reading its status, and a composite of two sessions."""` (88 characters with its quotes). It holds the three functions, in `server.py`'s order. It imports `Exchange` from `daemon.exchange` and the names the bodies call from the modules that hold them (`daemon.runs.applications` and `records`, `daemon.drivers`, `daemon.paths`, the kernel's boundary); `App` only under `TYPE_CHECKING` if an annotation names it. The baseline entry's path becomes `daemon/runs/routes_topology.py`. Tests: those of commit 1. Commit: `daemon/runs/routes_topology.py: the topology-run routes, from server.py`.
3. **Their interface names.** `_topology_run` (the daemon's function, in `server.py` and the new module) to `topology_run`, `_topology_status` to `topology_status`, everywhere they appear except `tests/test_server.py`'s own helper: definitions, calls, imports, the baseline entry, a test's expected `where`. `_topology_run_composite` and `_run_background` keep their names. Commit: `daemon/runs/routes_topology.py: interface names without the underscore`.

## the rules of the move

- Commit 1 changes only signatures, `self` to `h`, call shapes and the baseline entry's function name. Commit 2 changes nothing in the moved code. Commit 3 changes only names.
- `fault_where` counts frames under `daemon/`, so `SERVER_FAULTED.where` and `RUN_FAULTED.where` name the same functions across commit 2 (`_run_background` among them), and commit 3 renames the two it renames. `call_site` skips `send`, `json`, `error` and `fault`, so a refusal inside a moved route reports its function's name in `cause`.
- `daemon/runs/routes_topology.py` sits in the `runs` layer: it may import `daemon.runs` modules and anything below (`drivers`, `workspace`, `exchange` and the leaves), never `daemon.sessions`. `lint-imports` checks it.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If a moved function uses a `server.py` name other than `App`, stop and report it.

## signal contract

### Emits

- none new. `RUN_STARTED`, `RUN_FAULTED`, `API_REFUSED` and `SERVER_FAULTED` carry the same fields; `where` and `cause` name `topology_run` and `topology_status` after commit 3, `_run_background` throughout.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- `API_REFUSED.cause` names a route function or a `do_*` method, never `send`, `json`, `error` or `fault`.

## artifact contract

### Files created

- `daemon/runs/routes_topology.py`

### Files modified

- `server.py`, `scripts/complexity_baseline.json`, the test files named above if a move reaches them

### Content assertions

- `grep -cE 'def _?(topology_run|topology_status|topology_run_composite)\b' server.py` prints 0.
- `grep -c '"function": "topology_run"' scripts/complexity_baseline.json` prints 1, on the path `daemon/runs/routes_topology.py`.
- `grep -c '^def _topology_run' tests/test_server.py` prints 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.

## observation contract

The Supervisor runs these after the sprint, each alone, and `npm run test:py`; you do not.

### UI driving steps

- `lifecycle_gates.ts` starts a best-of-n run through `POST /api/topology/best_of_n_verified/run`; `topologies_live.ts` has a model start a review run and a build run; `run_panes.ts` opens runs in panes and reads their status; `fault_signals.ts` checks `API_REFUSED.cause`, `SERVER_FAULTED.where` and `RUN_FAULTED`.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the run lifecycle tags `lifecycle_gates` and `run_panes` check, unchanged.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`topology_run`, `topology_status` and `_topology_run_composite` live in `daemon/runs/routes_topology.py`; `do_POST` and `do_GET` call the first two; the baseline entry follows `topology_run`; the test's own helper is untouched; every command returns its expected code; the three commits are on `origin/modular-refactor` with the messages above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three route methods, 259 lines, three commits.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, the test helper of the same name and the pinned nested function among them.
- [x] Signal contract: no new tag; `where` and `cause` follow the renames; `_run_background` unchanged.
- [x] Artifact contract is gradable: greps on `server.py`, the baseline and the test helper, the comment-path check.
- [x] Observation contract present: the run, live-model and run-pane gates, and the fault gate; the full suite by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, the new module, the baseline and its tests. Logged in the hand-author log when the sprint closes.
