---
id: 235
card: defects found by REVIEW-2026-12-13-work-through-stage-5.md
status: pending
phase: 5
pass_kind: functional
---

# Sprint 235 — the defects the stage 5 review found

## scope

The review reproduced four defects and named three small faults. Each is fixed here, its failing test first.

1. One save made while a turn keeps the run's loop busy is written to the record once, or not at all when the caller is told it failed.
2. A build's report names each changed file as it is: an unstaged edit, a renamed file, a name with a space or an accent.
3. A background application run that the kernel ended as failed reads as `failed`, with its error.
4. The live follower stops at damage in a sealed segment, the last line too, and names the same line at each read.
5. A name whose manifest could not be written is not found. A manifest keeps a changed parent and refuses a field it does not have. The plan's two checks on the parent link allow what sprint 223 kept.
6. Guides that import modules that are gone, and the scripts they lead to.

## prerequisites

Sprint 228.

## context_files

- `process/planning/2026-12-10-master-refactor/review/REVIEW-2026-12-13-work-through-stage-5.md`
- substrate-ui: `orchestration/inputs/append.py`, `session/run_report.py`, `applications/one_shot_runs.py`, `registry/name_index.py`, `registry/manifest.py`, and their tests
- substrate: `kernel/log/live.py`, `framing.py`, `record_reader.py`; `docs/tutorial.md`, `docs/adding-a-topology.md`, `docs/tool-loop/tool-loop-agent.md`; `scripts/run_tool_agent.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified. An undamaged record reads as before.

## artifact contract

### Content assertions

- Each new test fails on the code before the fix and passes after it.

### Command exit codes

- The tests of the changed modules, `lint-imports`, ruff, mypy and the checkers, in both repositories: 0.

## observation contract

`harness/observation/observe.py --compare` of the checkout before and after, all scenes: no step differs, since no scene holds one of the four defects.

## done criteria

Every finding of the review is fixed or answered in `review/DISPOSITION-2026-12-13-work-through-stage-5.md`.

## self-review checklist

- [ ] Two files or fewer: no. Seven small defects, each with its own test; logged under hard rule 6.
- [x] No new tag.
- [x] Every content assertion is a test.
