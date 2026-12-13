---
id: 219
card: O-10 and O-20
status: closed
phase: 5
pass_kind: functional
---

# Sprint 219 — the session topology is split

## scope

Cards O-10, O-19, O-20, O-21, O-25, O-27 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`orchestration/session/topology.py` (1,661 lines) holds a session's Views, what each Trigger reads, the Triggers, the model step, the stream of a driver, the small Producers and the function that puts them together. Each becomes a module by section 1.7 of the plan, and the functions nested in `session_topology` over 35 local names become functions over `SessionConfig` and the Views.

Moves and the split (O-10), fields first:
- `turn.py` to `turn_state.py`; `run.py` to `run_report.py`.
- `_Vocab`, the eight View declarations and `phase_is` to `views.py`, under public names.
- `driver_stream.py`: the native stream, the harness stream, the thinking frames. `model_step.py`: the `model` Producer, its prompt, wrap-up, script and usage. `lifecycle.py`: `session_started`, `first_message`, `return`, `session_end`, and the tool step with its MCP delivery.
- `trigger_inputs.py`: what a Trigger reads and hands on (slash source, skill, pending changes, prompt input and history ticket, continue input). `triggers.py`: the Triggers, in today's order.
- `topology.py`: `session_topology`, the registration order and the termination. Its `__all__` re-exports twenty-six names it does not own: each importer takes the name from its owner, and the list keeps `session_topology`.

`_model` is one function of about 300 lines. Split it by what it does (the driver command, the history it reads, the notices, the compaction line, the scripted step, the native call, the text or harness call, the reply), so each part is under the complexity limit. The order in which it yields Events is the contract: it does not change. A part that yields Events is an async generator.

What a record holds. A Producer's recorded fingerprint carries its function's qualified name, such as `_model_factory.<locals>._model`. No resume compares it; it is written and read by a person. The names change here, since a name another module imports has no leading underscore. So the committed `session` and `daily` records are written again by `scripts/gen_ci_records.py`, in one commit of their own, and the only field that differs from the old ones is `qualname`. Any other difference is a fault in the split: find it, do not regenerate over it.

The four defects in this code (O-19, O-21, O-25, O-27) are sprint 225, after this one: keep today's behaviour where they show, and do not fix them here.

Dead code (O-20): the module's `_answers_reply`, which the nested one of the same name shadows; `producer_kind_from_lifecycle_payload`; `resolve_driver_context_tokens`, which only tests call. The rest of that row went with earlier sprints. Today one tool answer is read by two rules of one name: keep the one the Triggers use.

Imports inside functions go to the top unless a cycle forbids it; name the cycle if so.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 212 and 214. Sprint 217, being built, deletes `session/registry.py` and does not touch `topology.py`; sprint 215, being built, edits tests that use private names.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for the session topology, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` in full (1.7, section 2's rows for `session/`, checks 3.8 and 3.9, O-10, O-19, O-20, O-21, O-25, O-27)
- every file of `orchestration/session/` but `registry.py`; `orchestration/prompts/`, `orchestration/language/producer.py`, `orchestration/skills.py`, `orchestration/mcp_channel.py`, `orchestration/vocabulary/`
- `orchestration/session_runs/build.py`, `review.py`, `daemon/sessions/build.py`, `substrate_boundary.py`
- `tests/orchestration/session/`, `tests/orchestration/fixtures/session_ci_topology.py`, `tests/orchestration/support/ci_session.py`, `tests/orchestration/applications/test_golden_master.py`, `scripts/gen_ci_records.py`, `scripts/gen_parked_session_record.py`
- every file `git grep -lP 'session\.(topology|turn|run|views)\b|session import (topology|turn|run|views)' -- '*.py'` lists

## signal contract

### Emits

None new. Every Event a session writes today is written, in the same order.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- The producer kinds, the Trigger ids, their order and the View names of the built manifest are today's lists, byte for byte (check 3.8).
- A session at rest from before the split resumes after it.

## artifact contract

### Files created

- `orchestration/session/{driver_stream,model_step,lifecycle,trigger_inputs,triggers,turn_state,run_report}.py`, `tests/orchestration/session/test_session_topology_order.py` (committed first, green on the old code).

### Files deleted

- `orchestration/session/turn.py`, `run.py`. No shim.

### Files modified

- `topology.py`, `views.py`, `config.py`, their importers and tests, the two committed records, the registry rows.

### Content assertions

- `wc -l orchestration/session/*.py`: every file but `registry.py` is under 500 lines.
- `topology.py` defines `session_topology` and the refusal of `all_completed`, and nested functions only where a Producer or a termination needs one.
- `git grep -nP 'session\.(turn|run)\b|producer_kind_from_lifecycle_payload|resolve_driver_context_tokens' -- '*.py' ':(exclude)_deprecated'` prints nothing.
- The old and the new `session` and `daily` records differ in `qualname` and nothing else but ids and times: a script prints each path that differs.
- The complexity baseline loses the entries of `session_topology` and `_model_factory`, and gains none.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, each alone: `escape_interrupts_queued`, `resume_after_two_ends`, `session_prompt_once_across_restart`, `session_action_signals`: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver, with stand-in drivers where a stream is needed, before any edit and after the split:
- a plain turn; a tool turn; a turn that passes its step limit; three failed tools in a row; a skill turn; a driver command; a change of Length, of Tone, of bundle and of driver between turns; an interrupted model and an interrupted tool; a long session that compacts; a continued session; a background task and a held run that end between turns; a session with the language measure on; an exit by its word, by request and by the turn limit; a native stream, a text-mode reply and a harness stream with one MCP call.
- Compare each record's Events in order with their payloads. They are equal but for ids, times and `qualname`.
- A session parked by the old code takes its next turn under the new code.

## done criteria

A reader finds what starts each step of a turn, what it reads and what it writes in three files, none over 500 lines.

## notes

The order test and the observation come first: they are what says the split changed nothing.

## self-review checklist

- [x] Scope names one concept, the session topology.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One file becomes eight and its importers follow; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-session-topology-split -b card/session-topology-split modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-topology-split.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-topology-split/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. orchestration/session/topology.py went from 1,661 lines to 367. Its parts are driver_stream.py, model_step.py, lifecycle.py, trigger_inputs.py and triggers.py; turn.py is turn_state.py and run.py is run_report.py; every file of the folder is under 500 lines. The dead code of O-20 is gone. O-19, O-21, O-25 and O-27 are sprint 225.

Signal contract: no new tag; npm run signals passes at 0.86. Artifact contract: pass, with one exception: harness_stream keeps its complexity of 28, moved with the function, so the baseline holds one entry where it held four. lint-imports 6 kept, mypy and ruff clean. Picked tests on the branch with main merged: 919 passed, 10 skipped, 1 expected failure (O-18). Observation contract: 22 scenes through a served daemon give equal Events before and after but for ids, times and qualname; a session parked by the old code takes its next turn under the new; escape_interrupts_queued, resume_after_two_ends, session_prompt_once_across_restart and session_action_signals each exit 0.

Rubber Duck Pass. The session and daily records hold 50 frames each, as before: RunStarted first with the manifest's Producers in the same order, the same Events between, the same times order. Observation, payload anomaly: five Producer fingerprints name the renamed factories; resolved here, the records are written again and differ in nothing else but times and checksums. Observation, vocabulary gap: the trace gaps the work met are in sprint 227. No other observation. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (40215a10) and passed.
