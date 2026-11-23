# Sprint 541 — non-test files import from substrate_boundary

```yaml
---
id: 541
status: closed
status_note: 2026-11-23. The 8 non-test files repoint to substrate_boundary; `grep -nE '(from|import) substrate\.'` over them returns nothing. ruff check, ruff format --check, `npx tsc -p harness --noEmit`, `npm run build`, `npm run test:py` each exit 0. Graded by re-run. The repoint surfaced server.py's function-local `from substrate.topologies.session import session_topology` → `from substrate_boundary import session_topology`, which broke two monkeypatch tests; fixed under card 542.
phase: substrate-refactor-import-boundary (sequence stage 0)
pass_kind: functional
depends_on: [540]
plan: ../substrate/process/planning/2026-11-23-refactor-import-boundary/ROADMAP-2026-11-23-import-boundary.md
---
```

## scope

Repoint every substrate import in substrate-ui's 8 non-test Python files to `substrate_boundary`. In each file, a line `from substrate.X import a, b` becomes `from substrate_boundary import a, b`, keeping any `as` alias; a module-alias form `import substrate.X as y` becomes `from substrate_boundary import <bound name> as y` where the boundary binds it. No other line changes; behaviour is unchanged. The 8 files: `server.py`, `session_errors.py`, `demo_topologies.py`, `gen_demo_records.py`, `scripts/gen_kinds.py`, `scripts/read_trace.py`, `harness/shakeout/fixtures/write_session_shapes.py`, `harness/shakeout/lib/prompt_after_change.py`. Function-local imports (several in `server.py`) repoint in place. One verifiable property: no non-test substrate-ui file imports `substrate` directly; every name they used resolves through `substrate_boundary`, and the build-table gates pass.

## prerequisites

- 540 (substrate_boundary.py exists and binds every used name)

## context_files

- `../sdd-kit-3/AGENTS.md` and the whole kit (first session)
- `substrate_boundary.py` — the names it binds
- `../substrate/process/planning/2026-11-23-refactor-import-boundary/REQUIREMENTS-2026-11-23-import-boundary.md`
- the 8 files above
- `WORKING_AGREEMENT.md`

## signal contract

### Emits
No new tags.
### Invariants
- Only import lines change; no logic, no behaviour.
- Every substrate name keeps its spelling and any alias; the boundary is the only new source.
- Test files are out of scope (card 542).

## artifact contract

### Files modified
- the 8 non-test files above.
### Content assertions
- None of the 8 files contains `from substrate.` or `import substrate.` after the change (only `from substrate_boundary import ...`).
- Each repointed name is one `substrate_boundary` binds.
### Command exit codes
- `uv run --project ../substrate ruff check .` and `ruff format --check .` return 0.
- `npx tsc -p harness --noEmit` returns 0.
- `npm run build` returns 0.
- `npm run test:py` returns 0 (the server and shakeout tests still pass).

## observation contract

`pass_kind: functional`. The real path: substrate-ui runs unchanged against the boundary.
- `grep -nE '(from|import) substrate\.' server.py session_errors.py demo_topologies.py gen_demo_records.py scripts/gen_kinds.py scripts/read_trace.py harness/shakeout/fixtures/write_session_shapes.py harness/shakeout/lib/prompt_after_change.py` returns nothing.
- `npm run test:py` passes, proving the server behaves as before through the boundary.

## done criteria

The 8 non-test files import substrate only through `substrate_boundary`; behaviour and the gates are unchanged.

## self-review checklist
- [ ] Only import lines changed; behaviour identical.
- [ ] No direct substrate import remains in the 8 files.
- [ ] Gates run and pass.
