---
id: 29
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 29 — `App` in `daemon/app_state.py`

## scope

`App`, the state every request handler shares (the session registry, its locks, the caches, the runs in flight, the language flights), leaves `server.py` for `daemon/app_state.py`. The twelve `daemon/` modules that name `App` in their annotations import it from `daemon.app_state` in place of `server`. `server.py` imports `App` back, because `main` builds it. The daemon behaves exactly as before. This opens batch A8 of `process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r5.md` (the plan's `daemon/app_state.py` row, section 3.1); A8 runs as sprints 29 to 33, in its layers' order: `app_state`, `handler`, the handler's route tables, `listeners`, `process`.

## prerequisites

- 28 (the record routes; batch A7 done)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py` (the class `App`, lines 182–254, and `main`), `.importlinter`, and each `daemon/` module named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`: the baseline is 642 passed, 5 skipped, and the Supervisor runs the full suite after you report.

## what the Supervisor checked before this card

- `App` (a `@dataclass`, 72 lines with `install_registry` and `register_session_end_cleanups`) uses no other `server.py` name. Its fields' types and defaults come from modules (`LanguageFlights` from `daemon.sessions.language` among them), and `install_registry` builds the session topology through `daemon.sessions.build`, which is why `app_state` sits above `sessions` in `.importlinter`'s layers.
- Twelve modules import `App` as `if TYPE_CHECKING: from server import App`: `daemon/drivers/cli_versions.py`, `login.py`, `resolver.py`, `roster.py`, `daemon/exchange.py`, `daemon/runs/applications.py`, `records.py`, `routes_records.py`, `daemon/sessions/build.py`, `catalog.py`, `lifecycle.py`, `workspaces.py`. Each becomes `if TYPE_CHECKING: from daemon.app_state import App`. The layers contract excludes `TYPE_CHECKING` imports, so a lower layer naming `App` in an annotation stays allowed, and the `daemon-not-server` contract keeps holding.
- 89 test files read `server.App`. `server.py` still uses `App` (`main` builds it), so its import makes `server.App` the same class: no test changes, and no compatibility re-export is added.

## the one commit

**`daemon/app_state.py`**, module docstring `"""The state the request handlers share: the session registry, the caches, the runs in flight."""` (97 characters with its quotes). It holds `App` with the comment block and decorator directly above it, unchanged, and the imports its fields and methods need. In `server.py`, `App` is gone and `from daemon.app_state import App` takes its place among the `daemon` imports; ruff removes the imports `App` alone used. The twelve `TYPE_CHECKING` imports change as above. Tests: `test_server.py`, `test_server_composition_111.py`, `test_server_daemon_shutdown.py`, `test_language_in_child_722.py`, `test_session_language_single_flight.py`, `test_server_session_create.py`, `test_server_signals.py`. Commit: `daemon/app_state.py: App, from server.py`.

## the rules of the move

- `App` moves with its body, its decorator, its docstring and its comments unchanged. The twelve modules change only their one import line.
- No name changes: `App` already has no underscore.
- `daemon/app_state.py` sits in the `app_state` layer: it may import `daemon.sessions`, `daemon.runs` and anything below, never `daemon.handler`, `daemon.listeners`, `daemon.process` or `server`. `lint-imports` checks it.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write in code is the module docstring this card gives and a `# noqa:` code where a check requires one.

If `App` uses a `server.py` name, stop and report it.

## signal contract

### Emits

- none new.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- No module under `daemon/` imports `server`, at run time or under `TYPE_CHECKING`.

## artifact contract

### Files created

- `daemon/app_state.py`

### Files modified

- `server.py`, the twelve `daemon/` modules named above

### Content assertions

- `grep -c '^class App\b' server.py` prints 0.
- `git grep -c 'from server import' -- daemon` prints nothing.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0.

### Command exit codes

Run from the repository root before the commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.

## observation contract

The Supervisor runs these after the sprint, each alone, and `npm run test:py`; you do not.

### UI driving steps

- `lifecycle_gates.ts` boots, kills and quits the daemon; `session_prompt_once_across_restart.ts` restarts the app with sessions on disk, which `install_registry` scans; `language_lens_views.ts` uses the language flights `App` holds; `fault_signals.ts` checks the fault tags.

### Expected log substrings

- each gate's pass line, and exit 0.

### Expected runtime signals

- the quit and boot tags `lifecycle_gates` checks, unchanged.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

`App` lives in `daemon/app_state.py`; nothing under `daemon/` imports `server`; `server.py` imports `App` for `main`; every command returns its expected code; the commit is on `origin/modular-refactor` with the message above; and you leave no background process running when you report.

## notes

- You are the builder. The Supervisor grades your work and records it, the canonical home registry's row included. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of the commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: the commit's hash and files; each command with its exit code and output tail; any test you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one class of 72 lines and twelve import lines, one commit.
- [x] `context_files` covers what the builder needs; the Supervisor's pre-checks are listed, the 89 tests that read `server.App` among them.
- [x] Signal contract: no tag; the invariant that nothing under `daemon/` imports `server` is now complete.
- [x] Artifact contract is gradable: greps on `server.py` and `daemon/`, the comment-path check.
- [x] Observation contract present: the boot, restart, language and fault gates; the full suite by the Supervisor.
- [ ] Sprint sweet spot: the commit touches `server.py`, the new module and twelve import lines. Logged in the hand-author log when the sprint closes.
