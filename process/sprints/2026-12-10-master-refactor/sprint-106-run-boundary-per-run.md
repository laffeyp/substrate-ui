---
id: 106
card: building blocks V1, its invariant half
status: closed
pass_kind: docs
---

# Sprint 106 — vocabulary 0.8 states the run boundary per run

## scope

Sprint 97 added `RunStarted.previous_run_id` to `substrate/process/signals/0.8.json`. Two statements in 0.8 still describe a record of one run: the `temporal_invariants` entry RUN-BOUNDARY (`RunStarted` at seq 0 exactly once; no event follows `RunFinalised`) and the `sessions` Run stratum note ("seq 0 (exactly once, frame 0)"). Under master ruling 6 a record is a sequence of runs, and building blocks B9 appends a `RunStarted` after a `RunFinalised`. Restate both per run: each run opens with one `RunStarted` and closes with at most one `RunFinalised`; the record's first frame is a `RunStarted` with no `previous_run_id`; after a `RunFinalised` the only frame that may follow is the next run's `RunStarted`, whose `previous_run_id` names the run before.

Write it as a typed proposal, `INVARIANT_PROPOSED`, appended to `proposals.json` with `ratified_into: "0.8"`, ratified agent-resolved on master ruling 6 and kit `grammar/PRINCIPLES.md` commitment 3, and add its section to `0.8-rationale.md`. 0.8 is not yet emitted by any code (the stamp stays 0.4 until B9), so this amends 0.8 rather than opening 0.9. No BLACKBOARD entry.

## context_files

- `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/sdd-kit-3/grammar/PRINCIPLES.md`
- `substrate/process/signals/0.8.json`, `0.8-rationale.md`, `proposals.json`
- master plan ruling 6

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-run-boundary -b card/run-boundary modular-refactor`; work there; `uv sync --extra dev` once (the commit hook needs it). Push the branch; do not merge. Stage files by name. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

- `0.8.json` parses; a structural diff against `0.7.json` shows changes only in `RunStarted`, RUN-BOUNDARY, the Run stratum note and the header fields. Report the diff's one line.
- `proposals.json` parses and its last entry is this proposal.

## the rules

- Write no code. Stop within an hour.

## signal report

The commit hash; each command's exit code and output.

## close

Closed 2026-12-11. Commit `b2deebe0`: 0.8 states the run boundary per run, in `state_transitions` RUN-BOUNDARY (not `temporal_invariants`, as the card said) and the Run stratum note; proposal `P-RUN-BOUNDARY-PER-RUN` (INVARIANT_PROPOSED) ratified into 0.8. A follow-up fixes a test sprint 97 broke and ran no test to see: `test_topology_manifest_461.py` pinned the current vocabulary at 0.7; it now asserts 0.8, both 0.8 proposals ratified, `previous_run_id` on `RunStarted`, and the emitted stamp still 0.4. 62 tests pass. A card that changes a vocabulary file runs the tests that read it.
