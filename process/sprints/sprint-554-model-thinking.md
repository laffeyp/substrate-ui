# Sprint 554 — the model's thinking on the record

```yaml
---
id: 554
status: active
phase: thinking-output
pass_kind: functional
depends_on: [553, 554a]
plan: process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md
supersedes_part_of: 554a
---
```

## scope

In the kernel (`../substrate`), one new envelope kind `ModelThinking`, written by the model producer from the thinking the provider returned on the **single-shot** response, before that step's `ModelReply`. Two seams: `ModelResponse` gains a `thinking: str = ""` field that `OllamaResponder.respond` fills from `message.thinking`, so the no-tools path carries it; and the native tool path reads `message.thinking` straight off the `achat_tools_metered` result (which already returns the full `message` dict). The model step emits `ModelThinking` frame(s) once, before its `ModelReply`, split into <64 KiB chunks only when the text is large. The kind enters the session vocabulary as v0.24 § AI, registering on the model producer's schema list so `scripts/gen_kinds.py` carries it to the window. The prompt stays clean by construction: `TURN_EVENT_KINDS` does not gain the kind, and a test pins that a record full of thinking produces a prompt with none of it. The deterministic driver's golden master stays byte-identical (it emits no thinking, so no frames and no record change).

Do **not** build persistence on the streaming path. `astream_chat` (554a) serves sprint 555's live display; the model step never calls it, so a streaming read would persist nothing.

## prerequisites

- 553 (`/think` writes `driver_params.think`; the switch that turns this on and off).
- 554a (`OllamaResponder.thinking` read; `astream_chat`/`streamed_reply` exist but are not used here).

## context_files

- `process/planning/2026-11-29-thinking-output/RESEARCH-2026-11-29-thinking-output-r2.md` (§2.2 the `ToolProgress` correction, §4 the deferred record question, §5 the build order)
- `../substrate/src/substrate/types.py` (`ModelResponse` at ~159 — add the field here with a default)
- `../substrate/src/substrate/adapters/models.py` (`OllamaResponder.respond` at ~589, `_content` at 396, `achat_tools_metered` at 609 — the full `message` dict already carries `thinking`)
- `../substrate/src/substrate/topologies/session/__init__.py` (`_model`'s native branch at ~755, the single-shot `respond` branch at ~793, the two `ModelReply` yields at ~807 and ~817, the model producer's schemas tuple at ~1526, `__all__` at ~2060)
- `../substrate/src/substrate/topologies/session/transcript.py` (`TURN_EVENT_KINDS` at 82)
- `../substrate/process/signals/session-vocabulary.md` (the status block at the top; § AH is the last section, v0.23)
- `../substrate/src/substrate/constants.py` (`BLOB_THRESHOLD_BYTES` = 64 KiB)
- `../substrate-ui/scripts/gen_kinds.py` (reads `reg.producer_kinds.values()[...].schemas.keys()`)
- `../substrate/tests/` — the golden-master test (`test_golden_master_18_360.py`) and a session-model test, for the shape a kernel test takes
- `BLACKBOARD.md` (2026-11-29 `user` persist-all and cadence; 2026-11-30 `surfaced` post-mortem on 554b)

## signal contract

### Emits

- `ModelThinking` (`turn_index`, `step`, `chunk`, `offset`, `eof`)

### Consumes

- Ollama's single-shot `/api/chat` response field `message.thinking` (already returned; the one-shot call drops it today)

### Invariants

- For one `(turn_index, step)` that produced thinking: at least one `ModelThinking`; `offset` starts at 0 and is the running sum of prior `chunk` lengths; exactly one frame has `eof: true`, and it is last. The concatenation of `chunk` equals the thinking the provider returned, in order.
- No `ModelThinking` when: the driver is not an `OllamaResponder`; the driver will not think (`think` off, or the model advertises none); or the call returned no `message.thinking`.
- `ModelThinking` never enters the model's prompt: `TURN_EVENT_KINDS` is unchanged, and a test proves a record holding thinking yields a prompt without it.
- The deterministic driver's record is unchanged; the golden master stays byte-identical.
- The kind registers on the model producer's schema list (not `INJECTED_EVENT_KINDS`), so `gen_kinds` carries it. Its envelope carries the model producer, unlike `ToolProgress`.
- Each `chunk` is under 64 KiB, so no blob offload and no redemption cost.
- No change to substrate-ui's own vocabulary (`web/vm/signals/versions/current.json`).

