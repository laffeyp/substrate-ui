# Sprint 540 — substrate_boundary.py: one import home in substrate-ui

```yaml
---
id: 540
status: closed
status_note: 2026-11-23. substrate_boundary.py binds 105 names across 32 substrate paths; import, ruff check and ruff format checks each exit 0; graded by independent re-run (every source name the 62 in-scope files import is bound, aliases resolved); only substrate_boundary.py added.
phase: substrate-refactor-import-boundary (sequence stage 0)
pass_kind: architecture
depends_on: []
plan: ../substrate/process/planning/2026-11-23-refactor-import-boundary/ROADMAP-2026-11-23-import-boundary.md
---
```

## scope

Create `substrate_boundary.py` at substrate-ui's root. It re-exports, under today's names, every name substrate-ui imports from the `substrate` package — from `substrate.api` and from the internal paths the requirements survey found (`session_registry`, `topologies.session.*`, `tool_loop.*`, `kernel.*`, `adapters`, `language.*`, `assay.cells`, and the rest). This card creates the module only; no other file imports from it yet — cards 541 and 542 repoint the 8 non-test and 54 test files, card 543 adds the contract, card 358 adds the contract test in substrate. One verifiable property: `substrate_boundary` imports cleanly and binds every name that any of substrate-ui's substrate-importing `.py` files currently imports from `substrate`.

## prerequisites

- none (first card of stage 0)

## context_files

- `../sdd-kit-3/AGENTS.md` and the whole kit (first session, read in full)
- `../substrate/process/planning/2026-11-23-refactor-import-boundary/ROADMAP-2026-11-23-import-boundary.md`
- `../substrate/process/planning/2026-11-23-refactor-import-boundary/REQUIREMENTS-2026-11-23-import-boundary.md` — the 62 files and the ~44 substrate paths
- `../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/SEQUENCE-2026-11-09-substrate-refactor.md` — stage 0, and why the boundary exists
- `WORKING_AGREEMENT.md`, `BLACKBOARD.md` (tail)
- the files that import substrate, read to collect the exact names: `server.py`, `session_errors.py`, `demo_topologies.py`, `gen_demo_records.py`, `scripts/gen_kinds.py`, `scripts/read_trace.py`, `harness/shakeout/fixtures/write_session_shapes.py`, `harness/shakeout/lib/prompt_after_change.py`, and the substrate-importing files under `tests/`

## signal contract

### Emits

No new tags. An import module emits nothing.

### Invariants

- No substrate-ui file changes but the new `substrate_boundary.py`.
- Every re-exported name keeps its current spelling; renames happen in later stages, in this one file.
- The module imports substrate's real names, enumerated from the code; it invents none.
- `substrate-ui/_deprecated/` and `substrate-ui/build/` are not in scope (the survey excludes them).

## artifact contract

### Files created

- `substrate_boundary.py` at substrate-ui's root.

### Content assertions

- `substrate_boundary.py` imports from `substrate.api` and from every other substrate path that substrate-ui uses per the requirements survey.
- Every name imported from `substrate` anywhere in substrate-ui's in-scope `.py` files is bound in `substrate_boundary`. The builder enumerates that set from the code and asserts set-equality against the module's bound names.

### Command exit codes

- `uv run --project ../substrate python -c "import substrate_boundary"` returns 0.
- `uv run --project ../substrate ruff check substrate_boundary.py` returns 0.
- `uv run --project ../substrate ruff format --check substrate_boundary.py` returns 0.

## observation contract

`pass_kind: architecture`; no runtime UI. The behaviour to observe is import resolution.

- Write and run a throwaway check: for every in-scope substrate-ui `.py` file, collect each name imported from `substrate`; assert every such name is an attribute of `substrate_boundary`; print the total name count; exit 0. Record the count — it is card 358's contract-test fixture.

## done criteria

`substrate_boundary.py` exists and binds every substrate name substrate-ui uses, under today's names; it imports cleanly; nothing else changed. The name count is recorded.

## notes

- Enumerate the names from the code, never from memory. `substrate.api` is the main surface, but substrate-ui reaches internal paths; re-export both.
- Keep the module a flat list of `from substrate.X import a, b, c` so a later stage renames in one place.

## self-review checklist

- [ ] Scope bounded; one verifiable property (every used name bound).
- [ ] Names enumerated from the in-scope files, not invented.
- [ ] Import check and lint runnable and run.
- [ ] Nothing but `substrate_boundary.py` changed.
