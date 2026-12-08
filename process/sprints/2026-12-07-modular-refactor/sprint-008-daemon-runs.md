---
id: 8
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 8 — `daemon/runs/`: the applications and the run records

## scope

Move the code that launches topology runs and reads their records out of `server.py` into a package `daemon/runs/` of two modules: the applications a run launches (`applications`) and the run records on disk (`records`). Each name moves with its body and its comments; `server.py` imports back the names its own code uses. Then each module's interface names, the names another module calls, lose their leading underscore. The daemon behaves exactly as before. This is the first of three sprints for batch A5 of `process/planning/2026-12-07-modular-refactor/BREAKDOWN-2026-12-07-modular-refactor-r2.md`; sprints 9 and 10 move the session domain.

## prerequisites

- 7 (`daemon/drivers/`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`.

## the rules of a move

- A name moves with its body, its name, its docstring and its comments unchanged, in the order it had in `server.py`, with the comment block directly above it.
- A new module starts with the two header lines every Python file here has, then a one-line docstring that names its job, then its imports (only what its own code uses), then the moved names. `daemon/runs/__init__.py` holds the two header lines and `"""Topology runs: the applications that launch them and the records they write."""`.
- `App` stays in `server.py` for now, and these functions use it only in annotations. A module that names `App` imports it as `if TYPE_CHECKING: from server import App`, and nothing under `daemon/` imports `server.py` at run time.
- A call that `server.py` makes through a module today (`resolver.daemon_driver_resolver(...)`, `paths.sessions_base()`, `paths.runs_dir()`) stays a call through that module in the moved code, so a test's `monkeypatch.setattr(<module>, ...)` still reaches it. The new module imports the module (`from daemon.drivers import resolver`), not the name.
- Every other moved name `server.py` uses is imported by name. No re-export. A test that reached a moved name through `server` reaches it through its module.
- `applications` and `records` import nothing from each other.
- The section heading `# ── application dispatch: one-shot topology launcher ──────` above `_build_code_review_from_inputs` does not move; the module's docstring names the job.
- A baselined function that moves (`scripts/complexity_baseline.json`, `scripts/dead_code_baseline.json`) has its entry moved to its new path in the same commit, and no total rises.
- **Write no comments.** A moved name carries its own comments unchanged, and you add none. The only text you write in code is a new module's one-line docstring and a `# noqa:` code where a check requires one. Nothing in code says where code came from, what moved, which sprint, or what you changed: that goes in the commit message.

## the two commits, in this order

1. **`daemon/runs/applications.py`**, docstring `"""The applications a topology run launches: builders from wire inputs, the input check, and the runs still live."""`: `_application_spec_to_wire`, `_build_code_review_from_inputs`, `_build_best_of_n_verified_from_inputs`, `_build_research_sweep_from_inputs`, `_APP_BUILDERS`, `_build_pair_coding_composite`, `_COMPOSITE_APP_BUILDERS`, `_validate_topology_inputs`, `_TOPOLOGY_RUN_LINGER_S`, `_forget_finished_topology_runs`, `_is_live`. Also `daemon/runs/__init__.py`. Tests: `test_app_cli_folder_115.py`, `test_pair_coding_composite_225c.py`, `test_server.py`, `test_server_faults.py`, `test_server_session_patch_bundle.py`, `test_server_signals.py`, `test_server_topology_run_225a.py`, `test_server_topology_status_225d.py`. Commit: `daemon/runs/applications.py: the applications a run launches, from server.py`.
2. **`daemon/runs/records.py`**, docstring `"""Run records on disk: names, paths, bundles, the index, and the projections the record routes answer with."""`: `_worktree_diff`, `_SESSION_PREFIXES`, `_SAFE_RECORD_NAME`, `_SESSION_ID_RE`, `_record_path`, `_record_names`, `_resolve_child_name`, `_bundles_index`, `_segment_fingerprint`, `_record_summary`, `_records_index`, `_io`, `_topology_graph`, `_RAW_PROJECTIONS`, `_PROJECTIONS`. `_CT` sits among them in `server.py` and stays there; `_assays_index` and `_assay_report` stay too. Tests: `test_api_record_projection.py`, `test_server.py`, `test_server_composition_111.py`, `test_server_records_bundles.py`, `test_server_security_boundary_110.py`, `test_server_signals.py`. Commit: `daemon/runs/records.py: run records on disk, from server.py`.

## the renames, after the two moves

One commit per module, in this order, renaming its interface names everywhere they appear: definitions, calls, imports, the strings that name them (the 500 answer that names `_APP_BUILDERS` included), the module-qualified form (`records._records_index` becomes `records.records_index`), the baselines, and any comment or docstring that names the old name. Whole word, in every tracked file except under `process/`, `runs/` and `_deprecated/`. Before each rename, check that the new name does not already occur as a whole word in a file the rename touches; if it does, stop and report it. Three occurrences are known and are not collisions: `bundled.record_path(...)` (an attribute of the kernel's `bundled`, in `_record_path` and `tests/test_server.py`), and `PROJECTIONS`, the test's own table in `tests/test_api_record_projection.py`, which reads the daemon's as `records.PROJECTIONS` after the rename. A test that pins a renamed function in `SERVER_FAULTED.where` changes with it. Commit message: `<module path>: interface names without the underscore`.

| Module | Old name | New name |
|---|---|---|
| `daemon/runs/applications.py` | `_application_spec_to_wire` | `application_spec_to_wire` |
| | `_APP_BUILDERS` | `APP_BUILDERS` |
| | `_COMPOSITE_APP_BUILDERS` | `COMPOSITE_APP_BUILDERS` |
| | `_validate_topology_inputs` | `validate_topology_inputs` |
| | `_forget_finished_topology_runs` | `forget_finished_topology_runs` |
| | `_is_live` | `run_is_live` |
| `daemon/runs/records.py` | `_worktree_diff` | `session_worktree_diff` |
| | `_SESSION_PREFIXES` | `SESSION_PREFIXES` |
| | `_SAFE_RECORD_NAME` | `SAFE_RECORD_NAME` |
| | `_record_path` | `record_path` |
| | `_resolve_child_name` | `resolve_child_name` |
| | `_bundles_index` | `bundles_index` |
| | `_records_index` | `records_index` |
| | `_RAW_PROJECTIONS` | `RAW_PROJECTIONS` |
| | `_PROJECTIONS` | `PROJECTIONS` |

A name only its own module and tests use (`_TOPOLOGY_RUN_LINGER_S`, the four builders, `_SESSION_ID_RE`, `_record_names`, `_segment_fingerprint`, `_record_summary`, `_io`, `_topology_graph`) keeps its underscore.

These test lists come from a search for each name and for the routes that reach it. Another test that reaches a moved name through `server` fails when the name leaves; fix it in the commit that moves the name. If a moved name uses a `server.py` name that is neither in this card's groups nor in a `daemon` module, stop and report it.

## signal contract

### Emits

- none new. The topology and record routes write the same tags with the same payloads.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes its name in its move commit, and `server.py` holds no copy of one.

## artifact contract

### Files created

- `daemon/runs/__init__.py`, `daemon/runs/applications.py`, `daemon/runs/records.py`

### Files modified

- `server.py`, the test files named above, and a baseline file when a baselined function moves

### Content assertions

- `grep -cE '^(_?(COMPOSITE_)?APP_BUILDERS|_?(RAW_)?PROJECTIONS|def (_?validate_topology_inputs|_?is_live|run_is_live|_?worktree_diff|session_worktree_diff|_?record_path|_?records_index)\b)' server.py` prints 0.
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

The Supervisor runs these after the sprint, each alone; you do not. Each drives the moved code, and each passed on sprint 6's code.

### UI driving steps

- `lifecycle_gates.ts` starts a best-of-n run through `POST /api/topology/best_of_n_verified/run`; `topologies_live.ts` has the model start a review run and a build run; `run_panes.ts` opens two runs in view-only panes; `delegate_pane.ts` delegates a session to a child.
- `records_keys.ts`, `records_box_width.ts`, `records_workspace_box.ts` and `record_open_signals.ts` drive the records pane and open records; `structure_lists_producers.ts` and `length_tone_rows.ts` read `/api/records/<id>/...`; `npm run gate:daemon-fetch` lists `/api/bundles`.

### Expected log substrings

- each gate's pass line (`lifecycle_gates: all passed`, `<gate>: ok`), and exit 0.

### Expected runtime signals

- the tags each gate checks today: `RECORD_OPENED` three times in `record_open_signals`, the run lifecycle in `lifecycle_gates`.

### Expected screenshot / visual state

- none beyond what the gates check.

## done criteria

The two modules hold their names, `server.py` imports back what it uses, every call through a module stays one, the interface names have no underscore, every command above returns its expected code, and the four commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`): every commit goes to GitHub as it is made. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit, never a rewrite of a pushed one.
- A local variable that would shadow a new module or a new name is renamed in the commit that needs it, and named in your report.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; any local you renamed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: 26 names in two modules, two moves and two renames.
- [x] `context_files` covers what the builder needs; no UI file is touched, no SDK bridge.
- [x] Signal contract's `Emits` names no tag; the vocabulary is unchanged.
- [x] Artifact contract is gradable: a grep on `server.py`, a `git grep` per old name, runnable commands.
- [x] Observation contract present: twelve gates that drive the moved code, run by the Supervisor.
- [ ] Sprint sweet spot: each commit touches `server.py`, one new module and its tests, more than two files. Logged as a hard rule 6 bypass in the hand-author log when the sprint closes, as for sprints 3 to 7.
