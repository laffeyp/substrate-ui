---
id: 212
card: orchestration O-13 (prompts), O-22
status: closed
phase: 5
pass_kind: functional
---

# Sprint 212 — what a model is told has its own modules, and one rule names its model

## scope

Cards orchestration O-13 (prompts), O-22 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

What a model is told is the program's decision, and it is spread over five files of the session package. Each part goes to the module the plan names.

Card O-13, the prompts.
- `orchestration/session/context_windows.py` becomes `orchestration/drivers/context_window.py`: how many tokens a driver can hold is a fact about the driver (master ruling 4). `DriverContextCache`, `resolve_driver_context` and `resolve_driver_context_tokens` join it from `transcript.py`.
- The rest of `transcript.py` splits by decision. `orchestration/prompts/model_prompt.py` holds one call's prompt: the grouping of turns, each event's line, the head, the order of the parts. `orchestration/prompts/history_window.py` holds which turns and tool outputs fit the budget, and the measured scale. `history_window` may import `model_prompt`, never the reverse.
- `session_prompt_producer.py` splits into `prompts/fragments.py` (each session-open source and its precedence), `prompts/continued_session.py` (a continued conversation as events and as turns, with `_continued_turns` from `session/topology.py`) and `prompts/session_prompt_producer.py` (which sources run, and the Producer).
- `interrupt_fragment_producer.py` becomes `prompts/interrupt_fragment.py`; its description stops listing precedences that `fragments.py` owns.
- `notices.py` becomes `prompts/notices.py`.
The five old files go. A name another module imports loses its underscore.

Card O-22, a defect. `prompts/baseline.py` has its own rule for the model a command names: `model_id` reads `--model X` only. `model_from_command` in the context-window module also reads `--model=X` and `-m X`. A Codex command with `-m gpt-5` therefore tells the model it is `codex`. First, as a failing test in its own commit: the three forms give the same model id in the baseline. Then `baseline.py` calls `model_from_command`, and `model_id` goes. Say what a session with no such flag is told, before and after.

Tests that cover moved code follow it: the context-window tests are in `tests/orchestration/drivers/` already. `substrate_boundary.py` names the new modules.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 208. Sprint 211, being built, edits `orchestration/session/registry.py` and no file of this card.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the files below, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.5, 1.7, 2, 3, O-13, O-22), master rulings 3 and 4
- `orchestration/session/transcript.py`, `context_windows.py`, `session_prompt_producer.py`, `interrupt_fragment_producer.py`, `notices.py`, `topology.py`, `views.py`, `orchestration/prompts/baseline.py`, `orchestration/prompts/roles.py`, `.importlinter`
- `tests/orchestration/prompts/`, `tests/orchestration/drivers/test_context_window.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- O-13: every composed prompt is the same text, every fragment keeps its source and precedence, and the compaction of a long session drops the same turns and outputs.
- O-22 changes one line of the baseline, for a command that names its model by `--model=X` or `-m X`, and nothing else.

## artifact contract

### Files created

- `orchestration/prompts/{model_prompt,history_window,fragments,continued_session,session_prompt_producer,interrupt_fragment,notices}.py`, `orchestration/drivers/context_window.py`.

### Files modified

- `orchestration/session/topology.py`, `views.py`, `orchestration/prompts/baseline.py`, every importer, `WORKING_AGREEMENT.md`. The five old modules are deleted.

### Content assertions

- `git grep -nP 'session[./](transcript|context_windows|session_prompt_producer|interrupt_fragment_producer|notices)\b|from \.(transcript|session_prompt_producer|interrupt_fragment_producer|notices) ' -- '*.py'` prints nothing.
- `git grep -nE 'def model_(id|from_command)' -- orchestration` prints one line.
- `git grep -nE '(import|from) orchestration\.(session|turns|inputs|registry)' -- orchestration/prompts orchestration/drivers` prints nothing.
- A script compares every moved function, class and constant with the old text by syntax tree. Report every difference.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- Through a served daemon with a temporary state folder and the deterministic driver, before and after O-13: a session with a bundle, a role, a Length and a Tone; a change of Length between turns; a continued Claude Code transcript; a session long enough to compact. The system text and the prompt of each step are the same but for ids, times and paths, and the record's kinds are in the same order.
- For O-22: the baseline text of a command in each of the three forms, before and after.
- No screen changes, so there is no screenshot.

## done criteria

Each decision about what a model is told has one module under `prompts/` or `drivers/`, no prompt changed but the one line O-22 corrects, and the rule for a command's model is written once.

## notes

Text sent to a model is data: no formatter or line limit may change it.

## self-review checklist

- [x] Scope names one concept, what a model is told; the defect is in a file the first card feeds.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Five files give eight and their importers follow; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-prompts -b card/prompts modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/prompts.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/prompts/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. O-13: five files of the session package are eight modules of orchestration/prompts/ and drivers/. A syntax-tree comparison found every function, constant and text unchanged but for spelled-out names. Three sessions were recorded twice before the move and once after: a bundle with a role, a Length and a Tone and a change of Length; a continued Claude Code transcript; one long enough to compact. Every system text, prompt and record kind is the same. O-22, with its failing test committed first: the baseline calls model_from_command, so a command that names its model by --model=X or -m X is told that model and not the name of its driver; a command with no such flag is told the driver name, as before. Rubber Duck Pass over the three recorded sessions: the same kinds in the same order before and after, no pair missing, no vocabulary gap; the one payload that differs is the model line O-22 corrects. Checks pass on the merged tree.
