---
id: 109
card: building blocks B7, rebased after sprint 108
status: closed
pass_kind: functional
---

# Sprint 109 — B7 rebased: record_reader and record_writer on the merged tree

## scope

Branch `card/record-reader-writer` (commit `9e614972`, sprint 103) splits `kernel/log/record.py` into `record_writer.py` and `record_reader.py` and repoints 202 importers. It was cut before B1, B2, B13 and the others merged, and merging it conflicts. Sprint 108 (B1 rebased) has merged; sprint 110 (B4) is parked, so rebase onto the tree as it is, rebase this branch onto `origin/modular-refactor` so every move holds: imports of the record's names point at `record_reader` or `record_writer`; imports B1 and B2 moved stay where they went; B7's edits to the deleted `conformance/conformance.py` land in the conformance modules that hold that code now. Import lines only, beyond what sprint 103 already did.

Then substrate-ui follows in its own branch: `substrate_boundary.py` lines near 22 and 170 import `read_record` and `read_last_envelope` from `substrate.kernel.log.record`; point them at `record_reader`. Grep substrate-ui's tracked Python for any other `substrate.kernel.log.record` import.

Abbreviated names that came with the move (`ref`, `env`, `buf` in `record_reader.py`; `tmp` in `record_writer.py`) are renamed to full words in this card.

## where to work

substrate: in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-record-reader-writer`, `git fetch`, `git rebase origin/modular-refactor`, resolve, `uv sync --extra dev`, `git push -f origin card/record-reader-writer`.
substrate-ui: `git worktree add ../card-boundary-follows-record -b card/boundary-follows-record modular-refactor` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`; push the branch.
Do not merge either. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

- substrate: `uv run pytest tests/kernel tests/record tests/conformance tests/cli -q`; `uv run substrate conformance --no-perf`; `uv run lint-imports`. Real-model tests (`test_realmodel_*`) are not run. Also `uv run pytest tests/topologies/test_coding_flow.py -q`, which failed in sprint 103 for a reason not confirmed; report whether it fails on `origin/modular-refactor` too.
- substrate-ui: `uv run --project ../card-record-reader-writer python -c "import substrate_boundary"` exits 0.

## the rules

- Import lines, the renames above, nothing else. Stop within an hour.

## signal report

Both commit hashes; each command's exit code and last line.

## close

Closed 2026-12-11. substrate `9200d7d9` plus a rename (`blob_ref` to `blob_reference`): `kernel/log/record.py` became `record_writer.py` and `record_reader.py`, 205 importers repointed on top of B1, B2 and B13; `ref`, `env`, `buf` and `tmp` renamed. substrate-ui `3c628c51`: `substrate_boundary.py` imports from `record_reader`. `record.py`'s size and names baseline entries are removed. On the merged pair: `mypy --strict` and the import contracts pass; 676 command-line, kernel, record and boundary tests pass; `test_coding_flow.py` passes (10), so sprint 103's failure there did not reproduce; the size, name and private-import checks pass. Registry rows in `substrate/process/WORKING_AGREEMENT.md`.
