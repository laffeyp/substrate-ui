# Sprint 554 — the model's thinking on the record

```yaml
---
id: 554
status: active
phase: thinking-output
pass_kind: functional
depends_on: [553]
plan: process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md
---
```

## scope

In the kernel (`../substrate`), one new envelope kind `ModelThinking`, emitted by the model producer as coalesced chunks while an Ollama call streams. Three pieces: `OllamaResponder` gains a streaming path that reads `/api/chat` with `stream: true` and yields thinking deltas, content deltas and a final usage line; the model step, when the driver is an `OllamaResponder` that will think, consumes that path and yields `ModelThinking` frames at a ~250 ms cadence before the step's `ModelReply`; and the kind enters the session vocabulary as v0.24 § AI, registering on the model producer's schema list so `scripts/gen_kinds.py` carries it to the window. The prompt must stay clean by construction: `TURN_EVENT_KINDS` does not gain the kind, and a test pins that a record full of thinking produces a prompt with none of it. Everything outside this path is byte-identical, including the deterministic driver's golden master.

## prerequisites

- 553 (`/think` writes `driver_params.think`; the switch that turns this on and off).

## context_files

- `process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md` (§2.2 the `ToolProgress` correction, §2.3 the streaming shape, §4 the deferred record question, §5 the build order)
- `../substrate/src/substrate/adapters/models.py` (`OllamaResponder._request`, `_content`, `_usage`, `_chat`/`_achat`/`respond`, the `StreamingResponder` protocol at ~110, the stale comment beside `"think": self._think`)
- `../substrate/src/substrate/topologies/session/__init__.py` (`_model_factory`, the `_model` async generator, the single-shot `driver.respond` branch at ~815, `_streams` at ~868, the model producer's `schemas=` registration, the module `__all__` near the end)
- `../substrate/src/substrate/topologies/session/transcript.py` (`TURN_EVENT_KINDS` at 82, `compose_model_prompt`)
- `../substrate/src/substrate/topologies/tool_loop/__init__.py` (`ToolProgress` at 110 and `INJECTED_EVENT_KINDS` at 137 — read for the chunk contract and for what NOT to copy: inject_event, a worker thread, a client side-channel)
- `../substrate/process/signals/session-vocabulary.md` (the status block at the top; § AH is the last section, v0.23)
- `../substrate/src/substrate/constants.py` (`BLOB_THRESHOLD_BYTES`)
- `../substrate/tests/` — the golden-master test and any session-model test, for the shape a kernel test takes
- `../substrate-ui/scripts/gen_kinds.py` (reads `reg.producer_kinds.values()[...].schemas.keys()`)
- `BLACKBOARD.md` (2026-11-29 `user` persist-all and cadence; 2026-11-30 `surfaced` correction)

## signal contract

### Emits

- `ModelThinking` (`turn_index`, `step`, `chunk`, `offset`, `eof`)

### Consumes

- Ollama's `/api/chat` NDJSON under `stream: true` (`message.thinking`, `message.content`, the final line's `eval_count`, `prompt_eval_count`, `done_reason`, the duration fields)

### Invariants

- For one `(turn_index, step)` that produced thinking: at least one `ModelThinking`; `offset` starts at 0 and is the running sum of prior `chunk` lengths; exactly one frame has `eof: true`, and it is last. The concatenation of `chunk` equals the thinking the provider streamed, in order.
- No `ModelThinking` when: the driver is not an `OllamaResponder`; the driver will not think (`think` off, or the model advertises none); or the call produced no thinking text.
- `ModelThinking` never enters the model's prompt: `TURN_EVENT_KINDS` is unchanged, and a test proves a record holding thinking yields a prompt without it.
- The deterministic driver's record is unchanged; the golden master stays byte-identical.
- The kind registers on the model producer's schema list (not `INJECTED_EVENT_KINDS`), so `gen_kinds` carries it. Its envelope carries the model producer, unlike `ToolProgress`.
- Each coalesced chunk is far under 64 KiB, so no blob offload and no redemption cost.
- No change to substrate-ui's own vocabulary (`web/vm/signals/versions/current.json`).

## artifact contract

### Files created

- `../substrate/tests/test_model_thinking.py`

### Files modified

- `../substrate/src/substrate/adapters/models.py`
- `../substrate/src/substrate/topologies/session/__init__.py`
- `../substrate/process/signals/session-vocabulary.md`
- `../substrate-ui/web/vm/envelope_kinds.gen.ts` (generated, never hand-edited)

### Content assertions

