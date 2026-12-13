---
id: 221
card: O-11 and O-33
status: closed
phase: 5
pass_kind: functional
---

# Sprint 221 — the daemon stops building sessions

## scope

Cards O-11 and O-33 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

`daemon/sessions/build.py` turns a manifest into a session: its tools, its driver, its context window, its prompt sources, and the build and review runs it may start. That is orchestration's work.

- `orchestration/opening/tool_set.py`: the full suite narrowed to the allow-list, the bash companions, and the program's own tools (O-33), given the application catalog and the sessions as arguments. `list_records`' wrong sentence (`payload.topology`) was a docstring, never text a model read, and went with the comments in substrate `f7e80c66`: nothing is left to correct.
- `orchestration/opening/from_manifest.py`: which manifest field feeds which setting. It builds `SessionConfig` itself; today it goes through the keyword wrapper `session_topology(**settings)` in `substrate_boundary.py`, which loses its last caller in the product. If tests still call the wrapper, it stays until O-16; say how many.
- `orchestration/opening/run_starters.py`: starting a build or a review for a session: the driver for each worktree, the folders, the ids.

`run_topology` and `run_topology_poll` take a client today: `daemon/sessions/build.py` hands them `command_line.daemon_client`, so the daemon reaches its own one-shot runs through a socket, and through TCP port 8765 when the socket is not there. `opening/` may import neither the seam nor `command_line`. After sprint 220 `OneShotRuns` has `start` and `status`: the two tools take that owner, and the `DaemonClient` protocol goes. This changes the route and not the answer, so it is a commit of its own, with a test that starts a run and polls it with no listener up. Ruling 19's words "or call the daemon" are amended in the same commit. The tool offers the model `timeout_seconds`, and the client applies it to the request. The owner's awaited start takes no limit today, so without one the setting would do nothing and a hung application would hold the turn. The awaited start keeps that limit: when it passes, the tool answers as it answers today and the run goes on. A test holds an application past a short limit and reads the answer, first through today's client.

The same tool offers `bundle`, `baseline` and `context`. The client sends them and the route reads only `inputs` and `await_completion` (`daemon/runs/routes_topology.py`), so a model that sets one is told nothing and gets nothing. They leave the tool's schema, usage line and arguments, in a commit of their own. Grounds: nothing in the program reads them; kit technique 47, a thing that is not supported is not offered. Revisit if an application takes one. The usage line also says `timeout_seconds?=600`, and no such default exists: the number goes.

Two more, found in review. A composite application (`pair_coding`) started through the tool opens its two sessions and then raises `KeyError: 'run_id'`, so the model never learns their ids: a failing test, then the tool answers what the route answers. And a refusal's words are written once, in the exception the owner raises, which the route and the tool both read.

`App` is not passed. The modules take what they use: the catalog, the turns, the interrupt, the responders, the probe, the versions, the two tables, the application catalog, the context cache. One frozen value that carries them is fine if it is built once, in one place, and has no method.

`daemon/sessions/build.py` is deleted. The daemon gives the sessions their topology factory as it does today.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 214, 217, 219 and 220. Does not start before 217 and 219 have landed: the first changes what the tools are given, the second where `SessionConfig`'s parts live.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for the modules this card moves, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.8, 3, 5.2, O-11, O-33), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (the row for `build.py`)
- `daemon/sessions/build.py`, `daemon/app_state.py`, `substrate_boundary.py`, `.importlinter`
- `orchestration/sessions.py`, `orchestration/session/config.py`, `topology.py`, `orchestration/delegation/`, `orchestration/session_runs/`, `orchestration/tools/`, `orchestration/skills.py`, `orchestration/drivers/`, `orchestration/prompts/baseline.py`, `orchestration/workspace/folder.py`
- every test `git grep -lP 'sessions\.build|sessions import build|build_session_topology|_tools_for_manifest|_allowed_tool_names|_start_build|_start_review' -- tests harness scripts` lists

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- The tools a session is told about, in order and in text, are today's but for `run_topology`'s three settings that nothing reads and its false default.

