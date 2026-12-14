---
id: 135
card: master ruling 5 brought forward (daemon DM9.4's assay half), so R1 can merge
status: closed
pass_kind: functional
---

# Sprint 135 — the research writes report.json; the daemon reads it

## scope

Master ruling 5: "the research writes `report.json` beside its cells, and the daemon's `/api/assays` reads it through `assay_format`. The daemon no longer calls `report_from_cells`." Sprint 132 (R1, branches `card/research-leaves-package` in substrate and `card/research-leaves-package-ui` in substrate-ui, not merged) moved the research out of the package; substrate-ui's `daemon/runs/routes_records.py` `_assay_report` now imports `research.assay.cells`, which the daemon cannot import, so `/api/assay/<name>` would raise. This card makes it right before R1 merges, on top of R1's branches:

- substrate: `assay_format.py` gains the report file's shape and a reader `read_report(cells_path) -> <report> | None` (the file is `report.json` beside the cells file); the research writes `report.json` wherever it finishes a cells file today (find the places `report_from_cells` is called by the research scripts), using `report_from_cells`. Regenerate `report.json` beside each committed `process/runs/assays/*/cells.jsonl` once, by the research's own code, so existing assays keep a report.
- substrate-ui: `_assay_report` reads `report.json` through `substrate.assay_format`; no import of `research`. A cells file with no `report.json` answers the same error the route gives today for a missing assay.

Check what the route returned before (read the route and its callers in `web/`): the JSON it serves must be the same for each committed assay, byte for byte or field for field.

## where to work

Branch from R1's branches, not `modular-refactor`: substrate `git worktree add ../card-assay-report-file -b card/assay-report-file card/research-leaves-package` from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`; substrate-ui `card/assay-report-file-ui` from `card/research-leaves-package-ui`, `node_modules` symlinked, `PYTHONPATH` at the substrate branch's `src` for its commits. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/assay-report-file/`. Push both; merge neither. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. Stop within an hour. Leave no background job running.

## the tests to run

The tests of the files this card changes (`tests/assay/test_assay_cells.py`, the route's tests in substrate-ui if any, found with `git grep -l assay_report`), a before-and-after comparison of the route's JSON for every committed assay, `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`, and substrate-ui's `check_file_size.py`, `check_names.py`, `check_private_imports.py` with this branch as `../substrate`. Nothing else; never the full suite.

## signal report

Both commit hashes; each command's exit code and last line; the route comparison result.

## close

Closed 2026-12-11. substrate `f5cac5de`, substrate-ui `4996ca7b`: `assay_format` gains `ReportFile`, `report_path`, `write_report` and `read_report`; the research writes the report beside its cells; the daemon's `_assay_report` reads it and imports no research. The route served byte-identical JSON for all 8 committed assays before and after. A cells file named `cells.jsonl` takes `report.json` beside it; any other takes `<name>.report.json`, because a daemon results folder is flat.
