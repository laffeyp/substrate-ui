---
id: 202
card: orchestration O-2
status: closed
pass_kind: functional
---

# Sprint 202 — the session's names live in four modules with no import cycle

## scope

Cards orchestration O-2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The session's names get one home each, and the import cycle between `vocabulary.py` and `structs.py` ends. `orchestration/session/structs.py` and `orchestration/session/vocabulary.py` (there since sprint 201) become four modules of `orchestration/vocabulary/`, and both files go.

- `events.py`: every event Struct with its fields and defaults unchanged, the two payload parts `Attachment` and `RunSession`, the event-name constants, `SESSION_KINDS`, `TURN_END_KINDS`, `LEGACY_SESSION_KINDS` and `is_session_kind`.
- `kinds.py`: the closed name sets: end, park, return, stop and warning reasons with their legacy maps, tool mode, language stream and pairing, run outcome and role, Producer kinds, Trigger ids, the slash sources and prefixes, the compaction and prompt-strategy names, the exit sentinel. It imports no other module of the four.
- `prompt_sources.py`: `PromptSource`, its sets, legacy names and the two functions over them.
- `controls.py`: `Control`, the positions, defaults and texts, `LANGUAGE_INTENTS`, `HANDOFF_TOOLS`, and `SESSION_CHANGE_FIELDS`, which is built from `Control`.
- `turn_replies` reads a record, so it joins `SessionRecord` in `orchestration/session/record.py`; its import inside the function goes.

`orchestration/session/__init__.py` re-exports names today and orders imports to work round the cycle. With the cycle gone it is empty, as orchestration check 3.6 asks, and every importer, tests included, names the owning module. `substrate_boundary.py` follows. An import that sits inside a function only because of this cycle moves to the top of its module; say which did and which could not.

Each enum value, text and field stays byte for byte. If a name is used nowhere, report it; do not delete it here.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 201.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the session modules, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.1, 2, 3, O-2, O-35)
- `orchestration/session/__init__.py`, `structs.py`, `vocabulary.py`, `record.py`, `substrate_boundary.py`, `scripts/gen_kinds.py`, `.importlinter`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The session's record kinds, their fields, defaults and encoded bytes are unchanged: a record written before reads the same, and the pinned-frame tests compare equal.
- `web/vocabulary/*.gen.ts` are unchanged; `npm run signals` passes.

## artifact contract

### Files created

- `orchestration/vocabulary/events.py`, `kinds.py`, `prompt_sources.py`, `controls.py`.

### Files modified

- `orchestration/session/record.py`, `orchestration/session/__init__.py` (emptied), every importer, `WORKING_AGREEMENT.md`. Deleted: `orchestration/session/structs.py`, `orchestration/session/vocabulary.py`.

### Content assertions

- `git grep -nE 'session\.(structs|vocabulary)|from \.+(structs|vocabulary)\b' -- '*.py'` finds nothing under `orchestration`, `command_line`, `daemon` or `tests`.
- `orchestration/session/__init__.py` is empty.
- `events.py` is imported by none of the other three; `kinds.py` imports none of them.
- A script loads the old and new modules and shows every enum member, constant, text and Struct field and default equal. Report its output.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `scripts/gen_kinds.py --check`, the vocabulary tests, the pinned-frame tests, the changed test files with `-m "not realmodel"`, the five checkers, `check_complexity.py`, `check_dead_code.py`: 0.

## observation contract

- One scripted session turn through a served daemon writes the same record before and after, but for ids, times and paths, and the trace tags `SESSION_CREATED` then `TURN_ACCEPTED`.
- No screen changes, so there is no screenshot.

## done criteria

Every session name lives in one of four modules that import no cycle, and nothing on the record or the wire has changed.

## notes

Over 100 files change an import line. Work by script from a name-to-module map, then read the diff of every file that is not only imports.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Two files become four and their importers follow in the same commit; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-session-names -b card/session-names modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-names.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-names/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. structs.py and vocabulary.py are four modules of orchestration/vocabulary/ that import in one direction, and session/__init__.py is empty. A syntax-tree comparison found every name once and every definition unchanged but turn_replies, whose inner import moved to the top of its file. 14 imports that sat inside functions because of the old cycle moved up. Rubber Duck Pass over one served turn, before and after: SESSION_CREATED then TURN_ACCEPTED, and the same 41 events from RunStarted through SessionStarted, UserMessage, PromptComposed, ModelReply, Returned and SessionEnded to RunFinalised; no pair missing, no order broken, no vocabulary gap. Checks pass on the merged tree.
