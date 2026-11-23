# Sprint 542 — test files import from substrate_boundary

```yaml
---
id: 542
status: closed
status_note: 2026-11-23. 53 test files plus tests/_serving.py repoint to substrate_boundary; no `tests/` file imports substrate directly. `npm run test:py` exits 0 at 445 passed, 5 skipped — the pre-change 444 plus the new card-543 test. Three tests broke on the repoint and are fixed, import-line-equivalent: test_server.py::test_ui_imports_only_sanctioned_substrate_surfaces now exempts substrate_boundary.py (the one file licensed to reach internals); test_server_session_patch_tools.py and test_session_tool_suite_composition_228.py now patch substrate_boundary.session_topology, the name server.py's factory binds, not the module attribute the patch no longer reaches. Graded by full re-run.
phase: substrate-refactor-import-boundary (sequence stage 0)
pass_kind: functional
depends_on: [540]
plan: ../substrate/process/planning/2026-11-23-refactor-import-boundary/ROADMAP-2026-11-23-import-boundary.md
---
```

## scope

Repoint every substrate import in substrate-ui's test files to `substrate_boundary`, the same rewrite as card 541: `from substrate.X import a, b` becomes `from substrate_boundary import a, b`, aliases kept; a module-alias `import substrate.X as y` becomes `from substrate_boundary import <bound name> as y`. The requirements survey found 54 test files (and `tests/_serving.py`, a test helper, which repoints too). No test logic changes; the suite passes unchanged. One verifiable property: no file under `tests/` imports `substrate` directly, and `npm run test:py` passes.

## prerequisites

- 540 (substrate_boundary.py binds every used name, including the private `_record_state`, `_scan_record_status` and the module `session_registry`)

## context_files

- `../sdd-kit-3/AGENTS.md` and the whole kit (first session)
- `substrate_boundary.py`
- `../substrate/process/planning/2026-11-23-refactor-import-boundary/REQUIREMENTS-2026-11-23-import-boundary.md`
- the test files that import substrate (enumerate with `grep -rlE '(from|import) substrate(\.|\s|$)' tests --include='*.py'`)
- `WORKING_AGREEMENT.md`

## signal contract

### Emits
No new tags.
### Invariants
- Only import lines change; no test logic, no assertion.
- A name imported from two substrate paths today (card 540 bound each once on the more public path) repoints to the boundary's single binding; the object is the same (`id()` identical), so behaviour holds.

## artifact contract

### Files modified
- every test file (and `tests/_serving.py`) that imports substrate.
### Content assertions
- `grep -rlE '(from|import) substrate\.' tests --include='*.py'` returns nothing.
- Every repointed name is one `substrate_boundary` binds.
### Command exit codes
- `uv run --project ../substrate ruff check tests` and `ruff format --check tests` return 0.
- `npm run test:py` returns 0 — every test passes through the boundary.

## observation contract

`pass_kind: functional`. The real path: the test suite runs unchanged.
- `grep -rlE '(from|import) substrate\.' tests --include='*.py'` returns nothing.
- `npm run test:py` passes; the pass count equals the pre-change count (record both).

## done criteria

Every substrate-ui test imports substrate only through `substrate_boundary`; the suite passes with the same count as before.

## self-review checklist
- [ ] Only import lines changed; no test behaviour.
- [ ] No direct substrate import remains under `tests/`.
- [ ] `npm run test:py` passes, count unchanged.