## artifact contract

### Files created

- `../substrate/tests/test_model_thinking.py`

### Files modified

- `../substrate/src/substrate/types.py`
- `../substrate/src/substrate/adapters/models.py`
- `../substrate/src/substrate/topologies/session/__init__.py`
- `../substrate/process/signals/session-vocabulary.md`
- `../substrate-ui/web/vm/envelope_kinds.gen.ts` (generated, never hand-edited)

### Content assertions

- `types.py`: `ModelResponse` carries `thinking: str = ""`.
- `models.py`: `respond` fills `ModelResponse(..., thinking=<message.thinking>)`.
- `session/__init__.py` contains `class ModelThinking(Struct, frozen=True)` with exactly the five fields named above.
- The model producer's schemas tuple names `ModelThinking`.
- `TURN_EVENT_KINDS` in `transcript.py` does not name `ModelThinking`.
- `session-vocabulary.md` contains a `## AI. v0.24` section naming the kind, its stratum (event, per occurrence), its fields and the invariants above, and a matching status line at the top.
- `envelope_kinds.gen.ts` contains `ModelThinking: "ModelThinking",`.
- `test_model_thinking.py` contains a test that drives a fake `message.thinking` through a session and asserts the emitted frames (offsets, one eof, text), and a test that the thinking text is absent from the next prompt.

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

A thinking model's thinking lands on the record, in full, as `ModelThinking` frames inside the model step, before its `ModelReply`; the prompt is provably free of it; the vocabulary carries it at v0.24 § AI; `gen_kinds` regenerates the window's names; and the kernel suite plus the golden master are green.

## notes

- **Persistence reads the single-shot response, never the stream.** `OllamaResponder` is a `ToolCallingResponder`, so every tool-using session runs the native branch (`achat_tools_metered`, single-shot) and every tool-less session runs single-shot `respond()`. Both already carry `message.thinking`; read it there. `astream_chat` is 554a's, for 555's live display only.
- **Two reads, one kind.** Native path: `message.get("thinking", "")` off the `achat_tools_metered` result. Non-native path: `reply.thinking` off `ModelResponse`. Emit the frame(s) once, before the first `ModelReply` yield.
- **The `thinking=""` default is what keeps the golden master still.** `DeterministicResponder.respond` and the harness/script paths never set `thinking`, so they emit no frames and their records are byte-identical. Do not touch those responders.
- **Chunking is a size guard, not a cadence.** Single-shot gives the whole text at once. Emit one frame when `len(thinking) < BLOB_THRESHOLD_BYTES`; split only when larger, `eof: true` on the last. Nothing is dropped.
- **Do not regenerate the CI records.** The 554b post-mortem failed by regenerating all 18 bundled records and drowning the intended change in noise. The golden master must stay byte-identical; if it does not, the defect is in this sprint, not the records.
- **Vocabulary version.** v0.23 § AH is the last ratified section; v0.17 is `FileWritten`. The proposal is v0.24 § AI.
- **Do not bump the window's vocabulary.** `web/vm/signals/versions/current.json` (v0.76) is a different file; the renderer's fold tag, if any, is sprint 555's.
- Leave the changes uncommitted; the Supervisor grades by re-running and commits.

## self-review checklist

- [x] Scope is concrete and bounded (one kind, two reads, one vocabulary section, one test).
- [x] `context_files` covers the seams; the kernel repo is named by path.
- [x] Signal contract names the new kind with its payload; invariants are checkable.
- [x] Artifact contract is gradable: content assertions greppable, commands runnable.
- [x] Observation contract present (behavior-touching).
- [x] Sprint size: one concept (thinking on the record) across the kernel's seams; normal-sized per the 2026-11-29 cadence ruling.
