# RESEARCH — thinking output on the CLI drivers

*2026-11-30, round 1. Companion to `RESEARCH-2026-11-29-thinking-output-r2.md` (the Ollama work, sprints 553–555). The question this round answers: can the thinking output work with the CLI drivers — Claude Code, Codex, cursor-agent — in their own way, and how would that work? Written after sprint 554/555 closed the Ollama path; the Architect asked for it when it became clear `/think` is inert on the CLI adapters.*

## 1. Summary

Yes — thinking can work on the CLI drivers, and the repo already has the mechanism; what is missing is one parse step per driver, not a new architecture. Each CLI driver already prints its thinking into the event stream Substrate reads; the current parsers drop it.

The finding, driver by driver, read from the committed stream fixtures (`../substrate/tests/fixtures/harness_streams/`):

- **cursor-agent already streams its thinking today**, and the parser throws it away. Its stream-json carries `{"type": "thinking", "subtype": "delta", "text": …}` lines followed by `{"type": "thinking", "subtype": "completed"}` — real reasoning text, per model call. `CursorStreamParser._event` handles only `tool_call` and `result`; a thinking line falls through to `return []`. This is the closest to a drop-in: add a thinking item, accumulate the deltas, emit on `completed`.
- **Claude Code counts thinking tokens but the fixture shows no thinking text.** Its `result` event carries `output_tokens_details.thinking_tokens` and `modelUsage.<model>.thinkingTokens`. In the committed fixture both are `0` (the captured model did not think). Whether `claude -p --output-format stream-json --verbose` emits the thinking *text* as content blocks for an extended-thinking model is not answered by the fixture — it needs a live probe.
- **Codex counts reasoning tokens but the fixture shows no reasoning text.** Its `turn.completed` carries `reasoning_output_tokens` (`0` in the fixture). Whether Codex emits a `reasoning` item with text is not answered by the fixture.

One thing holds for all three regardless of text: **the token count is already in every stream's usage block.** `thinking_tokens` / `reasoning_output_tokens` are present even when `0`, so Substrate can know thinking happened and how much of it, even for a driver whose stream carries no thinking text.

## 2. The mechanism is already built

The harness path is exactly the streaming shape research r2 §2.3 named as the one that holds, and it is where the work lands:

- `_harness_stream` (`session/__init__.py:920`) consumes `driver.astream(...)`, an async generator, and yields `HarnessToolCall` / `HarnessToolResult` **mid-call**, through one `asyncio.Queue` (`merged`), while the CLI is still running. The reply text and usage ride out in the `out` box at the end.
- Each parser (`harness_streams.py`) turns one JSON line into a `StreamItem` — today `StreamToolCall | StreamToolResult | StreamUsage | StreamReply`. A thinking item is a fifth member of that union, nothing more.
- `ModelThinking` already exists (sprint 554), registers on the model producer's `schemas`, and reaches the window through `gen_kinds`. The kernel-side kind is done; only the emission from the harness branch is missing.

So the work is: **one new `StreamThinking` item per driver that carries it, one accumulation loop in `_harness_stream`, and `ModelThinking` frames yielded from the harness branch the way the Ollama branch yields them.** The renderer (sprint 555) already draws `ModelThinking` as a dimmed collapsible row — it is driver-agnostic and needs no change.

The one structural difference from the Ollama path: `ModelThinking` is emitted **inside `_harness_stream`'s yield loop** (it already yields `HarnessToolCall` etc.), not after a single-shot `respond`. The `_harness_stream` return type widens from `AsyncIterator[HarnessToolCall | HarnessToolResult | ToolCall]` to include `ModelThinking`, and the harness branch of `_model` (line 820) forwards those frames.

## 3. Driver by driver

### 3.1 cursor-agent — thinking text is already there

Verified from `tests/fixtures/harness_streams/cursor.jsonl` (a real run, 2026-09-23):

```
{"type": "thinking", "subtype": "delta", "text": "Creating a.txt with "}
{"type": "thinking", "subtype": "delta", "text": "\"ok\", running ls, and"}
{"type": "thinking", "subtype": "delta", "text": " replying done."}
{"type": "thinking", "subtype": "completed"}
```

The deltas arrive at word granularity, bracketed by a `completed`. This is genuine reasoning output, streamed live, per model call.

Work: in `CursorStreamParser._event`, accumulate `thinking/delta` text into a buffer, and on `thinking/completed` emit a `StreamThinking` carrying the accumulated text (with the natural `completed` marker as its end). `_harness_stream` then yields one `ModelThinking` frame per thinking block, stamped with the `step`/`turn_index` it already holds. Coalescing: cursor's own `completed` marker is the natural frame boundary — one frame per thinking block, no 250 ms timer needed (the block is what a person reads as "one thinking span").

### 3.2 Claude Code — counts now, text needs a probe

