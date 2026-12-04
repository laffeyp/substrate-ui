# Sprint 496 — substrate-ui wave E: gen_kinds reads the Topology; Studio names the declaration (stage 11)

```yaml
---
id: 496
status: pending
phase: substrate-ui stage-11 wave E (builder removal, UI side)
pass_kind: architecture
depends_on: [substrate 464]
plan: SEQUENCE :239 (substrate-ui: gen_kinds from the Topology, studio.ts names the declaration)
---
```

## scope

substrate-ui's wave E (SEQUENCE `:239`) — it was not done with substrate's sweep. Two live files name `TopologyBuilder`:

- `scripts/gen_kinds.py` (`:72-79`): `topo = session_topology(...)` (already a `Topology`), then `b = api.TopologyBuilder(); topo(b); reg = b.build()`, then reads `reg.producer_kinds`/`reg.triggers`/`reg.views` to generate `web/vm/envelope_kinds.gen.ts` (+ `statuses`/`controls`/`language_measures.gen.ts`). Replace the builder replay with `reg = topo.to_registration()`. The generated `.gen.ts` files MUST stay BYTE-IDENTICAL (the kinds/triggers/views are the same). Reword the `:9` docstring.
- `web/app/state/studio.ts:131`: the validate message `"ok — builds through the real TopologyBuilder"` is shown to the user. Reword it to name the declaration (e.g. "builds as a real `Topology` declaration") — SEQUENCE `:239` ("the Studio's validate message names the declaration in place of `TopologyBuilder`").

Byte-identical: `to_registration()` yields the same `Registration` the builder replay did, so `gen_kinds.py` writes the same `.gen.ts` bytes. Only the Studio string changes for the user.

## prerequisites
- substrate 464 (`Topology.to_registration()` exists in the installed substrate).

## context_files
Read in full: `../sdd-kit-3/AGENTS.md` (only); `scripts/gen_kinds.py` IN FULL; `web/app/state/studio.ts` (the `:131` message); the committed `web/vm/*.gen.ts` files (to diff after regeneration).

## signal contract
### Emits
No new tag. The `.gen.ts` files are byte-identical.
### Invariants
- `gen_kinds.py` names no `TopologyBuilder`; it reads `topo.to_registration()`.
- `web/vm/envelope_kinds.gen.ts`, `statuses.gen.ts`, `controls.gen.ts`, `language_measures.gen.ts` are byte-identical after re-running `gen_kinds.py`.
- `studio.ts:131` names the declaration, not `TopologyBuilder`.

## artifact contract
### Files modified
- `scripts/gen_kinds.py`, `web/app/state/studio.ts`
### Content assertions
- `grep -n 'TopologyBuilder\|\.build()' scripts/gen_kinds.py` returns nothing; `grep -n 'TopologyBuilder' web/app/state/studio.ts` returns nothing.
### Command exit codes
- Re-run `gen_kinds.py`; `git diff --stat web/vm/*.gen.ts` shows NO change (byte-identical).
- `../substrate/.venv/bin/python -m pytest tests/ -m "not realmodel" -q` 0 (the vm/kinds tests still pass).
- `npx tsx web/vm/tools/check-vocabulary-parity.ts` (or the repo's vocab-parity check) passes if present.
- `ruff check`/`ruff format --check` on `gen_kinds.py` clean; the TS lints/builds if a check exists.

## observation contract
- Re-running `gen_kinds.py` leaves every `web/vm/*.gen.ts` byte-identical (the proof the Topology path emits the same kinds); the substrate-ui suite passes; the Studio validate message reads the declaration wording.

## done criteria
`gen_kinds.py` reads `to_registration()` and names no `TopologyBuilder`; the `.gen.ts` files are byte-identical; `studio.ts:131` names the declaration; the substrate-ui suite green. substrate-ui no longer uses the builder in these two files.

## notes
Byte-identity of the `.gen.ts` is the guard — `to_registration()` must yield the same `Registration` the `b.build()` replay did (it does; `session_topology()` returns a `Topology`). If a `.gen.ts` diff appears, STOP — the registration differs. Do NOT touch the `_deprecated/`, `process/`, `KIT_DIARY`/`BLACKBOARD` history mentions (not live, not user-facing). The server tests + `write_session_shapes.py` are a separate card. Run substrate-ui pytest with the substrate venv (`../substrate/.venv/bin/python -m pytest`).

## self-review checklist
- [ ] `gen_kinds.py` reads `to_registration()`, names no `TopologyBuilder`/`.build()`; `.gen.ts` files byte-identical after regeneration.
- [ ] `studio.ts:131` names the declaration; no `TopologyBuilder` in it.
- [ ] substrate-ui suite + vocab-parity + lints green.
```
