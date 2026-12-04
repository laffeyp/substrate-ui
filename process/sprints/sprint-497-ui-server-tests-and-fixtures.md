# Sprint 497 — substrate-ui wave E: convert the server tests and session-shapes fixture off the builder (stage 11)

```yaml
---
id: 497
status: pending
phase: substrate-ui stage-11 wave E (builder removal, UI side)
pass_kind: architecture
depends_on: [substrate 464, substrate 468]
plan: SEQUENCE :239 (substrate-ui tests that define topologies with api.TopologyBuilder convert)
---
```

## scope

Three substrate-ui files define a topology with `api.TopologyBuilder` and must convert to a `Topology` declaration (SEQUENCE `:239`):

- `tests/test_server_composition_111.py` (`:141` `def topo(b: api.TopologyBuilder)`, uses `b.producer_kind`/`b.initial`/`b.termination`, passed to `api.Runtime(...).run(topo)` at `:150`).
- `tests/test_server_session_interrupt.py` (`:56` `def topo(b)` in `_interruptible_topology()`, uses `b.producer_kind`/`b.trigger`/`b.initial`).
- `harness/shakeout/fixtures/write_session_shapes.py` (`:105` `def _topology(events) -> Callable[[api.TopologyBuilder], None]`).

Apply the proven mapping (substrate card 468): `b.producer_kind(kind, schemas=[E], factory/start=body)` → `Producer(body, (E,))` (kind from body name; pin `name=` via a `StrEnum` only where asserted); `b.initial` → `Initial(producer_obj, …)`; `b.trigger(...)` → `Trigger(on=E, when=…, start=producer_obj, input=…, name=id, policy=…)` over the typed `Ctx`; `b.termination` → `Topology(termination=…)`; a lifecycle-kind subscriber → `Topology(external=(ThatKind,))`. Assemble `Topology(...)`; `Runtime(...).run(topology)` unchanged.

Behaviour-preserving: the server-composition and interrupt tests assert server behaviour (HTTP status, `interrupted`/`landed`, `producer.kind == "model"`, `ProducerCancelled` cause/caller); `write_session_shapes` writes a shakeout fixture. Keep every assertion; keep the fixture's output shape. If `write_session_shapes` produces a committed fixture whose bytes are pinned, keep it byte-identical (pin the body `__qualname__` if a recorded `fingerprint.qualname` appears — substrate card 472 pattern — and FLAG).

## prerequisites
- substrate 464 (`Topology`/`to_registration`), 468 (the mapping).

## context_files
Read in full: `../sdd-kit-3/AGENTS.md` (only); the 3 files IN FULL; the installed `substrate.declaration` (`Topology`/`Producer`/`Initial`/`Trigger`/`Ctx`/`external`); a converted substrate test as a model (e.g. `../substrate/tests/test_runtime.py`).

## signal contract
### Emits
No new tag; same server behaviour asserted.
### Invariants
- None of the 3 files names `TopologyBuilder`/`b.*`; each builds a `Topology`. Every test passes with unchanged assertions; the shakeout fixture's shape is unchanged.

## artifact contract
### Files modified
- `tests/test_server_composition_111.py`, `tests/test_server_session_interrupt.py`, `harness/shakeout/fixtures/write_session_shapes.py`
### Content assertions
- `grep -n 'TopologyBuilder\|b\.producer_kind\|b\.trigger(\|b\.initial(\|b\.termination(' <the 3 files>` returns nothing.
### Command exit codes
- `../substrate/.venv/bin/python -m pytest tests/test_server_composition_111.py tests/test_server_session_interrupt.py -q` 0, same tests passing.
- `../substrate/.venv/bin/python -m pytest tests/ -m "not realmodel" -q` 0 failures.
- `ruff check`/`ruff format --check` on the 3 files clean.

## observation contract
- The server tests keep their assertions (composition result; interrupt parks the session, `ProducerCancelled` with cause `external` and the tiered caller); a per-file run passes. If `write_session_shapes` backs a committed shakeout fixture, that fixture stays byte-identical (regenerate + diff, or pin the qualname).

## done criteria
The 3 files build `Topology` values, name no `TopologyBuilder`, pass unchanged; the substrate-ui suite green; any shakeout fixture byte-identical.

## notes
Behaviour-preserving conversion. The interrupt test's `model` producer + the `ProducerCancelled` path go through `Runtime.cancel_producer` (not a declaration field) — keep that. Run substrate-ui pytest with the substrate venv. Do NOT touch `gen_kinds.py`/`studio.ts` (card 496) or any `_deprecated/`/`process/` history. Parallel worker edits `gen_kinds.py`/`studio.ts` — grade each card on its own files.

## self-review checklist
- [ ] The 3 files build `Topology`; grep clean.
- [ ] Server tests pass with unchanged assertions; the shakeout fixture shape/bytes unchanged.
- [ ] substrate-ui suite + lints green.
```
