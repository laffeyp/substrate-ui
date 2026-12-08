---
id: 10
status: pending
phase: 4
pass_kind: functional
repo: substrate
---

## scope

Make the Ollama responder honour the reasoning level the kernel now carries (sprint-09). Today `OllamaResponder` sends `"think": self._think` (a bool) in its `/api/chat` request (`models.py:395`). The Ollama API also accepts a string level in that field, chosen from the model's own `thinking.values` (docs.ollama.com/capabilities/thinking, read 2026-12-08; BLACKBOARD 2026-12-08 agent-resolved). Add a `reasoning_effort` knob to the responder and send it as the `think` field:

- `reasoning_effort=None` (default): behave exactly as today — the `think` field is the bool `self._think`.
- `reasoning_effort="off"`: the `think` field is `False`.
- `reasoning_effort` a level (`minimal`/`low`/`medium`/`high`/`xhigh`): the `think` field is that string. Ollama is the authority on whether the model accepts the level; an unsupported one is Ollama's error to raise, not this code's to pre-judge.

The `thinking` property (whether the responder asks for separate reasoning) reads `True` when a non-`off` level is set, else `self._think`. No change to `think`'s own meaning, to the kernel contract, to the resolver that constructs the responder (that is the next sprint), or to the CLI responders.

Done when: an `OllamaResponder` built with `reasoning_effort="high"` puts `"think": "high"` in its request payload; with `"off"` puts `"think": False`; with `None` puts the bool it has today; the `thinking` property reflects the effective state; the mapping is a pure, unit-tested helper; and the substrate single-version gate (ruff, format, mypy, the Ollama/models pytest, lint-imports, conformance) is clean.

## prerequisites

- sprint-09 (committed, substrate `4128e45d`): the kernel accepts `reasoning_effort`.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` (substrate-ui) — kit pointers; this card's code is in the `substrate` repo at `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/substrate/`.
- `../substrate/src/substrate/models/models.py` — `OllamaResponder.__init__` (the knobs: `think`, `max_tokens`, `num_ctx`, `timeout`, …, ~line 310), the `thinking` property (~366), and `_request` building the payload with `"think": self._think` (~391–403). The new knob and the think-field mapping go here.
- `../substrate/tests/` — find the Ollama/responder payload test (grep `OllamaResponder` and `_request`/`"think"` under `tests/`); extend it or add a sibling in the same style. A test that builds an `OllamaResponder` and inspects `_request(...)`'s payload is the pattern.
- `../substrate/process/signals/session-vocabulary.md` — confirm no vocabulary tag covers the request payload shape; this sprint adds none.

## signal contract

### Emits

- None. The request payload is not a recorded signal; no tag fires or is added.

### Consumes

- `../substrate/src/substrate/models/models.py`.

### Invariants

- The `think` field of the `/api/chat` payload is: `False` when `reasoning_effort == "off"`; the level string when `reasoning_effort` is a level; `self._think` (the bool) when `reasoning_effort is None`.
- The mapping from (`reasoning_effort`, `self._think`) to the think-field value is a pure function, DOM-free and import-free, unit-testable without a live Ollama.
- `reasoning_effort=None` reproduces today's payload byte-for-byte (default back-compat).
- The responder does not validate the level against the model; it forwards the string (Ollama is the authority).
- No change to the kernel contract, the resolver, the CLI responders, or any other payload field.

## artifact contract

### Files modified

- `../substrate/src/substrate/models/models.py` — `OllamaResponder.__init__` gains `reasoning_effort: str | None = None`, stored on `self`; a pure helper mapping it (with `self._think`) to the think-field value; `_request` sends that value in place of the bare `self._think`; the `thinking` property returns `True` for a non-`off` level, else `self._think`.

### Files created

- A test under `../substrate/tests/` asserting the three payload cases and the property.

### Content assertions

- `OllamaResponder(..., reasoning_effort="high")._request("hi")` returns a payload whose `think` is the string `"high"`.
- `reasoning_effort="off"` yields `think` `False`; `reasoning_effort=None` yields `think` equal to the `think` bool passed at construction.
- The `thinking` property is `True` for `reasoning_effort="low"`, `False` for `"off"`, and equal to the `think` bool for `None`.
- The think-field mapping exists as a named pure function (module-level or static), tested directly for all cases.

### Command exit codes (substrate repo, single version — not the 3-version matrix)

- `ruff check` on the changed file returns 0
- `ruff format --check` on the changed file returns 0
- `mypy` (the project's strict run) returns 0
- the relevant `pytest` (the Ollama/models tests) returns 0
- `lint-imports` returns 0
- the conformance check returns 0

## observation contract

### Driving steps

- The test builds an `OllamaResponder` with each `reasoning_effort` value and inspects `_request(...)`'s payload and the `thinking` property. No live Ollama, no network. The real end-to-end call is reached once the resolver passes the knob (next sprint).

### Expected state

- The payload's `think` field is the level string, `False`, or the bool, per the three cases; `thinking` reflects the effective state.

## done criteria

`OllamaResponder` sends `reasoning_effort` as the `think` field (level string, `False` for off, or the bool when unset), the `thinking` property reflects it, the mapping is a unit-tested pure function, today's default payload is unchanged, the substrate single-version gate clean.

## notes

- **Zero comments, zero new docstrings.** No new `#` comment lines or doc blocks beyond what the file carries. The existing `thinking` property docstring may be extended by one clause if the property's meaning genuinely needs it; prefer not to. Leave existing comments unchanged (the `"think": self._think  # ...` inline comment stays — update the value it sends, keep or lightly keep its comment accurate without narrating). Grep your additions for `#` and delete any you added.
- Scope guard: the Ollama responder only. Do NOT touch the resolver (`server.py`, substrate-ui), the CLI responders, the kernel contract, or `/think`. Do NOT validate the level against the model.
- Run the SINGLE-version gate, the per-tool steps from `scripts/ci_local.sh`, not the three-version loop and not the Electron gates. Report each exit code.
- Keep the think-field mapping a pure function so the test drives it without constructing the whole responder if cleaner; also assert it through `_request` for the integration shape.
- The status-literal gate bans `==`/`===` against ended/parked/interrupted/running/exited/stopped/incomplete/paused/finalised/failed/live in quotes. Your tokens are off/minimal/low/medium/high/xhigh — none is banned — but compare the level with a set or direct `==` to `"off"` freely (none of those words is in the banned list).

## self-review checklist

- [ ] Scope names one verifiable property: the think field is level / False / bool per the three cases.
- [ ] `context_files` names the responder, the payload line, and the test location.
- [ ] Emits honest (none).
- [ ] Artifact contract gradable; the three payload cases and the property are concrete.
- [ ] Observation contract present (the test inspects the payload; live call deferred to the resolver sprint).
- [ ] Scope held to the Ollama responder; the resolver, CLI flags, and `/think` are later.