## artifact contract

### Files created

- `orchestration/opening/{tool_set,from_manifest,run_starters}.py`.

### Files deleted

- `daemon/sessions/build.py`. No shim.

### Content assertions

- `git grep -nP 'session_topology\(|import session_topology|sessions\.build|sessions import build' -- daemon` prints nothing. The keyword `session_topology_factory` is `Sessions`' own and stays.
- `git grep -nP '\bApp\b|from daemon' -- orchestration` prints nothing but text.
- The JSON of every tool's name, description and schema for a session with no allow-list, with one that names `bash`, and with one that names no program tool: equal before and after but for those changes to `run_topology`.
- The count of test functions is the same before and after.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, each alone: `delegate_pane`, `session_action_signals`, `session_prompt_once_across_restart`: 0.

## observation contract

Through a served daemon with a temporary state folder, the deterministic driver and stand-in command-line drivers, before and after:
- a session with default settings, one with every setting set, one with a workspace under `~`, one with the default role on a small model, one continued from a Claude Code transcript, one with an allow-list, one on a driver that takes tools over MCP; a build, a review in two styles and a delegate from a model step.
- `run_topology` from a model step: awaited, awaited past its `timeout_seconds`, and started then polled; the answers are equal but for ids and times.
- `SessionStarted`, the prompt fragments, the composed prompt and the tool list of each first turn are equal but for ids, times, `budget_us` and those changes to `run_topology`.

## done criteria

The daemon names no tool, prompt or topology of a session.

## notes

The order in which the tools are added is the order a model reads them in.

## self-review checklist

- [x] Scope names one concept, opening a session from its manifest.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One file becomes three and its callers follow; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-session-opening -b card/session-opening modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-opening.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-opening/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. orchestration/opening/ opens a session: tool_set.py its tools, from_manifest.py its SessionConfig, run_starters.py its builds and reviews. daemon/sessions/build.py is gone, and SessionOpening carries what the daemon hands over. run_topology and run_topology_poll call the one-shot runs' owner and no socket; ruling 19's words follow.

Found in review and fixed, each with its failing test first. An awaited run keeps the limit a model sets with timeout_seconds: past it the tool answers "timed out", the run goes on, and a failure after that reaches the caller or the fault log, once. A composite application answers the ids of its two sessions, where it raised KeyError after opening them. run_topology no longer offers bundle, baseline and context, which nothing read, nor a default of 600 seconds that did not exist. A refusal's words, a composite's answer and a poll's answer are each written once; the route's bodies and status codes are unchanged. command_line/daemon_client.py loses two functions nothing calls.

Not done, because the card was wrong: list_records' description never held the sentence the card wanted corrected. session_topology_factory, Sessions' keyword, keeps its name. The wrapper session_topology(**settings) has five callers left, four tests and scripts/gen_kinds.py; O-16 takes them.

Signal contract: no new tag; npm run signals passes at 0.86. Artifact contract: lint-imports 6 kept, ruff, mypy and the six checkers pass; no baseline grew; 652 picked tests pass, 5 skipped. Observation contract, through a served daemon before and after: ten session shapes, a build, a review, a delegate and the tool JSON under three allow-lists are equal but for ids, times, RunStarted.config.budget_us (sprint 225), run_topology's usage line and schema, and what the shorter text changes; a run starts and is polled with no listener up. delegate_pane, session_action_signals and session_prompt_once_across_restart each exit 0.

Rubber Duck Pass over a default session's first turn, 35 events: RunStarted, SessionStarted, seven PromptFragments in source order, UserMessage, PromptComposed, ModelReply, four LanguageProfiles, Returned, TerminationMatched; every ProducerStarted has its ProducerCompleted. Observation, payload anomaly: UserMessage.slash_source reads "daemon" for a turn orchestration takes in; recorded, the vocabulary names it so. Observation, payload anomaly: a model that names one of the removed settings has it dropped with no word; recorded, as for any unknown argument today. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (bfa319c3) and passed.
