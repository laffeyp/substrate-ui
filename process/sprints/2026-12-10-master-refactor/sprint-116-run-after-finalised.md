---
id: 116
card: building blocks B9
status: closed
pass_kind: functional
---

# Sprint 116 — building blocks B9

## scope

The plan's row, verbatim (building-blocks plan, section 4):

> **B9. Defect: `Runtime.resume` on a finalised record appends after `RunFinalised`.** Runs after V1, B10, B11 and B14, and after the gates and tests that pin today's behaviour land red: test harness 2d D12 (`session_prompt_once_across_restart.ts:94`) and 2a T2A-11 (`graph_model_lane_on_resume.ts`), each in `harness/gate_index.ts`'s `known_failing` with expiry B9, and substrate tests 1-X5 (`test_append_at_rest_k340.py:122-131`, `xfail(strict=True)`) (master §8 stage 3, ruling 22). This card's commit removes D12's and T2A-11's `known_failing` entries and X5's markers. Test harness 2d D13 is folded in (master ruling 21): this commit also rewrites the header of `harness/shakeout/resume_ended_session.ts` (lines 9-13), which names `server.py _with_session_end_threshold` and the resume past `SessionEnded`, to state the behaviour; that gate's assertions pass before and after. Rewrite in `kernel/run_start.py` (from `runtime.py:489-535`), `kernel/external_event.py` (from `runtime.py:801-888`), `kernel/log/read_model.py`, `replay.py`, `record_views/graph.py`, `record_views/narration.py`. Resume on a record whose last frame is `RunFinalised` appends a `RunStarted` (a new `run_id`, the same manifest, `previous_run_id` naming the run before) and then the `ExternalEvent`; `append_at_rest` on a finalised record writes the same `RunStarted`, the event and a pause, so the record ends at rest (today it raises, `runtime.py:852-858`). `Record.runs()` returns each run's frame span; `topology()`, `run_graph`, `narration_summary`, replay's `complete` and its ceiling read per run. The new run's kind counts and started/ended totals start at zero: today's resume restores them from the whole record (`runtime.py:497-500`), and a `threshold_count` policy reading an earlier run's counts would finalise the new run at once (master ruling 6). This adds a `RunStarted` field: a change to the emitted vocabulary, ratified and recorded by V1 before this code lands. That vocabulary is substrate's, not substrate-ui's: `VOCAB_VERSION` (`kernel/constants.py:43-52`, `kernel/kinds.py` after B1) names `substrate/process/signals/current.json`, whose series already holds `0.5.json` to `0.7.json` (declaration-only bumps that left the stamp at 0.4). The bump is therefore 0.4 to 0.8: V1 writes `substrate/process/signals/0.8.json` and `0.8-rationale.md` and relinks `current.json`; this card sets `VOCAB_VERSION = "0.8"`, the stamp that emits it. substrate-ui's `web/vocabulary/signals/versions/` (today `web/vm/signals/versions/`, at 0.86 per `signals_gen.py:8`) declares no `RunStarted` payload and is not written by this card. Committed records follow V1's rule: the golden-master records and the ten frame pins are regenerated in this commit; `tests/record/test_topology_manifest_461.py:144`, which asserts the stamp `"0.4"`, asserts `"0.8"`; every record that is only read keeps stamp 0.4, and the gate below proves replay reads them unchanged. Spec: ruling 6; RUN-BOUNDARY; AT-REST APPEND (`runtime.py:808-829`). Gate: conformance check 6 on a two-run record; a new test that a `threshold_count` run started after `RunFinalised` does not finalise before its own threshold; new tests for `run_graph` and `narration_summary` on two runs; replay level 2 on every committed record unchanged.

