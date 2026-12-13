---
id: 203
card: orchestration O-13 (drivers)
status: closed
pass_kind: functional
---

# Sprint 203 — the choice of a session's model moves to orchestration/drivers/, one owner for each cache

## scope

Cards orchestration O-13 (drivers) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

This is the half of O-13 that needs nothing from the session package; the prompts half follows sprint 202. It also does the first item of daemon DM9 (the driver caches leave `App`), because a module of `orchestration/` cannot take the daemon's `App`.

- `daemon/drivers/cli_adapters.py` becomes `orchestration/drivers/cli_catalog.py`, whole.
- `cli_versions.py` becomes `orchestration/drivers/cli_versions.py`. An object there owns the version cache and its times, which are the `App` fields `version_cache` and `version_cache_at` today. What reads no cache (`cache_layout_refusal`, `effort_argv`, the pin lookup) stays a function.
- `resolver.py` splits. `ollama_probe.py` holds an object that asks Ollama `/api/show` for a model. That request is written three times today, each with a cache of its own: `model_thinking_cache`, `model_reasoning_cache` and the module global `_MODEL_CLASS_CACHE`. It is written once, keeps one answer per model, and the three questions (class, thinking, reasoning levels) read that answer. An unreachable Ollama is still not cached and gives today's three defaults. `responders.py` holds an object that owns the responder cache and the MCP address (`responder_cache`, `mcp_base`) and gives a session its responder, its MCP flags and its MCP config file. It takes the two objects above, and the sessions folder as a callable, since that folder is resolved at use.
- `roster.py` becomes `orchestration/drivers/roster.py` and takes the two objects it reads.
- `App` holds one reference to each owner, set once; its six cache fields go. `driver_context_cache` stays: its class is the session package's. `listeners.py` tells the responders' owner the bound address. `login.py` and `routes.py` stay in the daemon and import the catalog from its new home. `daemon/drivers/` keeps only those two.

Orchestration imports public names of `substrate` and `substrate.agents`, never `substrate_boundary`. `DriverParamKey` and `SUBSTRATE_MCP_SERVER` come from `substrate.models` until agent library A5 and A25. `classify` moves in this card: `drivers` is below `session`, so once sprint 201 has merged, `orchestration/session/model_class.py` splits into `orchestration/drivers/model_class.py` (`parameter_count`, `classify`, `class_variant`) and `orchestration/bundles/guidance_level.py` (`GuidanceLevel`, `guidance_level`, `guidance_bundle`, `LEVEL_BUNDLES`), the old file goes, and every importer and test follows. No `ignore_imports` row is left.

Tests follow by the daemon plan's rows, to `tests/orchestration/drivers/`, without sprint numbers: `test_cli_adapter_discovery_133`, `test_driver_profile_120`, `test_e2e_cli_reasoning_in_argv`, `test_e2e_ollama_reasoning_in_request`, `test_roster_reasoning_levels_17`, and the driver-only halves of `test_harness_drivers_129` and `test_server_session_driver_params`. The rest stay and follow the imports. No assertion is lost. A test that reached into an `App` cache asks the owner instead. First, as a failing test: asking one model's class, thinking and levels sends Ollama one request.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 195. It lands after sprint 201.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for `daemon/drivers/`, `daemon/app_state.py`, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.5, 3, O-13), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (the `daemon/drivers/` rows, the driver tests' rows, DM9), master ruling 4
- every file under `daemon/drivers/`, `daemon/app_state.py`, `daemon/listeners.py`, `daemon/sessions/build.py`, `daemon/runs/applications.py`, every test that imports `daemon.drivers`

## signal contract

### Emits

None new. No tag is emitted by these modules.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `GET /api/models` answers the same JSON, and each driver runs the same argv.

## artifact contract

### Files created

- `orchestration/drivers/cli_catalog.py`, `cli_versions.py`, `ollama_probe.py`, `responders.py`, `roster.py`; the moved tests.

### Files modified

- `daemon/app_state.py`, `daemon/listeners.py`, `daemon/drivers/login.py`, `daemon/drivers/routes.py`, the callers in `daemon/sessions/` and `daemon/runs/`, `WORKING_AGREEMENT.md`. Deleted: `daemon/drivers/cli_adapters.py`, `cli_versions.py`, `resolver.py`, `roster.py`.

### Content assertions

- `git grep -c 'api/show' -- orchestration daemon` counts one request.
- `git grep -nE 'responder_cache|model_thinking_cache|model_reasoning_cache|version_cache|_MODEL_CLASS_CACHE|mcp_base' -- daemon` prints nothing.
- `git grep -nE 'import (daemon|substrate_boundary)|from (daemon|substrate_boundary)' -- orchestration` prints nothing.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, the moved tests, the tests whose imports changed, with `-m "not realmodel"`, `npm run signals`, the five checkers, `check_complexity.py`, `check_dead_code.py`: 0.

## observation contract

- Against a served daemon with a temporary state folder and Ollama faked on a local port: `GET /api/models` before and after gives the same JSON; report both files' hashes.
- For `claude`, `codex` and `cursor-agent`, with and without a version, an effort level and a session, the argv before and after are the same list; show the table.
- After a build, the gates `cli_login_signals` and `session_action_signals`, each alone: the sign-in card and the model pick work as today.
- No screen changes, so there is no screenshot.

## done criteria

The choice of a session's model lives in `orchestration/drivers/`, each cache has one owner, and Ollama is asked once for what a model can do.

## notes

The three Ollama defaults differ on purpose: an unreachable Ollama means class large, thinking yes, no levels.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Four modules read each other and one `App`; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-drivers -b card/drivers modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/drivers.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/drivers/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. The rules for the responder, the CLI versions and the probe were read beside the old text and carried over whole. Ollama is asked once per model where it was asked three times. GET /api/models is byte-identical and 72 command lines for claude, codex and cursor-agent are the same before and after. model_class.py split in two with every definition unchanged. Rubber Duck Pass over one cli_login_signals run: DRIVER_ROSTER_LOADED, CLI_STATUS_CHECKED, CLI_LOGIN_PROMPTED, then CLI_LOGIN_FINISHED signed in, failed and dismissed, then a clean quit with no signal lost; no pair missing, no order broken. Observation, vocabulary gap: no server tag says a model probe failed, as before this card; deferred. Checks pass on the merged tree; golden master passes with its records unchanged.

Correction, 2026-12-13. GitHub's run of this sprint's merge failed, on the tests sprint 201 had broken. The close said the checks passed; it was written before that run ended.
