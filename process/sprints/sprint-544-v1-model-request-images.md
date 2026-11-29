# Sprint 544 — V1: ModelRequest takes images

```yaml
---
id: 544
status: closed
status_note: 2026-11-29. ModelRequest gained images: tuple[str, ...] = () (types.py); OllamaResponder._request attaches images to the user message, _chat/_achat/respond pass it through; VisionCapable Protocol added beside ModelIntrospection with vision_capable() probing /api/show capabilities. Graded by supervisor re-run: golden master 19 passed, mypy --strict clean, ruff check + format clean. DeterministicResponder untouched.
phase: vision-tools
pass_kind: functional
depends_on: []
plan: process/planning/2026-11-28-vision-tools/PLAN-2026-11-29-vision-tools-r2.md
---
```

## scope

Add an `images` field to `ModelRequest` in `../substrate/src/substrate/types.py`, so a model call can carry base64 image payloads. `images: tuple[str, ...] = ()`, default empty. Wire `OllamaResponder._request` in `../substrate/src/substrate/adapters/models.py` to put the tuple on the user message's `images` array when non-empty. Add a `VisionCapable` `@runtime_checkable` Protocol beside `ModelIntrospection` in `models.py`, probed from `/api/show`'s `capabilities` list. `DeterministicResponder` ignores the field. One verifiable property: `ModelRequest(prompt="x", images=("aGk=",))` builds, and the Ollama `/api/chat` payload for a request with images carries them on the user message.

## scope — exact changes

1. `../substrate/src/substrate/types.py`, class `ModelRequest` (line 146): add field `images: tuple[str, ...] = ()` after `system`. Keep the docstring's substance; add one sentence naming the field.
2. `../substrate/src/substrate/adapters/models.py`:
   - `_request` (line 338) gains a `images: tuple[str, ...] = ()` parameter; after `messages.append({"role": "user", "content": prompt})`, if `images` is non-empty set the user message to `{"role": "user", "content": prompt, "images": list(images)}`.
   - `_chat` (line 418) and `_achat` (line 454) pass `request.images` through to `_request`.
   - Add `class VisionCapable(Protocol)` beside `ModelIntrospection` (line 156): a `@runtime_checkable` Protocol with one method `def vision_capable(self) -> bool: ...`. On `OllamaResponder`, implement `vision_capable()` returning True when the `/api/show` capabilities list contains `"vision"`, False when it does not, and raising `ContextTokensUnknown` when there is no capabilities field (same posture as `context_tokens`, line 514). Cache nothing; probe each call like `context_tokens` does.
3. `DeterministicResponder.respond` (line 208): no change needed — it reads only `prompt` and `system`. Confirm by running the golden-master test.

## prerequisites

none

## context_files

Read each before editing:
- `../substrate/src/substrate/types.py` (lines 146–156)
- `../substrate/src/substrate/adapters/models.py` (lines 89–180 for the Protocols, 330–365 for `_request`, 405–490 for `_chat`/`_achat`/`respond`, 514–556 for `context_tokens` as the `/api/show` pattern)
- `../substrate/tests/test_golden_master_18_360.py`

## signal contract

### Emits
No new tags. No record change. `ModelRequest` is build-time only; it never lands on the record.

### Invariants
- `ModelRequest.images` defaults to `()`, so every existing caller builds unchanged.
- The Ollama payload carries `images` only when non-empty.
- The golden master stays byte-identical.

## artifact contract

### Files modified
- `../substrate/src/substrate/types.py`
- `../substrate/src/substrate/adapters/models.py`

### Content assertions
- `types.py` line ~154 reads `images: tuple[str, ...] = ()`.
- `models.py` defines `class VisionCapable(Protocol)` with `vision_capable`.
- `OllamaResponder.vision_capable()` exists; `_request` accepts `images` and attaches them.

### Command exit codes
- `cd ../substrate && .venv/bin/python -m pytest tests/test_golden_master_18_360.py -q` returns 0.
- `cd ../substrate && .venv/bin/python -m mypy --strict src/substrate/types.py src/substrate/adapters/models.py` returns 0.
- `cd ../substrate && .venv/bin/python -m ruff check src/substrate/types.py src/substrate/adapters/models.py` returns 0.

## observation contract

- `ModelRequest(prompt="x", images=("aGk=",))` constructs without error.
- A `_request` call with `images=("aGk=",)` produces a user message dict whose `images` list equals `["aGk="]`.

## done criteria

`ModelRequest` carries `images`; `OllamaResponder` forwards them to the `/api/chat` user message; `VisionCapable` probes the driver; the golden master is byte-identical.

## notes

`VisionCapable` is a Protocol on `models.py` beside `ModelIntrospection`, not in `protocols.py` (import layering, same as `ModelIntrospection`). Do not add it to any exported `__all__` unless `ModelIntrospection` is listed there too. The field is off-wire: `ModelRequest` is handed to `driver.respond(...)`, never emitted or recorded.

## self-review checklist

- [ ] `images` defaults empty; no caller changed.
- [ ] Ollama attaches `images` only when non-empty.
- [ ] `VisionCapable` probes `/api/show` with the unknown-on-missing posture.
- [ ] Golden master byte-identical; mypy and ruff clean.
