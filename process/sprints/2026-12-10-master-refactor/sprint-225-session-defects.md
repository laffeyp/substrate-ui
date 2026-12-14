---
id: 225
card: O-19, O-21, O-25, O-27
status: closed
phase: 5
pass_kind: functional
---

# Sprint 225 — six defects in the session's code

## scope

Cards O-19, O-21, O-25, O-27 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Each has a failing test in its own commit, then its fix.

- O-19: `TurnStateView` does not subscribe to `ProducerCompleted` and `ProducerFailed`, so it stays at `TOOL` after a tool while `advance` goes on to `MODEL_STEP`.
- O-21: the seed warning fires above a fixed 0.6 of the window, and the history budget uses `driver_headroom_frac`. Both use the config's fraction.
- O-25: a run's report answers no files and no commits for a worktree git cannot read. The report names the failure in a field it has that carries text; stop and report if none fits.
- O-27: `ci_session_topology(turns=())` raises `IndexError`. It names the empty case.
- The fifth has no card: the closes of sprints 205 and 214 record a `TranscriptCompacted` at the second turn, or the second run, of a session in which nothing was compacted. `model_step` writes it when the history ticket says `changed`, which compares what is cleared and dropped now with what was before. Find why they differ when nothing was dropped or cleared, from the code and one record, and fix it there. A lead from sprint 219: the deterministic driver's window is 4,096 tokens and a session's opening prompt alone is about 5,900, so its second turn does drop the first, and the line is true. If each case the closes name is that one, there is no defect: say so with the record, and correct the two closes. A session that does compact writes what it writes today.
- A sixth, found on 2026-12-13 in substrate's own tests. The kernel gives a Trigger's predicate 100 microseconds and quarantines it for the rest of the run after three evaluations in a row that take longer (`substrate/kernel/firing.py`). `orchestration/turns/threads.py` and `session_runs/run_table.py` run sessions at that default, so on a busy machine a session could lose the Trigger that starts its model or ends its turn, with `PredicateQuarantined` on the record and nothing on the page. Measure the session's slowest predicates on a long record; show with a test what a turn does when one is quarantined for time; then settle on the three grounds what budget a session runs with, or what the person is told, and record why.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 219, which splits the code they are in.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of the modules named, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (O-19, O-21, O-25, O-27, checks 3.8 and 3.9)
- `orchestration/session/`, `orchestration/prompts/history_window.py`, `tests/orchestration/fixtures/session_ci_topology.py`, the closes of sprints 205 and 214, and the tests of each module changed

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.
- Producer kinds, Trigger ids and their order do not change.

## artifact contract

### Files created

- One `test_defect_*.py` for each, in the folder of the module it fixes.

### Content assertions

- Each test's commit comes before its fix, and the report quotes its failure.
- The committed `session` and `daily` records replay unchanged, or the report lists each path that differs and which fix moved it.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver: a session of three short turns, one ended and continued, one long enough to compact twice, one whose seed is 70% of its window, and a held run whose worktree is removed before it ends. Before and after, the record kinds in order and the payloads that changed.

## done criteria

Six faults fixed, each held by a test that was red.

## notes

O-19 is latent: no Trigger reads `MODEL_STEP` today.

## self-review checklist

- [x] Scope names one concept, faults in the session's code.
- [x] `context_files` lists what must be read.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Six small fixes in one package, a commit pair each; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-session-defects -b card/session-defects modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-defects.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-defects/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. O-19, O-21, O-25 and O-27 are fixed, each with its failing test committed first. TurnStateView follows a tool's completion and failure; the seed warning reads the config's headroom fraction; a run's report names the worktree git cannot read; the CI topology refuses empty turns by name. The fifth was no defect: a session's opening prompt is about 5,900 tokens and the deterministic driver's window 4,096, so the TranscriptCompacted at the second turn is true (addenda to sprints 205 and 214).

The sixth. The kernel gives a Trigger's predicate 100 microseconds and quarantines it after three overruns in a row; a session that loses one stays alive and does nothing. Measured over 10, 100 and 1,000 turns and 100 tool steps, idle and with every core busy: the cost does not grow with the record, the first evaluation of a fresh Runtime takes 129 to 192 microseconds, and three in a row never happened on this Mac, though they did on GitHub's machines in substrate's tests. Decision: every Runtime of orchestration runs at 50,000 microseconds, set in orchestration/predicate_budget.py. Grounds: project, the product spec calls the default configurable (N-PERF-2) and sized it for 5,000 appends a second; SDD, hard rule 4 and technique 28; practice, Python's sys.setswitchinterval documentation gives 5 ms as the usual thread switching delay, which a wall-clock reading includes. Revisit if a session's record holds a PredicateQuarantined for budget, if a predicate starts to walk the record, or if the kernel measures CPU time.

Signal contract: no new tag; npm run signals passes at 0.86. Artifact contract: lint-imports 6 kept, ruff, mypy and the six checkers pass; no baseline grew. Observation contract, through a served daemon before and after: three turns that compact twice; one ended and continued; a held build whose worktree is removed while it runs, whose report said nothing and now names the path and git's error, in the parent's TopologyRunEnded and in the notice its next turn reads; a seed at 70% of the window, which warns the same on both sides, since no setting a client can send reaches the headroom fraction: the new rule is reached through SessionConfig alone, and its tests cover 0.5 and 0.8.

Rubber Duck Pass over a session of three turns that compacts twice: each UserMessage has its PromptComposed, ModelReply and Returned; each TranscriptCompacted comes before its PromptComposed and names the range dropped; RunStarted.config.budget_us is 50000. Observation, vocabulary gap: a quarantined Trigger is named by the record alone; in sprint 227. No other observation. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (aaf16a95) and passed.
