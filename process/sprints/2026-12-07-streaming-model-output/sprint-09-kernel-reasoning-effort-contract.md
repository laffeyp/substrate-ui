---
id: 09
status: pending
phase: 4
pass_kind: functional
repo: substrate
---

## scope

Teach the kernel's session contract one new knob: a reasoning level a session carries in `driver_params`, so a later sprint can hand it to each driver. Today `driver_params` validates `think` as a bool only (`registry.py:800`); a level like "high" is rejected. Add a `reasoning_effort` key:

- A string, one of `off`, `minimal`, `low`, `medium`, `high`, `xhigh`. Any other value, or a non-string, raises `ValueError` at set time (surfaced as 400 at the daemon boundary), the same shape the other keys use.
- The kernel validates the SHAPE only — that the value is one of the six. It does not check the value against the session's driver here; each provider is the authority on what its model accepts (Ollama's levels are model-defined via `/api/show`; the CLIs' values are version-bound), so an unsupported-but-well-formed value is the provider's to reject later, not the kernel's. This is recorded: BLACKBOARD 2026-12-08 agent-resolved, the R4 data model.
- `think` (bool) is unchanged and stays: it remains Ollama's separate-thinking on/off. `reasoning_effort` is the new, separate level knob.

No responder reads it yet — that is the next sprint (Ollama honours it; then the CLI flags; then `/think`). This sprint is the contract and its validation alone.

Done when: `set_driver_params` accepts `{"reasoning_effort": "high"}` and the five other valid levels, and raises `ValueError` for an unknown level (e.g. "turbo") and for a non-string; `think` and every existing key behave exactly as before; the manifest doc lists the new key; and the substrate single-version gate (ruff, format, mypy, the relevant pytest, lint-imports, conformance) is clean.

## prerequisites

- None in code. The data model is recorded (BLACKBOARD 2026-12-08 agent-resolved).

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` (substrate-ui, this subproject's home) — the kit pointers; this card's code lives in the `substrate` repo at `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/substrate/`.
- `../substrate/src/substrate/models/__init__.py` — `DriverParamKey(StrEnum)` at line 53 (`THINK`, `MAX_TOKENS`, `NUM_CTX`, `CACHE_LAYOUT`, `SCRIPT`, …). The new enum member goes here.
- `../substrate/src/substrate/session/registry.py` — `set_driver_params` (line ~735): the manifest doc (~736–760) listing the recognized keys, the `allowed` type map (~774), and the per-key validation loop (~790–843) with the `THINK`-must-be-bool guard at ~800 as the pattern. The new key joins the map, the doc, and the loop.
- `../substrate/process/signals/session-vocabulary.md` — read to confirm `driver_params` carries no vocabulary tag (it is a manifest field, set via PATCH, not a recorded event); this sprint adds no tag. If the vocabulary documents `driver_params` keys, add `reasoning_effort` there in the same shape.
- `../substrate/tests/` — find the existing `set_driver_params` test (grep `set_driver_params` under `tests/`); extend it or add a sibling in the same style.

## signal contract

### Emits

- None. `driver_params` is a manifest field set through PATCH, not a recorded signal; no tag fires and none is added.

### Consumes

- `../substrate/src/substrate/session/registry.py`, `../substrate/src/substrate/models/__init__.py`.

### Invariants

- `reasoning_effort` is accepted only as a string in `{off, minimal, low, medium, high, xhigh}`; anything else raises `ValueError` at set time.
- The kernel does not reject a well-formed level for being unsupported by the session's driver; shape only.
- `think` stays a bool knob with its current meaning; no existing key's validation changes.
- Setting `driver_params` to `None` still clears every override, including the new one.
- No new vocabulary tag, no record change, no responder behaviour change (no responder reads the key yet).

## artifact contract

### Files modified

- `../substrate/src/substrate/models/__init__.py` — a `REASONING_EFFORT = "reasoning_effort"` member on `DriverParamKey`.
- `../substrate/src/substrate/session/registry.py` — add `DriverParamKey.REASONING_EFFORT: str` to `allowed`; a validation branch rejecting a string outside the six levels; the new key in the `set_driver_params` doc comment (with its allowed values).

### Files created

- A test (new file under `../substrate/tests/`, or added to the existing `set_driver_params` test) asserting the accept/reject behaviour.

### Content assertions

- `models/__init__.py` has `DriverParamKey.REASONING_EFFORT` with value `"reasoning_effort"`.
- `registry.py`'s `allowed` map includes the new key as `str`; a value outside the six levels raises `ValueError` naming the key; a non-string raises `ValueError`.
- The `set_driver_params` doc comment lists `reasoning_effort` and its six values.
- The test asserts: each of the six levels is accepted; `"turbo"` raises `ValueError`; `123` (non-string) raises `ValueError`; `think` as a bool still works; `reasoning_effort` and `think` set together both persist.

### Command exit codes (substrate repo, single version — not the 3-version matrix)

- `ruff check` on the changed files returns 0
- `ruff format --check` on the changed files returns 0
- `mypy` (the project's configured strict run) returns 0
- the relevant `pytest` (the registry / driver_params tests) returns 0
- `lint-imports` returns 0
- the conformance check returns 0

## observation contract

### Driving steps

- The validation is driven directly by the test (call `set_driver_params` with each value, assert the manifest or the `ValueError`). No UI. The daemon's 400 path is the existing boundary behaviour for a `ValueError`; it needs no new test here.

### Expected state

- A session's manifest carries `driver_params["reasoning_effort"]` after a valid set; an invalid set leaves the manifest unchanged and raises.

## done criteria

The kernel accepts `reasoning_effort` as one of six level strings and rejects anything else, `think` and the other keys unchanged, the doc updated, a test proving accept and reject, the substrate single-version gate clean.

## notes

- **Zero comments, zero new docstrings.** No new `#` comment lines or doc blocks in the code you add, beyond what the file already carries. The `set_driver_params` method docstring already exists and lists the keys — extend that existing docstring with the new key (it is the method's own doc, not a new narration block); do not add inline `#` comments. Leave every existing comment unchanged.
- Scope guard: the contract only. Do NOT make any responder read `reasoning_effort` (Ollama is the next sprint), do NOT touch the CLI argv or `server.py`, do NOT add a slash command, do NOT change `think`'s meaning.
- Run the SINGLE-version gate, not the three-Python matrix and not the full Electron gate set (Architect's standing instruction: one version will do). Run only the checks that touch the changed Python: ruff, format, mypy, the registry/driver_params pytest, lint-imports, conformance. Report each exit code.
- `DriverParamKey` is a `StrEnum`; members compare `==` with their string value, so the wire-shape passthrough is unchanged by adding one.
- Validate the level against a set literal (e.g. `value not in {"off","minimal","low","medium","high","xhigh"}`), not a chain of `==`; this reads clearly and avoids a long branch.

## self-review checklist

- [ ] Scope names one verifiable property: `reasoning_effort` accepted as one of six levels, else `ValueError`.
- [ ] `context_files` names the enum, the validation block, the doc, and the test location.
- [ ] Emits honest (none; manifest field, no tag).
- [ ] Artifact contract gradable; the accept/reject test is concrete.
- [ ] Observation contract present (the test drives validation; the 400 boundary is existing).
- [ ] Scope held to the contract; the responders, the CLI flags, and `/think` are later sprints.
