---
id: 97
card: building blocks V1
status: closed
pass_kind: docs
---

# Sprint 97 — building blocks V1: the emitted vocabulary 0.8

## scope

The plan's row, verbatim (building-blocks plan, section 4):

> **V1. The emitted vocabulary 0.8: `RunStarted.previous_run_id`.** Vocabulary card (kit hard rule 2: a typed proposal, its ratification on the grounds, a version and a record, before the code). Writes `substrate/process/signals/0.8.json` (0.7's kinds with `RunStarted.previous_run_id: str | None`, absent on a record's first run), `0.8-rationale.md` (the proposal, kind "field added to an existing kind", ratified on ruling 6), relinks `current.json` to `0.8.json`, appends the proposal to `proposals.json`, and records the decision as an `agent-resolved` entry in substrate-ui's `BLACKBOARD.md` (substrate has none). 0.8 because `process/signals/` already holds `0.5.json` to `0.7.json`, declaration-only bumps that left the stamp at 0.4 (`kernel/constants.py:43-52`). Committed records: every committed record or pin that a test compares with a fresh run is regenerated in B9's commit, because the comparison includes `config.vocab_version` (`constants.py:49-50`: "it changes only in a record-regeneration stage"; `diff_regenerated_records.py:13`). Those are `scripts/gen_topology_records.py`'s outputs, checked by `scripts/diff_regenerated_records.py` against the base commit, and the ten frame pins under `tests/fixtures/characterization/` (`resume.frames.json:12` holds `"vocab_version": "0.4"`), rewritten under the pin's regenerate flag; in both, the diff shows only `vocab_version` and fields already excluded. Every committed record that is only read (`tests/golden/parked_session.record` and the other stored records replay reads) keeps stamp 0.4 and is not regenerated; replay level 2 reads each unchanged, which is what shows that 0.4 records stay readable. The card changes no code. Gate: `0.8.json` parses and differs from `0.7.json` only in `RunStarted`; `current.json` resolves to it; the BLACKBOARD entry exists.

One change from the row: the BLACKBOARD entry is not written. The Architect's standing rule is that nothing is written to `BLACKBOARD.md` without their word. The ratification is recorded in `0.8-rationale.md` (the proposal, its kind, its grounds: master ruling 6, kit hard rule 2 and `grammar/PRINCIPLES.md` commitment 3) and in `proposals.json`. This card changes no code and regenerates no record; B9 does that.

## context_files

- `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/sdd-kit-3/grammar/PRINCIPLES.md` (the proposal taxonomy)
- `substrate/process/signals/0.7.json`, `0.7-rationale.md` if present, `current.json`, `proposals.json`
- master plan ruling 6

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-vocabulary-0-8 -b card/vocabulary-0-8 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-vocabulary-0-8`. Commit on that branch and push it. Do not merge it. Stage files by name. Never use `--no-verify` or bare `git stash`. Commit messages carry no attribution.

## the tests to run

- `0.8.json` parses, and a structural diff against `0.7.json` shows a change only in `RunStarted` (write the diff as a one-line `python3 -c` and report its output).
- `current.json` resolves to `0.8.json`.

Nothing else.

## the rules

- Write no code. Stop within an hour.

## signal report

Each commit's hash; each command's exit code and output.

## close

Closed 2026-12-11. Commit `89a2a2dc`: `process/signals/0.8.json` (0.7 with `RunStarted.previous_run_id: str | null`, optional), `0.8-rationale.md`, proposal `P-RUNSTARTED-PREVIOUS-RUN-ID` (PAYLOAD_FIELD_PROPOSED, agent-resolved on ruling 6, kit hard rule 2, PRINCIPLES commitment 3) in `proposals.json`, `current.json` to 0.8. Diff against 0.7: only `RunStarted` and the header fields. No BLACKBOARD entry (the Architect's rule). Open: 0.8's RUN-BOUNDARY invariant and the Run stratum note still say one `RunStarted` at seq 0; sprint 106 restates them per run before B9. Checks pass on the merged tree.
