---
id: 17
status: pending
phase: 4
pass_kind: functional
repo: substrate-ui
---

## scope

Make the daemon advertise each driver/model's reasoning levels, so the picker can offer only what the model honours (BLACKBOARD 2026-12-08 user). Today `/api/models` carries model names and CLI version catalogs but no reasoning capability; `/think` offers a fixed eight. Add a per-driver/model reasoning-level lookup and put it in the `/api/models` payload.

The levels come from each driver's own advertisement (live `/api/show` data, 2026-12-08):

- **Ollama** (a model is its own driver name): probe `/api/show` and read the `thinking` object's `values`. The live shapes vary per model: `[false,"low","high","max"]`, `[false,"low","medium","xhigh"]`, `["low","high","max"]` (no disable), `[false,true]` (boolean only), `[false]` (no thinking), or the `thinking` key absent (no thinking). Map: a level string stays; `true`→`"on"`; `false` means "can disable" and is NOT itself a level (its presence means `off` is allowed). So the offered levels for a model are the string values; whether `off` is offered follows `false in values` (or the model can't be disabled); `[false]` or absent → no levels at all. Also read `thinking.default`. Reuse the existing `/api/show` probe (`_model_supports_thinking` already fetches it); extend it or add a sibling that returns `{levels: [...], default: ..., can_disable: bool}`.
- **claude**: `low, medium, high, xhigh, max` (verified `claude --effort <level>` help, 2026-12-08).
- **codex**: `minimal, low, medium, high, xhigh`.
- **cursor-agent**: `low, medium, high` (the model-bracket `effort=`; verify against `cursor-agent --help`/docs, record what you find).
- **deterministic**: none.

Done when: `/api/models` carries, for each model/driver, its reasoning levels (and default and can-disable where known); the Ollama levels come from a live `/api/show` `thinking.values` read, not a constant; the CLI levels are the per-driver sets above; a non-thinking model (`[false]`, absent, or deterministic) reports no levels; and the substrate-ui `test:py` for the roster plus `npm run typecheck` are clean. The UI consuming these is the next sprint.

## prerequisites

- sprint-16 (kernel accepts model tokens) in flight/landed; this sprint does not depend on it to build, but the two together make the end-to-end path correct.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands; `test:py` runs `pytest tests/` under the substrate env.
- `server.py` — the `/api/models` handler (grep `/api/models` and the roster builder; read the whole handler and how CLI entries and Ollama models are assembled); `_model_supports_thinking` (the `/api/show` probe to reuse/extend — it reads `info.get("capabilities")`; the levels are in `info.get("thinking")`, an object with `values` and `default`, per the live data; a model with no `thinking` key or `capabilities` lacking "thinking" has none); `KNOWN_CLI_ADAPTERS` (where the CLI level sets belong, beside each adapter's `command`/`versions`).
- `web/vm/session_controller.ts` — the `ModelsRoster` interface (~161) the UI reads from `/api/models`; the new field must fit it (the UI change is sprint-18, but shape the payload so that interface can carry `reasoning_levels`).
- `tests/test_cli_adapter_discovery_133.py` — the roster/probe-mock test pattern (monkeypatch `shutil.which`, stub `_probe_cli_versions`, `OLLAMA_BASE_URL` at a dead port). For the Ollama levels test, monkeypatch the `/api/show` fetch to return a crafted `thinking` object and assert the mapping.
- `../substrate/src/substrate/models/models.py` — `OllamaResponder`'s `/api/show` use, for reference only; do not change it.

## signal contract

### Emits
- None new. `/api/models` is a read projection; no tag.

### Consumes
- `server.py` (`/api/models` handler, the `/api/show` probe, `KNOWN_CLI_ADAPTERS`).

### Invariants
- The Ollama levels for a model are derived from a live `/api/show` `thinking.values` read, mapped: string values are levels, `true`→`"on"`, `false`→`off` is allowed (not a level), `[false]`/absent → no levels. The result also carries the model's `default` when present.
- The CLI levels are the per-driver sets (claude/codex/cursor); deterministic has none.
- A model with no thinking capability reports an empty level list — never the fixed eight.
- The lookup is cached like the existing thinking probe (per model, process lifetime); a failed probe degrades to no levels for that model, not a crash.
- No kernel, responder, record, or vocabulary change; no UI change (that is sprint-18).

## artifact contract

### Files modified
- `server.py` — a `reasoning_levels(app, driver, model)`-style function (Ollama via the extended `/api/show` probe; CLI via per-driver constants held with `KNOWN_CLI_ADAPTERS`); the `/api/models` payload carries it per model/driver (a `reasoning_levels` list, and `reasoning_default`/`reasoning_can_disable` where known).

### Files created
- A test (in `tests/`, sibling to `test_cli_adapter_discovery_133.py` or the roster test) asserting the mapping.

### Content assertions
- For a crafted `/api/show` returning `thinking: {values: [false, "low", "high", "max"], default: "high"}`, the lookup yields levels `["low","high","max"]`, default `"high"`, can-disable true.
- `thinking: {values: [false, true], default: true}` → levels `["on"]` (or empty with can-disable; state which), default on.
- `thinking: {values: [false]}` and no `thinking` key → no levels.
- claude → `["low","medium","high","xhigh","max"]`; codex → `["minimal","low","medium","high","xhigh"]`; deterministic → `[]`.
- `/api/models` includes the levels per entry; a non-thinking model's entry has an empty list.

### Command exit codes
- `uv run --project ../substrate python -m pytest tests/<the roster/levels test> -q` returns 0 (name the file you add/extend).
- `npm run typecheck` returns 0.
- `uv run --project ../substrate --extra dev ruff check server.py` returns 0.

## observation contract

### Driving steps
- The mapping is driven by the test with crafted `/api/show` bodies (monkeypatched fetch) and the CLI constants. The `/api/models` payload is asserted with the probe-mock environment. No live model required for the test; the live probe path is exercised against the running Ollama by the supervisor.

### Expected state
- `/api/models` carries real per-model/driver levels; non-thinking models carry none.

## done criteria
`/api/models` advertises each driver/model's reasoning levels from the driver's own capability (Ollama `/api/show` `thinking.values`, the CLI sets), non-thinking models empty, the mapping unit-tested, the roster test and typecheck clean.

## notes
- **Zero comments, zero new docstrings** beyond what server.py carries; a self-evident function name over narration. No inline `#`. Grep your diff.
- Scope guard: the server lookup and the `/api/models` payload only. Do NOT change `/think` or the UI (sprint-18), the kernel, or the responders.
- Reuse the `/api/show` probe; do not open a second HTTP path. Cache per model as `_model_supports_thinking` does. A failed/absent probe → no levels, not a crash.
- Decide and record how a boolean-only model (`[false,true]`) is offered: `["on"]` as a single level, or no levels with can-disable — pick the one the UI can render simplest and state it in the report.
- The status-literal gate bans `==`/`===` against the status words in quotes; `"off"`/`"on"` and the level tokens are not banned.
- Run the targeted roster pytest and typecheck and ruff on server.py; not the full suite, not the Electron gates.

## self-review checklist
- [ ] Scope: `/api/models` carries per-model/driver levels from each driver's capability.
- [ ] `context_files` names the handler, the `/api/show` probe, the adapters, and the roster interface.
- [ ] Emits honest (none).
- [ ] Artifact gradable; the `/api/show` mapping cases and CLI sets are concrete.
- [ ] Observation present (crafted `/api/show` bodies; live path is the supervisor's).
- [ ] Scope held to the server; the UI is sprint-18.
