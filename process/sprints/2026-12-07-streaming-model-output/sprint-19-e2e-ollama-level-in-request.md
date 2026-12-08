---
id: 19
status: pending
phase: 5
pass_kind: functional
repo: substrate-ui
---

## scope

Observe the reasoning level actually leaving for Ollama: set it through the resolver, make the responder perform its real HTTP call, and read the level out of the captured `/api/chat` request body. Providers do not expose a read-back of a set level (verified 2026-12-08: Ollama `think` is per-request, `/api/show` shows only supported levels and default); the honest observation is the outbound call itself.

The test stands up a tiny local HTTP server that answers Ollama's two endpoints — `/api/show` (returns a `thinking` block so the resolver's probe sees a thinking model and its levels) and `/api/chat` (records the request body, returns a minimal valid chat response so `respond` completes) — points `OLLAMA_BASE_URL` at it, resolves an Ollama driver with `driver_params = {"reasoning_effort": "high"}` through `server._daemon_driver_resolver`, and calls the built responder's `respond`. It then asserts the captured `/api/chat` body's `think` field equals `"high"`. A second case sets `"off"` and asserts `think` is `False`; a third sets nothing and asserts `think` is the plain bool. This exercises the whole chain — driver_params → resolver → `OllamaResponder` → the real POST — and reads the level from the wire, not from our own dict.

Done when: a test sends a real Ollama `/api/chat` request, through the resolver built from `driver_params.reasoning_effort`, and asserts the captured request body carries the level (`"high"` → `think:"high"`; `"off"` → `think:false`; unset → the bool); it runs without a live Ollama (the capture server stands in); and the substrate-ui `test:py` for it plus `npm run typecheck` are clean.

## prerequisites

- sprint-10 (OllamaResponder sends reasoning_effort), sprint-13 (resolver passes it), committed.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — `test:py` runs `pytest tests/` under the substrate env.
- `server.py` — `_daemon_driver_resolver` (builds the `OllamaResponder` from `driver_params`; it probes `/api/show` at construction via `context_tokens`/`_model_supports_thinking`, so the capture server must answer `/api/show`); `ollama_base_url()` reads `OLLAMA_BASE_URL`.
- `../substrate/src/substrate/models/models.py` — `OllamaResponder.respond` (~225) and `_achat`/`_request` (the real httpx POST to `{base}/api/chat`, ~480–528); the payload shape (`think`, `messages`, `options`). Read to craft a minimal valid `/api/chat` response (a `message` with `content` and `done: true`) the responder accepts.
- `tests/test_cli_adapter_discovery_133.py` — the env-setting test pattern (`OLLAMA_BASE_URL`, monkeypatch); mirror it, but here the base points at the capture server rather than a dead port.
- `../substrate/tests/conftest.py` — fixtures; check for an existing local-HTTP-server or fake-Ollama helper to reuse before writing one.

## signal contract

### Emits
- None. The test observes a request; no tag.

### Consumes
- `server._daemon_driver_resolver`, `OllamaResponder`, a local capture HTTP server.

### Invariants
- The level reaches Ollama in the real `/api/chat` request body `think` field: `"high"` → `"high"`; `"off"` → `False`; unset → the responder's bool.
- The level is set through `driver_params` and the resolver, not by hand-constructing the responder with it (the chain is what is under test).
- The assertion reads the captured wire body, not the responder's internal `_request` return.
- No live Ollama; the capture server answers `/api/show` and `/api/chat`. No kernel/responder/resolver change (all committed).

## artifact contract

### Files created
- `tests/test_e2e_ollama_reasoning_in_request.py` (substrate-ui `tests/`) — the capture server + the three cases.

### Content assertions
- With `driver_params={"reasoning_effort":"high"}`, the captured `/api/chat` body has `think == "high"`.
- With `"off"`, `think is False`.
- With no `reasoning_effort`, `think` equals the bool the responder would send (its default/probe result) — the level does not leak in.
- The request actually reached the capture server (the handler recorded exactly one `/api/chat` POST).

### Command exit codes
- `uv run --project ../substrate python -m pytest tests/test_e2e_ollama_reasoning_in_request.py -q` returns 0.
- `npm run typecheck` returns 0.
- `uv run --project ../substrate --extra dev ruff check tests/test_e2e_ollama_reasoning_in_request.py` returns 0.

## observation contract

### Driving steps
- Start the capture HTTP server on a loopback port; set `OLLAMA_BASE_URL` to it; resolve the Ollama driver with the driver_params; await `respond(ModelRequest(...))`; read the recorded `/api/chat` body. Tear the server down in a finally.

### Expected state
- Exactly one `/api/chat` POST recorded, its `think` field the level / False / bool per case.

## done criteria
A test drives driver_params.reasoning_effort through the resolver into a real Ollama `/api/chat` request and asserts the captured body's `think` carries the level, no live Ollama needed, the roster/test and typecheck clean.

## notes
- **Zero comments, zero new docstrings** beyond a one-line module docstring if the repo's test files carry one (match the siblings; several omit it — prefer none). No inline narration. `# noqa` only if a lint rule strictly requires it (e.g. S310/BLE001 like the sibling probes).
- Scope guard: the Ollama outbound-call observation only. Do NOT build the CLI argv capture (next sprint). Do NOT change product code.
- The capture server must answer `/api/show` with a body whose `capabilities` includes `"thinking"` and a `thinking` object with `values`, so the resolver's probe treats the model as thinking (else it may force think off). Keep the `/api/chat` response minimal but valid for `respond` to parse (a `message.content` string and `done: true`; add `prompt_eval_count`/`eval_count` if `respond` reads them — check `_content`).
- Build the responder through `server._daemon_driver_resolver(app, "<model>", {"reasoning_effort": "high"}, ...)`, not by constructing `OllamaResponder` directly — the resolver is the chain under test.
- Run the targeted pytest and typecheck and ruff; not the full suite, not the Electron gates.

## self-review checklist
- [ ] Scope: the real `/api/chat` request carries the level, driven from driver_params through the resolver.
- [ ] `context_files` names the resolver, the responder's POST, and the env/test pattern.
- [ ] Emits honest (none).
- [ ] Artifact gradable; the three think-field cases and the one-POST assertion are concrete.
- [ ] Observation present (capture server; no live Ollama).
- [ ] Scope held to Ollama; the CLI leg is next.
