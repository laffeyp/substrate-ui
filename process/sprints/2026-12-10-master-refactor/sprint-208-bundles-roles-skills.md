---
id: 208
card: orchestration O-14 (bundles, prompts, skills, names, MCP channel)
status: closed
pass_kind: functional
---

# Sprint 208 — bundles, roles, skills and names leave the session package

## scope

Cards orchestration O-14 (bundles, prompts, skills, names, MCP channel) of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

What a session is told, its bundles, its role, the state of its environment and its skills, leaves the session package for the modules that name it. O-13's prompts need these in place.

- `orchestration/session/naming.py` becomes `orchestration/names.py`.
- `bundles.py` becomes `orchestration/bundles/bundles.py`, with `bundles_index` from `daemon/runs/records.py`, which then holds nothing and goes. The shipped `bundles/` folder moves to `orchestration/bundles/shipped/`.
- `templates/interpolate.py` becomes `bundles/template.py`; the template files and `config.toml` move to `orchestration/bundles/templates/`; the empty `templates/__init__.py` goes.
- `roles.py` becomes `orchestration/prompts/roles.py`, with the shipped role prompts in `orchestration/prompts/role_prompts/`. `environment.py` becomes `orchestration/prompts/baseline.py`. Its `model_id` is card O-22; move it unchanged.
- `skills.py` becomes `orchestration/skills.py`, with the shipped skills beside it in `orchestration/shipped_skills/`, since a folder and a module cannot share one name.
- `mcp_channel.py` becomes `orchestration/mcp_channel.py`. The race in it is card O-26; move it unchanged.

Every data folder is read through `importlib.resources`, and every file of each is in the packaged app's file list (`electron-builder.config.js`).

Tests follow their modules. The daemon, `command_line/`, `server.py` and `substrate_boundary.py` name the new modules.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 202 and 206. Sprint 205 edits `orchestration/session/registry.py`.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the files below, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.4, 1.5, 1.6, 2, 3, O-14, O-22, O-26)
- `orchestration/session/naming.py`, `bundles.py`, `templates/interpolate.py`, `roles.py`, `environment.py`, `skills.py`, `mcp_channel.py`, `daemon/runs/records.py`, `command_line/bundle.py`, `electron-builder.config.js`, `.importlinter`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- The composed prompt of a session, with a bundle, a role and a skill, is the same text.
- `GET /api/bundles` answers the same bytes, and the skill and MCP tool lists are unchanged.

## artifact contract

### Files created

- `orchestration/{names,skills,mcp_channel}.py`, `orchestration/bundles/{bundles,template}.py`, `orchestration/prompts/{roles,baseline}.py`, and the data folders named above.

### Files modified

- Every importer, `electron-builder.config.js` if its list needs it, `WORKING_AGREEMENT.md`. The seven old modules, their data folders and `daemon/runs/records.py` are deleted.

### Content assertions

- `git grep -nE 'session[./](naming|bundles|templates|roles|environment|skills|mcp_channel)\b' -- '*.py' '*.js' '*.sh' '*.ts'` prints nothing that names a module or folder of this repository.
- A script compares every moved function, class and constant with the old text by syntax tree. Report every difference.
- Every data file is byte for byte what it was, and the packaged file list holds each one.
- `git grep -nE '(import|from) (daemon|substrate_boundary)' -- orchestration` prints nothing.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- One scripted session turn with a bundle, a role and a skill, through a served daemon with a temporary state folder, before and after: the same composed prompt, the same record kinds in order, the tags `SESSION_CREATED` then `TURN_ACCEPTED`. `GET /api/bundles` before and after.
- No screen changes, so there is no screenshot.

## done criteria

Bundles, roles, the baseline, skills, names and the MCP channel are each in the module that names them, with their data beside them.

## notes

The shipped data changes address a second time since sprint 201, so the packaged file list is the thing to check.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Modules move and their importers follow in the same commit; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-bundles-roles-skills -b card/bundles-roles-skills modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/bundles-roles-skills.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/bundles-roles-skills/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. Seven modules and 35 data files left the session package: `names.py`, `bundles/`, `prompts/roles.py` and `baseline.py`, `skills.py`, `mcp_channel.py`, with the shipped bundles, templates, role prompts and skills beside them. A syntax-tree comparison found no function changed but the three that find the data, and every data file keeps its hash. `daemon/runs/records.py` is gone. The test of the shipped texts names each of its three folders and fails when one is empty.

Found at the merge: three session modules took event names through `session/topology.py`, which imports them, so none of the three could be imported first, and two test files failed when run alone. The fault came with sprint 201 and hid behind import order. They take the names from `orchestration/vocabulary/` now, and `tests/orchestration/test_modules_import_alone.py` imports every module by itself (e059739a). On the merged tree 532 tests pass.

Rubber Duck Pass, one turn with a bundle, a role and a skill, before and after:
- Narration: SESSION_CREATED, then TURN_ACCEPTED. The same 39 record kinds in order: RunStarted, SessionStarted, seven PromptFragments, UserMessage, the skill's PromptFragment, PromptComposed, ModelReply, four LanguageProfiles, Returned, TerminationMatched. The eight fragment texts are the same.
- Observations: no missing pair, no order broken, no vocabulary gap.
- Owed at the stage's end: a session opened in the packaged app, since the data changed address.