Needs sprints 112 (B10), 113 (T2A-11 red), 105 (D12 red) and 106 (0.8's run boundary) merged. This card ends stage 3. It changes both repositories: the substrate-ui half removes the two `knownFailing` entries and rewrites the header of `harness/shakeout/resume_ended_session.ts`; substrate lands first. Line numbers in the row date from the plan's full read; the files have moved since (B1 to B14 merged), so find each piece by reading the code, and if the code contradicts the row, stop and report it.

## observation contract

On a record built by a session that ends and takes a turn again (the shape `session_prompt_once_across_restart.ts` drives), read the frames and show: frame 0 is `RunStarted` with no `previous_run_id` and `config.vocab_version` "0.8"; the first `RunFinalised` is followed directly by a `RunStarted` whose `previous_run_id` equals the first run's `run_id`; no frame of a run follows its `RunFinalised` except that next `RunStarted`; a `threshold_count` run started after `RunFinalised` does not finalise before its own threshold. Narrate each of these frames in the signal report, tag by tag, and say for each whether 0.8's RUN-BOUNDARY rule holds (`process/signals/0.8.json`, `state_transitions`).

## the tests to run

The row's gate; `uv run pytest tests/kernel tests/record tests/conformance -q` with the three ruling-6 xfails now passing and their markers removed; `uv run substrate replay --level 2` on every committed record, output unchanged; `scripts/diff_regenerated_records.py` against the base commit; `npx tsx harness/run_gates.ts --names graph_model_lane_on_resume,session_prompt_once_across_restart,resume_ended_session` all ok; `python3 scripts/check_gate_index.py` with `knownFailing` empty.

## where to work

substrate: from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-run-after-finalised -b card/run-after-finalised modular-refactor`; `uv sync --extra dev`. If substrate-ui must follow (`substrate_boundary.py`, or the gates the row names), make a substrate-ui branch `card/run-after-finalised-ui` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, symlink `node_modules` to `../substrate-ui/node_modules`, and commit with `PYTHONPATH` set to the substrate branch's `src`. Push both; merge neither; if a push is refused, leave the branches committed and say so. Never `--no-verify`; if a hook fails, fix what it names. Never bare `git stash`. Commit messages carry no attribution.

## the home registry

Edit the existing rows in substrate's `process/WORKING_AGREEMENT.md` for every module this card changes; add a row only for a new module; leave no row naming a path that no longer exists.

## the rules

- Full-word names; a name another module imports carries no leading underscore. One or two import lines added to an oversized file are fine. Nothing trimmed or wrapped to lower a count. Write no comments except where the row says to rewrite one. Stop within an hour.

## signal report

Each commit hash; each command's exit code and last line.

## close

Closed 2026-12-11. substrate `ce0fcd28`, `7a1898b7`, `085e3761`, the merge fix `1564e70a` and `5df754f9`; substrate-ui `4f143ffa`. A resume, or an at-rest append, on a record whose last run finalised starts the next run: a `RunStarted` with a new `run_id`, the same manifest and `previous_run_id` naming the run before; counts start at zero; `Record.runs()` gives each run's frames; the record Views and replay read the latest run. `VOCAB_VERSION` is "0.8"; 18 records and ten frame pins regenerated (stamp only). The ruling-6 xfails pass; `knownFailing` is empty; `graph_model_lane_on_resume`, `session_prompt_once_across_restart` and `resume_ended_session` pass.

Observation contract, a two-run record read frame by frame against 0.8's RUN-BOUNDARY (`state_transitions`): seq 0 `RunStarted`, stamp 0.8, no `previous_run_id` (the record's first run: holds); seq 11 `RunFinalised` closes run 1 (one per run: holds); seq 12 `RunStarted` whose `previous_run_id` names run 1 (the only frame allowed after a `RunFinalised`: holds); seq 19 `RunFinalised`, then nothing (holds). The `threshold_count` run after a `RunFinalised` counts from zero (test passes). Rubber Duck Pass: no out-of-vocabulary tag; one payload change, `previous_run_id`, ratified in V1; one timing note: none. Disposition: resolved here.

The merge with sprint 119 left one `_Lifecycle` sprint 119 had renamed; every run after a finalised one failed with NameError until `1564e70a`. The guard in `SessionRegistry.append_event` keeps today's behaviour (an edit to an ended session raises) until O-18; its test is now a strict expected failure stating the target, as ruling 22 asks (`5df754f9`). `registry.py` carries the guard's 7 lines (2219 to 2226).
