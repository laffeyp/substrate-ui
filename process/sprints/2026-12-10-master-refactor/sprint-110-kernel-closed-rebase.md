---
id: 110
card: building blocks B4, rebased after sprint 108
status: closed
pass_kind: functional
---

# Sprint 110 — B4 rebased: the closed kernel on the merged tree

## scope

Branch `card/kernel-closed` (commit `35baf526`, sprint 91) moves `kind_buffer` to `views.py`, `Embedded` to `composition.py` (satisfying the new `kernel.protocols.EmbeddedShape`), and `quiescence` to `kernel/termination.py`; removes the three `ignore_imports` rows; adds the "kernel is closed" contract; and repoints 55 importers. It was cut before B1, B2, B13 and the others merged. After sprint 108 has merged, rebase it onto `origin/modular-refactor` so every move holds: B4's moved names import from their new homes; B1's and B2's moved names stay where they went; B4's edits to the deleted `conformance/conformance.py` land in the conformance modules that hold that code now. Import lines only, beyond what sprint 91 did.

substrate-ui follows in its own branch: `substrate_boundary.py` (near line 29) imports `quiescence` from `substrate.termination`; point it at `substrate.kernel.termination`. Grep substrate-ui's tracked Python for any other import of the three moved names from their old homes.

Recorded decision (sprint 91): `Embedded` itself satisfies `EmbeddedShape` (it gains `export_map` and `start()`, delegating to its substrate), per the building-blocks plan section 1.2. Revisit if B15 or B16 put the shape on `EmbeddedSubstrate`.

## where to work

substrate: in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-kernel-closed`, `git fetch`, `git rebase origin/modular-refactor`, resolve, `uv sync --extra dev`, `git push -f origin card/kernel-closed`.
substrate-ui: `git worktree add ../card-boundary-follows-quiescence -b card/boundary-follows-quiescence modular-refactor` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`; push the branch.
Do not merge either. Never `--no-verify`, never bare `git stash`. Commit messages carry no attribution.

## the tests to run

- substrate: `uv run lint-imports` (three contracts kept); `uv run substrate conformance --no-perf` (checks 5 and 7 pass); `uv run pytest tests/kernel tests/conformance tests/test_substrate_ui_boundary_contract.py -q`. Real-model tests are not run.
- substrate-ui: `uv run --project ../card-kernel-closed python -c "import substrate_boundary"` exits 0.

## the rules

- Import lines only. Full-word names. Stop within an hour.

## signal report

Both commit hashes; each command's exit code and last line.

## close

Closed 2026-12-11. substrate `94dc2a83` merged onto the tip with B7 and B14: `kind_buffer` in `views.py`, `Embedded` in `composition.py` (satisfying `EmbeddedShape`; recorded decision: `Embedded` itself satisfies it, revisit if B15 or B16 move the shape), `quiescence` in `kernel/termination.py`; the three `ignore_imports` rows gone; the "kernel is closed" contract kept. The merge repointed the conflicting test imports to `record_views` and `record_reader`, and made `kebab` and `always` public (with the `"always"` name string in `trigger.py` so default trigger ids are unchanged). substrate-ui `d2001143`: the boundary imports `quiescence` from `kernel.termination`. `tool_loop/__init__.py` takes 1 import line (692 to 693). On the merged pair: `mypy --strict`, three import contracts, conformance, 801 kernel, record, conformance, command-line, boundary and SWE-bench solver tests, and the size, name and private-import checks pass.