Verified from `tests/fixtures/harness_streams/claude.jsonl`: the `result` event carries

```
"usage": { ... "output_tokens_details": {"thinking_tokens": 0} ... }
"modelUsage": {"claude-opus-5-5": { ... "thinkingTokens": 0 ... }}
```

and the `assistant` messages' `content` holds only `tool_use` and `text` parts — no thinking content blocks. Both thinking fields are `0`, which means the captured model (claude-opus-5-5) was not thinking; the fixture cannot say whether an extended-thinking model would emit thinking text into this stream.

What is known about the surrounding machinery: Claude Code's thinking is a **model selection, not a per-call flag.** The daemon's catalog (`server.py` `KNOWN_CLI_ADAPTERS["claude"]`) already lists `sonnet-4-thinking` with `--model sonnet-4-thinking` — a thinking model is chosen the way any model is, via `driver_version`. There is no `think: false` on a Claude call; "off" is picking a non-thinking model.

Open, probe-required:
- Whether `claude -p --output-format stream-json --verbose` emits thinking as `thinking` content blocks (or a distinct event) for an extended-thinking model, and in what shape.
- If it does not, the fallback is the token count alone: `thinking_tokens` still lands in the `result` usage, so Substrate can record "this turn did N thinking tokens" without the text.

### 3.3 Codex — counts now, text needs a probe

Verified from `tests/fixtures/harness_streams/codex.jsonl`: `turn.completed` carries `"reasoning_output_tokens": 0`. `CodexJsonParser._event` handles `turn.completed`, `item.started`, `item.completed` — it reads `agent_message` items for the reply and a fixed set of tool item types (`command_execution`, `file_change`, `mcp_tool_call`, `web_search`). No reasoning item type is handled.

Open, probe-required: whether Codex emits a `reasoning` item (or a `reasoning` field on an item) with text, and its shape. The count (`reasoning_output_tokens`) is present either way.

## 4. The `/think` switch does not map to the CLI drivers

This is the conceptual finding, and it is the one thing that is not "just a parser":

- On Ollama, `think` is a **request parameter**: `think: true|false` on the `/api/chat` call. One model, both modes. The switch toggles the parameter.
- On the CLI drivers there is no such parameter. Claude Code thinking is a **model** (`sonnet-4-thinking` vs a non-thinking model); Codex and cursor-agent are the same shape — reasoning is a property of the model the person picked, not a flag on the call.

So a `/think on|off` toggle is the wrong surface for the CLI drivers. The honest surface is: "this session's model thinks; here is what it thought" — a display of the thinking that arrives, not a control that turns it on and off. Turning thinking off for a CLI driver means switching `driver_version` to a non-thinking model, which the existing model picker already does.

The sprint-553 card recorded this as "accepted and ignored"; this round sharpens it: **accepted-and-ignored is the right behavior for the toggle, and the switch UI should stop implying an effect on CLI sessions** (gray the `/think` tail entry, or omit it, when the driver is a CLI adapter).

## 5. The build order

One kernel sprint, normal-sized:

1. **A `StreamThinking` item** in `harness_streams.py` (a `text` field; the `completed`/`delta` distinction is the parser's own concern, not the item's).
2. **Cursor parser** accumulates `thinking/delta` and emits a `StreamThinking` on `thinking/completed` — the one driver whose thinking text is already in the stream and proven.
3. **`_harness_stream`** widens its yield to forward `ModelThinking` frames (stamped with `step`/`turn_index`), and the harness branch of `_model` forwards them. Same `thinking_frames` splitter guards the 64 KiB bound.
4. **A test** folding a thinking-bearing cursor fixture through the parser and a session, asserting the frames (the same shape as `test_model_thinking.py`).

Claude Code and Codex text capture are **gated on live probes** (see §6) and are a separate, later card if the probe shows text in the stream; the token-count-only fallback is a small third card.

## 6. What is unverified and why

The cursor finding is fully verified from the committed fixture — no probe needed. The Claude Code and Codex findings are verified only to "counts are present, text is absent in a non-thinking fixture." Proving whether the *text* arrives requires live runs against an extended-thinking Claude model and a reasoning Codex model. Those runs:

- spend money / use accounts and credentials (Claude Code, Codex, cursor-agent all require auth), and
- need an extended-thinking model to be pinned (`sonnet-4-thinking` for Claude), which the fixture did not use.

Per the kit's closed list, running those is the Architect's call, not an agent-resolvable step. The research is complete without them for the cursor path; they only decide whether Claude Code and Codex get text capture or token-count-only.

## 7. Sign-off

Round 1, 2026-11-30. The mechanism is the existing harness stream; the gap is one parse step. Cursor is proven and buildable now; Claude Code and Codex are proven to the token count and gated on a live probe for text. The `/think` switch is the wrong surface for CLI drivers — thinking there is a model property, and the honest surface is display, not a toggle.
