---
id: 201
card: orchestration O-35
status: closed
pass_kind: functional
---

# Sprint 201 — the session package moves whole into orchestration/session/, with its tests

## scope

Cards orchestration O-35 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Both repositories change and land together. `substrate/src/substrate/session/`, whole, becomes `orchestration/session/`, and its tests come with it. Nothing is split or renamed inside the package: O-2 to O-14 do that next. Sprint 199 already made its imports public, so the product move is a change of address.

**First commit, in substrate: one home for the calculator tools.** The scripted session and 11 test files use `CALCULATOR` from `examples/tool_loop/calculator.py`, which substrate-ui may not import. The two tools (not the example's policies) move to a module of `substrate.agents.testing`; the example and substrate's tests import them from there. The committed `tool_loop` record still replays the same.

**The package.** Python files, and the data beside them: `bundles/`, `prompts/`, `skills/`, `templates/`, `runs/review_styles/`, `records/`. `ci.py` is a test fixture and goes to `tests/orchestration/fixtures/session_ci_topology.py` with the `session` and `daily` CI records. Package-resource loads by name (`files("substrate.session.runs")`) follow the new address. `bundles.py` and `application_registry.py` still read the manifests in `substrate/topologies/applications/`, which O-12 moves; `bundles.py` reaches them by path from its own file today, so it takes them from the installed package instead. The session package's layer order inside `.importlinter` waits for the split; the contracts that bar substrate internals bind from this commit, with no ignore row but any for `substrate.topologies.applications`, named and marked for O-12.

**Everything that names the old address follows in the same commits:** `substrate_boundary.py`, `command_line/`, `orchestration/tools/listings.py` (its `ignore_imports` row goes), the tests already in substrate-ui, the packaged app's file list if its patterns leave out `.md`, `.toml` or `.jsonl` under `orchestration/`, `scripts/gen_kinds.py` and any other script or harness file that reads the package by path, both `WORKING_AGREEMENT.md` registries, substrate's `pyproject.toml` (layers, forbidden lists, wheel contents). In substrate, `topologies.record_path` loses its `session` case, and `scripts/gen_topology_records.py` and `diff_regenerated_records.py` lose `session` and `daily`; their halves go to one script in substrate-ui. `scripts/gen_parked_session_record.py` moves with its fixture `tests/golden/parked_session.record/`, byte for byte. `scripts/assay_length_drift.py` and its report script drive a session too: they move to substrate-ui's `scripts/` now (building blocks S1 had them later).

**The tests go straight to their final homes.** Use the target column of both substrate-tests plans: `tests/session/`, the orchestration rows of `tests/language/`, the seven files in `tests/topologies/tool_loop/` and `tests/topologies/test_shipped_manifests.py` that use the session package, and the `session` and `daily` half of `tests/record/test_golden_master_18_360.py`. File names lose their sprint numbers as the rows say. A file a row splits, whose other half stays in substrate, is split there. This does the moves of substrate tests 1-M6 and 2-M2; what those cards hold beyond moves stays with them. Support modules that only moved tests use go to `tests/orchestration/support/`; one that both sides use goes to `substrate.agents.testing` if it names no session, and otherwise the report says what was done. Fixtures and golden files follow their tests. The places sprint 197 built `SessionConfig` by hand, and sprint 198's `session_records.py`, take the moved helpers. The moved tests need substrate's 30-second limit and automatic asyncio mode: set the limit for `tests/orchestration/` in its `conftest.py`, leaving a test's own mark in force, and the mode where pytest reads it.

Read O-35, O-16, sections 2 and 3 of the orchestration plan, and the checks of both test plans. If the whole cannot land in one piece, stop and report where it breaks; do not leave a shim.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 195, 197, 198 and 199.

## context_files

- `sdd-kit-3/AGENTS.md`, both `WORKING_AGREEMENT.md` files (registry rows for what moves, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (sections 2, 3, 5, O-35), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` and `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (the rows of every moved test, the checks, 1-P2, 1-M6, 2-M2), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (2a, 2b, S1)
- `substrate_boundary.py`, `.importlinter`, `electron-builder.config.js`, `pytest.ini`, `tests/conftest.py`, `tests/orchestration/conftest.py`
- in substrate: `pyproject.toml`, `src/substrate/topologies/__init__.py`, `tests/conftest.py`, `examples/tool_loop/calculator.py`

## signal contract

### Emits

None new. The trace tags and the session's record kinds, payloads and order are what they are today.

### Consumes

The files under `context_files`.

### Invariants

- Neither vocabulary is modified; `npm run signals` and `scripts/gen_kinds.py --check` pass with the generated files unchanged.
- One scripted session turn through a served daemon writes the same trace tags and the same record before and after, but for ids, times and paths.

## artifact contract

### Files created

- `orchestration/session/**`, `tests/orchestration/**`, the moved scripts, one record-generating script, the calculator tools' module in `substrate.agents.testing`.

### Files modified

- Those named in the scope.

### Content assertions

- `git ls-files src/substrate/session tests/session` in substrate prints nothing.
- `git grep -nE 'substrate[./]session\b' -- '*.py' '*.toml' '*.ts' '*.js' '.importlinter'` in both repositories finds no code that uses the old address (the state folder `~/.substrate/sessions` and frozen fixtures are not it).
- `git grep -nE '^\s*(from|import) (examples|research|orchestration)' -- src tests` in substrate finds no import of `orchestration`.
- Every moved Python file equals its original but for import lines and resource addresses: compare syntax trees with imports removed, and list each file that differs.
- No file exists in both repositories.

### Command exit codes

- In substrate: `ruff check`, `ruff format --check`, `lint-imports`, `mypy`, `tests/test_public_api.py`, every test file changed, `uv build --wheel` with no `session` path in the wheel: 0.
- In substrate-ui: `lint-imports`, `mypy server.py daemon orchestration command_line`, the moved tests with `-m "not realmodel"`, the tests that import a changed module, `npm run typecheck`, `lint`, `cycles`, `signals`, the five checkers, `check_complexity.py`, `check_dead_code.py`: 0.

## observation contract

### Driving

- `npm run build`, then the gates `turn_attachments_signals`, `session_action_signals` and `main_signals`, each alone: the app starts its daemon on the new address and a session opens, answers and ends.
- `npx tsx harness/golden_master.ts --compare`.
- A served daemon opens a session with the default guidance bundle, a role and a skill: the prompt on the record holds their text, which shows the data files moved with the code.
- The packaged app's file list, resolved from `electron-builder.config.js`, holds `orchestration/session/bundles/standard/style.md`, a role prompt, a skill and a review style.

### Expected signals

- `SERVER_STARTED`, `SESSION_CREATED`, `TURN_ACCEPTED` in that order.

### Expected screen

- Unchanged.

## done criteria

The session code and its tests live in substrate-ui, substrate holds and names none of it, and the app behaves as before.

## notes

Use `git mv` semantics across repositories by copying the bytes and deleting the source, so the two diffs can be matched file by file. Work by script for addresses and names, then read every diff that is not a pure rename. Time allowed: three hours.

## self-review checklist

- [x] Scope names one concept: one package changes address.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. The files left behind would import what had gone; logged under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-session-package-moves`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-session-package-moves/substrate -b card/session-package-moves modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-session-package-moves/substrate-ui -b card/session-package-moves modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-package-moves.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-package-moves/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within three hours and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. All 75 files of the session package left substrate. 72 sit at the same name under `orchestration/session/`; `ci.py` and the CI record are test fixtures now. A syntax-tree comparison of every moved module found two changed beyond imports, `bundles.py` and `runs/review.py`, both in how they find data files. 2,362 test functions before, 2,366 after.

On the merged tree 758 changed tests pass; one failed and was corrected: `tests/test_substrate_import_boundary.py` forbade `scripts/` to import substrate, which the `public-names-only` contract already holds to public names (f79b7b59).

Rubber Duck Pass, one served turn with a tool call, before and after the move:
- Narration: the daemon started (SERVER_STARTED), opened its trace, scanned an empty store (STORE_SCANNED), made a session (SESSION_CREATED), accepted turn 0 (TURN_ACCEPTED), and stopped with one session ended (SERVER_STOPPED, ended 1, failed 0). The record holds the same 58 events in the same order on both trees: RunStarted, SessionStarted, UserMessage, PromptComposed, ModelReply, ToolCall, ToolResult, a second PromptComposed and ModelReply, Returned, SessionEnded, RunFinalised.
- Observation, vocabulary gap: no tag says a session ended by request, as before this card. Deferred.
- Owed at the stage's end: the full suites, and one session opened in the packaged app, because the prompts, skills and bundles changed address.

Correction, 2026-12-13. GitHub's run of this sprint's commits failed: eleven checker tests and one boundary test broke, which the picked tests had not run. Fixed by 572fd43e, 2f6d3ba8 and f1a86c62. The close said the checks passed; it was written before that run ended.
