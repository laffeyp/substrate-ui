# Sprint 652 — characterization tests of the file routes and the watch

```yaml
---
id: 652
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 652)
---
```

## scope

Pin what the ten file routes (`/files`, `/file` GET and PUT, `/files/list`, `/files/find`, `/lines`, `/bytes`, `/diff`, `/search` GET and POST, `/search/replace`) and the watch stream answer today, on a fixture workspace the test builds (text, binary, nested, ignored, a git repo with one change). Assertions are on the answers as they are, including errors. Verifiable property: every route has at least one case; the file passes on today's `server.py`.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `server.py` `:5178–5600` and routing `:6809–6842`, `:4379–4397`, `:6729`.

## signal contract

### Emits

None.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `tests/test_file_routes_characterization.py` (created)
- `tests/fixtures/workspace_builder.py` (created)

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/ -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.

## observation contract

- Planted break: change one route's answer by one field; the matching test fails; revert.

## done criteria

Stage 5 can move each route and prove its answers unchanged.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
