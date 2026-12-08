---
id: 9
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 9 — `daemon/sessions/`: a session's life, build, list and workspace

## scope

Move four jobs of the session domain out of `server.py` into a package `daemon/sessions/`: the daemon's config and the quit (`lifecycle`), building a session's topology and its tools (`build`), the session list (`catalog`), and the workspace a session runs in and the recent workspaces (`workspaces`). Each name moves with its body and its comments; `server.py` imports back the names its own code uses. Then each module's interface names, the names another module calls, lose their leading underscore. The daemon behaves exactly as before. This is the second of three sprints for batch A5 of `process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r3.md`; sprint 10 moves the rest of `daemon/sessions/`.

## prerequisites

- 8 (`daemon/runs/`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`.

## the rules of a move

- A name moves with its body, its name, its docstring and its comments unchanged, in the order it had in `server.py`, with the comment block directly above it.
- A new module starts with the two header lines every Python file here has, then the one-line docstring this card gives it, then its imports (only what its own code uses), then the moved names. `daemon/sessions/__init__.py` holds the two header lines and `"""Sessions: their life, build, list, workspace, inputs and language."""`.
- `App` stays in `server.py` for now, and these functions use it only in annotations. A module that names `App` imports it as `if TYPE_CHECKING: from server import App`, and nothing under `daemon/` imports `server.py` at run time.
- A call that `server.py` makes through a module today (`paths.sessions_base()`, `resolver.daemon_driver_resolver(...)`, `cli_versions.cli_command(...)`) stays a call through that module in the moved code, and the new module imports the module, not the name.
- Every other moved name `server.py` uses is imported by name. No re-export. A test that reached a moved name through `server` reaches it through its module.
- Inside the package, `workspaces` imports `catalog` (`_recent_workspaces` calls `_list_sessions_snapshot`); no other module of the four imports another. Nothing here imports `daemon.runs`.
- A baselined function that moves (`scripts/complexity_baseline.json`: `_recent_workspaces`, `_remember_workspace`; `scripts/dead_code_baseline.json`: `_is_test_fixture_workspace`) has its entry moved to its new path in the same commit, and no total rises.
- **Write no comments.** A moved name carries its own comments unchanged, and you add none. The only text you write in code is a new module's one-line docstring and a `# noqa:` code where a check requires one. Nothing in code says where code came from, what moved, which sprint, or what you changed: that goes in the commit message.

## the four commits, in this order

1. **`daemon/sessions/lifecycle.py`**, docstring `"""The daemon's config and its quit: the sweep that ends every session, its clocks, and the refusal of a turn once it starts."""`: `_load_daemon_config`, `_interrupt_then_end`, `SHUTDOWN_SWEEP_DEADLINE_S`, `SHUTDOWN_HARD_DEADLINE_S`, `_DaemonStopping`, `_refuse_turn_while_stopping`, `_shutdown_all_sessions`. Also `daemon/sessions/__init__.py`. Tests: `test_background_tasks_daemon_103.py`, `test_esc_while_a_long_session_loads.py`, `test_language_in_child_722.py`, `test_quit_clocks_519.py`, `test_quit_queued_turn_699.py`, `test_server_daemon_shutdown.py`, `test_server_session_queue_cap.py`, `test_server_shutdown_skips_fresh_sessions.py`, `test_server_sigterm_109.py`, `test_session_registry_first_turn_uses_run.py`, `test_shutdown_interrupts_running_turn_101.py`. Commit: `daemon/sessions/lifecycle.py: the daemon's config and its quit, from server.py`.
2. **`daemon/sessions/build.py`**, docstring `"""Building a session: its tools, its topology from the manifest, and the build and review runs it starts."""`: `_tools_for_manifest`, `_allowed_tool_names`, `_build_session_topology_from_manifest`, `_run_driver`, `_start_build`, `_start_review`. Tests: `test_app_cli_folder_115.py`, `test_background_tasks_daemon_103.py`, `test_old_tilde_workspace_159.py`, `test_reread_endpoints_characterization.py`, `test_run_routes_182.py`, `test_server_daemon_shutdown.py`, `test_server_session_create_tools.py`, `test_server_session_isolate.py`, `test_server_session_patch.py`, `test_server_session_patch_bundle.py`, `test_server_session_patch_per_turn.py`, `test_server_session_patch_tools.py`, `test_server_session_role.py`, `test_server_shutdown_skips_fresh_sessions.py`, `test_session_composite_cascade_end_225b.py`, `test_session_registry_boot_scan_preserves_ended.py`, `test_session_registry_first_turn_uses_run.py`, `test_session_tasks_endpoints_105.py`, `test_session_tool_suite_composition_228.py`. Commit: `daemon/sessions/build.py: building a session, from server.py`.
3. **`daemon/sessions/catalog.py`**, docstring `"""The session list the daemon answers with."""`: `_list_sessions_snapshot`. Tests: `test_server_composition_111.py`, `test_server_session_list.py`, `test_server_signals.py`, `test_server_uds_transport.py`. Commit: `daemon/sessions/catalog.py: the session list, from server.py`.
4. **`daemon/sessions/workspaces.py`**, docstring `"""A session's workspace: its canonical path, its shape, and the recent workspaces."""`: `_RECENT_WORKSPACES_MAX`, `_canonical_workspace`, `_PER_SESSION_SANDBOX_RE`, `_is_per_session_sandbox`, `_is_test_fixture_workspace`, `_classify_workspace_shape`, `_is_temp_workspace`, `_remember_workspace`, `_recent_workspaces`. `_RECENT_WORKSPACES_MAX` sits apart from the others in `server.py`, below `_list_sessions_snapshot`; it moves with its comment and goes first. Tests: `test_server_signals.py`, `test_workspace_temp_paths_093c.py`. Commit: `daemon/sessions/workspaces.py: a session's workspace and the recent ones, from server.py`.

## the renames, after the four moves

One commit per module, in this order, renaming its interface names everywhere they appear: definitions, calls, imports, the strings that name them, the module-qualified form (`lifecycle._shutdown_all_sessions` becomes `lifecycle.shutdown_all_sessions`), the baselines, and any comment or docstring that names the old name (`electron/main.ts` names `_shutdown_all_sessions` in a comment). Whole word, in every tracked file except under `process/`, `runs/` and `_deprecated/`. Before each rename, check that the new name does not already occur as a whole word in a file the rename touches; if it does, stop and report it. A test that pins a renamed function in `SERVER_FAULTED.where` changes with it. Commit message: `<module path>: interface names without the underscore`.

| Module | Old name | New name |
|---|---|---|
| `daemon/sessions/lifecycle.py` | `_load_daemon_config` | `load_daemon_config` |
| | `_interrupt_then_end` | `interrupt_then_end` |
| | `_DaemonStopping` | `DaemonStopping` |
| | `_refuse_turn_while_stopping` | `refuse_turn_while_stopping` |
| | `_shutdown_all_sessions` | `shutdown_all_sessions` |
| `daemon/sessions/build.py` | `_build_session_topology_from_manifest` | `build_session_topology_from_manifest` |
| `daemon/sessions/catalog.py` | `_list_sessions_snapshot` | `list_sessions_snapshot` |
| `daemon/sessions/workspaces.py` | `_canonical_workspace` | `canonical_workspace` |
| | `_is_per_session_sandbox` | `is_per_session_sandbox` |
| | `_remember_workspace` | `remember_workspace` |
| | `_recent_workspaces` | `recent_workspaces` |

A name only its own module and tests use (`_tools_for_manifest`, `_allowed_tool_names`, `_run_driver`, `_start_build`, `_start_review`, `_PER_SESSION_SANDBOX_RE`, `_is_test_fixture_workspace`, `_classify_workspace_shape`, `_is_temp_workspace`, `_RECENT_WORKSPACES_MAX`) keeps its underscore. The two `SHUTDOWN_*` clocks have none.

These test lists come from a search for each name and for the session list's routes. Another test that reaches a moved name through `server` fails when the name leaves; fix it in the commit that moves the name. If a moved name uses a `server.py` name that is neither in this card's groups nor in a `daemon` module, stop and report it.

## signal contract

### Emits

- none new. The session routes and the quit write the same tags with the same payloads.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes its name in its move commit, and `server.py` holds no copy of one.

## artifact contract

### Files created

- `daemon/sessions/__init__.py`, `lifecycle.py`, `build.py`, `catalog.py`, `workspaces.py`

### Files modified

- `server.py`, the test files named above, the two baseline files, and the files the renames reach

### Content assertions

- `grep -cE '^(SHUTDOWN_|_?RECENT_WORKSPACES_MAX|class _?DaemonStopping|def (_?load_daemon_config|_?shutdown_all_sessions|_?build_session_topology_from_manifest|_?start_build|_?list_sessions_snapshot|_?canonical_workspace|_?recent_workspaces|_?remember_workspace)\b)' server.py` prints 0.
- For each old name in the renames table, `git grep -wn '<old name>' -- ':(exclude)process' ':(exclude)runs' ':(exclude)_deprecated' ':(exclude)web/vm/signals' ':(exclude)BLACKBOARD.md' ':(exclude)WORKING_AGREEMENT.md'` prints nothing. The signal vocabulary's versions and the two records keep the names they were written with; the Supervisor updates `WORKING_AGREEMENT.md`.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line, the count to match at the end.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate lint-imports` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

The Supervisor runs these after the sprint, each alone; you do not. Each drives the moved code.

### UI driving steps

- `lifecycle_gates.ts` quits the app with sessions open and kills the daemon; `session_prompt_once_across_restart.ts` and `resume_ended_session.ts` end, restart and resume sessions.
- `choose_folder_starts_session.ts`, `model_half_starts_session.ts`, `ws_column_opens_down.ts`, `left_folds_workspace.ts`, `records_workspace_box.ts` and `git_workspace_label.ts` pick and remember workspaces and draw the recent ones; `workspace_card.ts` reads a session's workspace and shape.
- `delegate_pane.ts` builds a child session; `both_session_shapes.ts` builds a session of each shape.

### Expected log substrings

- each gate's pass line (`lifecycle_gates: all passed`, `<gate>: ok`), and exit 0.

### Expected runtime signals

- the tags each gate checks today: the quit's `APP_QUIT_REQUESTED`, `WINDOW_CLOSED` and `APP_QUIT_COMPLETED` in `lifecycle_gates`.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The four modules hold their names, `server.py` imports back what it uses, every call through a module stays one, the interface names have no underscore, every command above returns its expected code, and the eight commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`): every commit goes to GitHub as it is made. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit, never a rewrite of a pushed one.
- A local variable that would shadow a new module or a new name is renamed in the commit that needs it, and named in your report.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; any local you renamed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: 23 names in four modules, four moves and four renames, about 650 lines, smaller than sprint 7's 955.
- [x] `context_files` covers what the builder needs; no UI file is touched, no SDK bridge.
- [x] Signal contract's `Emits` names no tag; the vocabulary is unchanged.
- [x] Artifact contract is gradable: a grep on `server.py`, a `git grep` per old name, runnable commands.
- [x] Observation contract present: the gates that drive the quit, the session build and the workspace pickers, run by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, one new module and its tests, more than two files. Logged as a hard rule 6 bypass in the hand-author log when the sprint closes, as for sprints 3 to 8.
