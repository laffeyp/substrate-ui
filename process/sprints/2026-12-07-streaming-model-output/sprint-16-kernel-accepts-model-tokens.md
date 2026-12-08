---
id: 16
status: pending
phase: 4
pass_kind: functional
repo: substrate
---

## scope

Stop the kernel from gatekeeping `reasoning_effort` with a fixed enum. Sprint-09 validated it against `{off, minimal, low, medium, high, xhigh}`; live `/api/show` data (BLACKBOARD 2026-12-08 user) shows real models use tokens outside that set — `max` (claude and several Ollama models), and arbitrary model-defined level strings — so the fixed set wrongly rejects valid levels. The level's authority is the driver/model (the UI offers only what the model advertises); the kernel validates SHAPE only: a non-empty short token.

Change `registry.py`'s `reasoning_effort` check from set-membership to a shape check: a string matching `^[a-z][a-z0-9-]{0,15}$` (a lowercase word such as off, on, minimal, low, medium, high, xhigh, max, or a model-defined level). Reject empty, non-string, or a token with spaces/uppercase/over 16 chars. Update the `set_driver_params` docstring: the value is a driver-defined reasoning level, shape-validated, the driver judges support.

Done when: `set_driver_params` accepts `reasoning_effort` of `"max"`, `"minimal"`, `"low"`…`"xhigh"`, and `"on"`/`"off"`; rejects `""`, a non-string, `"Max"` (uppercase), and `"a b"` (space); the docstring reflects shape-only; the substrate single-version gate is clean.

## prerequisites

- sprint-09 (the current fixed-set validation, substrate `4128e45d`).

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `../substrate/src/substrate/session/registry.py` — the `reasoning_effort` validation branch (set-membership, added sprint-09, ~line 834) and the `set_driver_params` docstring (~736). Replace the set check with the shape check.
- `../substrate/src/substrate/models/__init__.py` — `DriverParamKey.REASONING_EFFORT` (unchanged; already a str-typed key).
- `../substrate/tests/session/test_session_registry_consolidated_099.py` — the existing reasoning_effort test (sprint-09); update it: the six old tokens still pass, add `"max"` passing, and the shape rejections.

## signal contract

### Emits
- None. Manifest field; no tag.

### Consumes
- `../substrate/src/substrate/session/registry.py`.

### Invariants
- `reasoning_effort` accepted iff it is a string matching `^[a-z][a-z0-9-]{0,15}$`; else `ValueError` naming the key.
- No per-driver check in the kernel (the driver/model is the authority).
- `think` and every other key unchanged; `None` still clears.

## artifact contract

### Files modified
- `../substrate/src/substrate/session/registry.py` — the shape check (a compiled `re` or an inline match) replacing the set-membership; the docstring line.

### Files created
- Updated assertions in the existing consolidated test (or a sibling).

### Content assertions
- `"max"` and the six prior tokens are accepted; `""`, `123`, `"Max"`, `"a b"` raise `ValueError` naming `reasoning_effort`.
- No fixed level set remains in `registry.py` for `reasoning_effort`.

### Command exit codes (substrate single version, not the 3-version matrix)
- ruff check, ruff format --check, mypy, the registry pytest, lint-imports, conformance — each 0.

## observation contract
- The test drives `set_driver_params` with each value and asserts accept or the `ValueError`. No UI.

## done criteria
Kernel accepts any shape-valid reasoning token (including `max` and model-defined strings), rejects malformed ones, the fixed enum gone, the docstring updated, the substrate single-version gate clean.

## notes
- **Zero comments, zero new docstrings** beyond extending the existing `set_driver_params` docstring line. No inline `#`.
- Scope guard: the kernel shape check only. Do NOT touch responders, the resolver, server.py, or /think.
- Run the SINGLE-version gate (per-tool steps from scripts/ci_local.sh), not the version loop or Electron gates. Report each exit code.
- Use `re` for the shape (`re.fullmatch(r"[a-z][a-z0-9-]{0,15}", value)`); a bare `in`-set check is what this replaces.

## self-review checklist
- [ ] Scope: shape-only validation, fixed enum removed.
- [ ] Emits honest (none).
- [ ] Artifact gradable; accept/reject cases concrete (incl. `max`).
- [ ] Observation present (test drives validation).
- [ ] Scope held to the kernel.
