# Sprint 543 — the import contract: only substrate_boundary imports substrate

```yaml
---
id: 543
status: closed
status_note: 2026-11-23. The contract is tests/test_substrate_import_boundary.py, an AST scan, not an import-linter contract. Grounds for the swap — project: substrate-ui has no import-linter config and is a tree of loose top-level modules with no __init__.py; SDD resolve-and-record (rule 4); practice: import-linter (grimp) builds its graph from importable packages and raises NotATopLevelModule on a single-file module like server.py, so it cannot cover the repo-root files that matter most. The scan reads every in-scope .py, exempts substrate_boundary.py, excludes _deprecated, build, dist-electron*, .venv, node_modules and process/planning, names the three Python-in-strings files (handoff_live.ts, topologies_live.ts, fetch-python-runtime.sh) it cannot read, and refuses to run vacuous. Graded green; a planted `import substrate` in session_errors.py failed it naming the file, reverted. Revisit if substrate-ui gains a package layout or an import-linter config.
phase: substrate-refactor-import-boundary (sequence stage 0)
pass_kind: functional
depends_on: [541, 542]
plan: ../substrate/process/planning/2026-11-23-refactor-import-boundary/ROADMAP-2026-11-23-import-boundary.md
---
```

## scope

Add an import-linter contract to substrate-ui that forbids importing `substrate` in any substrate-ui Python file except `substrate_boundary.py`. After cards 541 and 542 no file but the boundary imports substrate, so the contract passes and holds the line: a later direct import fails it. Record, outside the contract, the three files that hold substrate imports as Python-in-strings, which import-linter does not read: `harness/shakeout/handoff_live.ts`, `harness/shakeout/topologies_live.ts`, `scripts/fetch-python-runtime.sh`. One verifiable property: `lint-imports` passes now, and adding `import substrate` to any substrate-ui file but `substrate_boundary.py` makes it fail.

## prerequisites

- 541 and 542 (every non-test and test file imports substrate only through the boundary)

## context_files

- `../sdd-kit-3/AGENTS.md` and the whole kit (first session)
- `../substrate/pyproject.toml` — the `[tool.importlinter]` and contract shape substrate uses, as the pattern
- substrate-ui's existing lint config (`pyproject.toml` or an import-linter config file; the author finds its home and records it)
- `substrate_boundary.py`
- `WORKING_AGREEMENT.md`

## signal contract

### Emits
No new tags.
### Invariants
- The contract's one exception is `substrate_boundary`; no other module is privileged.
- The three Python-in-strings files are listed in the contract config's comment or a sibling note, not moved.

## artifact contract

### Files created or modified
- substrate-ui's import-linter config (the contract), and whatever registers it for `lint-imports`.
### Content assertions
- The contract forbids `substrate` as an imported package for every substrate-ui module but `substrate_boundary`.
- The three string-Python files are named in a comment beside the contract.
### Command exit codes
- `uv run --project ../substrate lint-imports` (or the project's import-linter invocation) returns 0.
- The existing gates (`ruff check .`, `npm run build`, `npm run test:py`) return 0.

## observation contract

`pass_kind: functional`. The contract is the check.
- `lint-imports` returns 0 on the current tree.
- A planted `import substrate` added to one substrate-ui module (then removed) makes `lint-imports` return non-zero — run it, show the failure, revert.

## done criteria

The import contract passes and forbids every substrate import outside `substrate_boundary.py`; the three Python-in-strings files are recorded as outside it; a planted direct import is caught.

## self-review checklist
- [ ] The contract's only exception is the boundary module.
- [ ] A planted direct import fails the contract (shown).
- [ ] The three string-Python files are recorded.