- `session/__init__.py` contains `class ModelThinking(Struct, frozen=True)` with exactly the five fields named above.
- The model producer's schema registration names `ModelThinking`.
- `TURN_EVENT_KINDS` in `transcript.py` does not name `ModelThinking`.
- `session-vocabulary.md` contains a `## AI. v0.24` section naming the kind, its stratum (event, per occurrence), its fields and the invariants above, and a matching status line at the top.
- `envelope_kinds.gen.ts` contains `ModelThinking: "ModelThinking",`.
- `models.py` carries a streaming path used by the model step, and the comment beside `"think": self._think` no longer claims the parameter hides output.
- `test_model_thinking.py` contains a test that drives a fake stream through a session and asserts the emitted frames (offsets, one eof, text), and a test that the thinking text is absent from the next prompt.

### Command exit codes

- `uv run ruff check .` returns 0 (in `../substrate`)
- `uv run ruff format --check .` returns 0
- `uv run mypy --strict src/substrate` returns 0
- `uv run pytest tests/test_model_thinking.py -q` returns 0
- `uv run pytest tests/ -q` returns 0 (full kernel suite; report the counts)
- from `substrate-ui/`: `uv run --project ../substrate python scripts/gen_kinds.py --check` returns 0
- from `substrate-ui/`: `npm run build` returns 0

## observation contract

- Live, on an Ollama model that advertises `thinking` (`glm-5.3:cloud`, `deepseek-v4-pro:cloud`, `kimi-k2.7-code:cloud` or `kimi-k3:cloud`): one turn with `think` on writes `ModelThinking` frames between `PromptComposed` and `ModelReply`; offsets are monotonic from 0; one `eof`; the frames' text is non-empty. Read the record with `uv run --project ../substrate python scripts/read_trace.py --session <id>` or by inspecting `events-*.jsonl`.
- The next step's `PromptComposed.text` does not contain the prior step's thinking text.
- One turn with `driver_params.think = false` writes no `ModelThinking` frames and completes in one round trip.
- The deterministic driver's record is unchanged from before the sprint (golden master test).

If no live model is reachable, report that plainly and say which checks the unit tests carry instead. Do not claim the live observation ran if it did not.

## done criteria

A thinking model's thinking lands on the record, in full, as coalesced `ModelThinking` frames inside the model step, before its `ModelReply`; the prompt is provably free of it; the vocabulary carries it at v0.24 § AI; `gen_kinds` regenerates the window's names; and the kernel suite plus the golden master are green.

## notes

- **The streaming seam is a branch, not the protocol.** Do not make `OllamaResponder` satisfy `StreamingResponder`: `_streams` at ~868 narrows on it and `parser_for` keys on `stream_format`, and the harness parsers would then be in the path. Branch in the model step on `isinstance(driver, OllamaResponder)` plus a public readiness probe (add a read-only `thinking` property returning `self._think`).
- **Mirror the non-streaming parse exactly.** The final streamed line carries `done_reason`, `eval_count`, `prompt_eval_count` and the duration fields; reuse `_content`'s `done_reason == "length"` refusal and `_usage`. A stream that ends without a done line is an error, not an empty reply.
- **Images still work.** `ModelRequest.images` reaches Ollama as the user message's `images` array; the streaming path must accept and forward it when the driver is `VisionCapable`.
- **Coalescing is a cadence, not a filter.** Buffer the thinking deltas and flush on a ~250 ms boundary (monotonic clock) and once more at the end. Nothing is dropped; every byte lands. A step with no thinking yields no frames.
- **The `ToolProgress` shape transfers only its chunk contract.** Not `inject_event`, not `INJECTED_EVENT_KINDS`, not a client side-channel keyed by call id. The model producer yields these directly from its async generator, as the harness path already yields `HarnessToolCall` mid-call.
- **Vocabulary version.** v0.23 § AH is the last ratified section; v0.17 is `FileWritten`. The proposal is v0.24 § AI.
- **Do not bump the window's vocabulary.** `web/vm/signals/versions/current.json` (v0.76) is a different file; the renderer's fold tag, if any, is sprint 555's.
- Leave the changes uncommitted; the Supervisor grades by re-running and commits.

## self-review checklist

- [x] Scope is concrete and bounded (one kind, one streaming path, one vocabulary section, one test).
- [x] `context_files` covers the seams; the kernel repo is named by path.
- [x] Signal contract names the new kind with its payload; invariants are checkable.
- [x] Artifact contract is gradable: content assertions greppable, commands runnable.
- [x] Observation contract present (behavior-touching).
- [x] Sprint size: one concept (thinking on the record) across the kernel's three seams; normal-sized per the 2026-11-29 cadence ruling.
