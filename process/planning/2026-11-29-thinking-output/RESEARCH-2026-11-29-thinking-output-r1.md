# RESEARCH — the model's thinking output

*2026-11-29, round 1. The Architect's ask: a proper research pass on getting the model's thinking into Substrate — the switch, the streaming, the presentation, the record. Deep on our repo, honest about how others do it. No sprint card until this document closes. Companion findings live in `../2026-11-29-record-read-stalls/` (rounds 1–3): the dead-air decomposition, the discarded-thinking measurement, the step budget.*

## 1. Summary

The models Substrate runs think, and the kernel throws the thinking away. The daemon turns thinking ON by default for every model that advertises it (all four daily drivers do), the request is a single blocking round trip with `"stream": False`, and the parse reads only `message.content` — `message.thinking` is discarded at the seam. Measured across the two real records: **3.1%** (dev, glm-5.3) and **11.9%** (installed, deepseek) of the tokens the model generated ever reached the screen. The rest of the decode time — the minutes the user sits through — is text that existed, was paid for, and was deleted.

The Architect has ruled the one large design question: **the thinking goes on the record, in full.** The three objections I raised against persist-all were examined and dismissed (§3) — the load-bearing fact is that the record is not the prompt: the history read is a filtered projection over a kind whitelist, so a new kind persists without ever entering the model's prompt. The record is the point of Substrate; a record that drops 89–97% of what the model produced during the run is a record with a hole in it.

What remains is design, and the repo has already built every seam this needs:

- **The switch** — `driver_params["think"]` is honored end to end today; a `/think` slash command copies the existing `control()` pattern and PATCHes the manifest. No kernel change.
- **The streaming** — Ollama emits thinking chunk-by-chunk today (probed live); the model producer is an async generator that already yields mid-call events on the harness path; `ToolProgress` is the in-repo precedent for chunked, live, persisted deltas.
- **The record** — one new envelope kind (`ModelThinking`), chunked and coalesced, entering through the vocabulary's version-proposal process, flowing to the client through the existing `gen_kinds` generation.
- **The presentation** — a new transcript row: the same text container as model output, dimmed, live while the call runs, collapsed to a summary line when the reply lands.

## 2. What the record already holds (verified)

Round 2 of the record-read-stalls research established the facts; restated with sources:

- **Thinking is ON by default.** `server.py:395` — `think=bool(p.get("think", think_default))`, where `think_default` comes from `_model_supports_thinking`, a per-model probe of Ollama's `/api/show` capabilities, cached for the process lifetime. Probe-verified 2026-11-29: glm-5.3:cloud, deepseek-v4-pro:cloud, kimi-k2.7-code:cloud and kimi-k3:cloud all advertise `thinking`.
- **The call is one blocking round trip.** `adapters/models.py:376` — the request payload hardcodes `"stream": False`. 95–100% of model steps hold zero frames between `PromptComposed` and `ModelReply` (measured, round 2).
- **The parse discards the thinking.** `_content` reads `message.content` only. Nothing in the kernel reads `message.thinking`. Verified by grep across the kernel source.
- **The usage accounting is already honest.** Live probe, same prompt, glm-5.3-flash: `think:true` → `eval_count` 54; `think:false` → `eval_count` 11. Ollama counts thinking in `eval_count`, so `ModelReply.usage.completion_tokens` already includes it. The measurement is right; the text is gone.
- **Ollama streams thinking today.** Live probe with `stream:true, think:true`: chunks 0–4 carry `message.thinking` deltas, chunk 5 carries `message.content`, `done` at 8. And non-stream `think:true` returns `message.thinking` (128 chars) alongside `content` in the same response dict. No upstream work is needed — the field is on every response; we drop it.

## 3. The ruling: persist all

The Architect's ruling, 2026-11-29, after challenging me to name three things persist-all breaks: **persist all breaks nothing. The thinking goes on the record in full.** The three objections I had raised, examined and dismissed:

1. **"It feeds the thinking back into the model's prompt."** False — a confusion between the record and the prompt. The history read is `api.read_range(...)` filtered by `TURN_EVENT_KINDS` (`transcript.py:82`), a whitelist of twelve kinds: UserMessage, ModelReply, ToolCall, ToolResult, Returned, Park and friends. A new kind is simply not in the set, so it never enters the prompt. The record already holds `PromptComposed`, `TriggerFired`, `ProducerStarted` — none of which are fed back either. The record is not the transcript; the kind filter is the whole mechanism.
2. **"It bloats the record."** False at any scale that matters. The installed session generated ~500K thinking tokens ≈ **2 MB of text against a 345 MB record** (+0.6%). The dev session, the most thinking-heavy case we have: ~1.76M tokens ≈ 7 MB against 45 MB. The 345 MB was never thinking-shaped — it is 327 MB of `PromptComposed` blobs, the per-step full-history rewrite, which is a named, separate problem (compaction tuning, round 2 §3.4). The blob store exists precisely so a large payload is a ref on the frame. Disk holds 1.8 TB free.
3. **"It breaks replay or the golden master."** False. Replay reads decisions off the record; it does not re-call the model. The golden master runs the deterministic driver, which thinks nothing, so no CI frame stream changes. A new envelope kind is exactly what the vocabulary's version-proposal process exists to add.

The deeper point, in the Architect's words: the record is the point of Substrate. An append-only, replayable record that discards 89–97% of what the model actually produced during the run is not doing the one thing Substrate is. "Live-only" and "summary-only" both break that; persist-all breaks nothing. Recorded as a user decision on the BLACKBOARD; it supersedes any agent-resolved trade-off on this question.

## 4. The switch: `/think`

**We have no user-facing switch today.** The parameter exists (`driver_params["think"]`), the mid-session seam exists end to end, and nothing in the UI exposes it. The user learns the model is thinking only by waiting.

The seam, verified:

- `PATCH /api/session/<id>` accepts `driver_params` (`server.py:6636`); the kernel's `SessionRegistry.set_driver_params` (`session_registry.py:720`) validates keys (`think`, `max_tokens`, `timeout`, `num_ctx`, `driver_version`, `cache_layout`, `script`), updates the manifest atomically, and the next `Runtime.resume` builds a fresh responder — the responder cache is keyed on `(driver, params)`, so a changed `think` misses the cache. A turn in flight completes on its prior responder; the next turn sees the new one. Exactly the semantics a mid-session toggle needs.
- **PATCH is replace-semantics for the whole dict** — `null` clears every override. So `/think` must merge, not replace: read the session's current `driver_params` (the manifest carries them; `GET /api/session/<id>` returns the manifest shape), set `think`, PATCH the whole dict back. Otherwise the command would clobber a picked `driver_version` or `num_ctx`. This is the one real trap in the switch; the sprint card must name it.
- The command copies the `control()` pattern (`session_controller.ts:1249`) — the same shape as `/length`, `/tone`, `/handoff`: no argument prints the current value, an argument PATCHes. Tri-state display: `on`, `off`, or `auto` (unset — the per-model probe decides, which today means ON for every daily driver).
- The bar line's settings tail (`web/reveal/settings_tail.ts`) gains a `think` entry beside guidance/length/tone/handoff, so the state is visible without asking.
- Substrate-ui only. No kernel change. The responder, the cache and the PATCH handler are all already built.

`/think off` is also the single biggest cost and latency lever in the app, and the command makes it honest: the same prompt at think:true cost 54 generated tokens against 11 at think:false. The switch is not only a display prerequisite — it is the spend control.

## 5. Streaming the model call

The dead-air finding (round 2 §3.3) is the user-facing half of this: a tool card completes, the next model step starts within ~0.4 s, and then the call runs its median 4.9–43 s with nothing drawn. From outside, "a producer fired and is generating silently" and "nothing happened" look identical. Streaming the thinking is the fix, and the repo has both precedents:

- **The harness path already streams mid-call.** The model producer is an async generator; on the harness-driver path it consumes `_run_harness_step` (`session/__init__.py:875`), which yields `HarnessToolCall` / `HarnessToolResult` / `ToolCall` as they happen and leaves the reply text and usage in `out`. A producer yielding application events mid-call is the established shape — the model step can yield thinking deltas the same way, on the event loop, with no thread hop.
- **`ToolProgress` is the chunked-delta precedent.** `tool_loop/__init__.py:110` — a chunk of a running tool's output, `call_id` + `step` + `chunk` + `offset` + `eof`, registered via `INJECTED_EVENT_KINDS` so `gen_kinds.py` carries it to the client, rendered live by `ToolCard`'s `ProgressStream` (`progressText`, `eof`), folded under the open row. The bash tool streams ~90 chunks per call; the model call is the one producer with no live output. Thinking streaming is that same shape, minus the thread injection (the producer yields directly).

What OllamaResponder needs: an `astream` (or a streaming branch the model step calls) that POSTs `/api/chat` with `stream: true`, reads the NDJSON lines, and yields — per line — the thinking delta, the content delta, and on the final line the usage (`eval_count`, `prompt_eval_count`, `done_reason`). The parse is the mirror of `_content`/`_usage`: today they read the same fields off the non-stream response dict. The `StreamingResponder` protocol (`astream`, `stream_format`, `system_channel`) is the existing seam; `OllamaResponder` carries none of the three today, and the session's `_streams` probe branches on it — so either OllamaResponder joins the protocol with its own `stream_format`, or (simpler, and what I recommend) the model step grows an Ollama-specific streaming branch keyed on the responder being an `OllamaResponder` with think available. The protocol route entangles the harness parsers (`parser_for` keys on `stream_format`); the branch route keeps Ollama's NDJSON to itself. Agent-resolvable; the sprint card picks one.

**Coalescing is required, and it is a cadence choice, not a persistence choice.** The live probe showed Ollama emits roughly a word per chunk. Per-chunk emission over the dev session's ~1.76M thinking tokens would be on the order of a million frames — untenable. Coalesced to one frame per ~250 ms of thinking: a 43 s median call yields ~170 frames; the dev session's ~150 calls ≈ **24K frames**, roughly doubling that record's ~21K frame count, for ~7 MB of text. Every byte still lands on the record — coalescing batches the frames, it discards nothing. The costs that scale with frame count, named honestly, measured on the dev record as it stands today (20,866 frames, raw whole-record read 0.65 s): the renderer's `rawEnvelopes` retains every envelope (20.9K → ~45K JS objects — the stream lens and editor follow read it); the raw whole-record read roughly doubles to ~1.4 s (round 1's per-frame-redemption fix matters more, not less). Both are tolerable at 250 ms; neither is at per-word. The cadence is agent-resolvable; 250 ms is the recommendation.

## 6. The record design: the `ModelThinking` kind

One new envelope kind, entering through the vocabulary's own process:

- **Name and shape**: `ModelThinking`, mirroring `ToolProgress`'s chunk contract — `turn_index`, `step`, `chunk`, `offset`, `eof`. The model producer registers it among its emission kinds (as it registers `ModelReply`), so `scripts/gen_kinds.py` carries it to `web/vm/envelope_kinds.gen.ts` automatically — the generation reads producer registrations, and the drift this once caused (Sprint 096's rationale) is why the generation exists.
- **The vocabulary**: the session vocabulary is at **v0.15 in force** (v0.16–v0.16.3 withdrawn, 2026-10-14). A new kind enters as a version proposal — the next free version, a new § section naming the kind, its stratum (event, per occurrence), its fields and its invariants, ratified on the grounds and recorded. The withdrawn v0.16 numbers stay withdrawn; the proposal is v0.17. The kernel's vocabulary doc, not this file, is where that § lands.
- **The prompt stays clean by construction**: `TURN_EVENT_KINDS` does not gain `ModelThinking`. The history projection never sees it (§3.1). This is the invariant the sprint card states and the test pins: a record full of thinking produces a prompt with none of it.
- **The read paths stay honest**: `_next_turn_index_from_record` reads `UserMessage` payloads only; `language_view` profiles the kinds it names. Neither grows a thinking cost unless it opts in. The language lens could later profile thinking (it is text the model produced), but that is a follow-up, not a dependency.
- **Blob-offload**: each coalesced chunk is ~1 KB — far under the 64 KiB threshold, so no blobbing, no redemption cost on any read path. The mass is many small frames, which is the shape every existing reader already handles.
- **`ModelReply` is unchanged.** Thinking is its own kind, so the reply, its `stop_reason` and its usage stay exactly as they are — and `usage.completion_tokens` already includes the thinking tokens (§2), so the accounting needs no correction.

## 7. Presentation

The Architect's framing, which the research confirms is the whole design: *it is presenting text where text is always presented in the substrate terminal — style another kind of text container, the same as the regular model output, slightly less bright, collapsed until expanded.*

- **One row per model step, folded from chunks** — the `ToolCard` precedent: chunks arrive, the row renders them live under the open row, `eof` (or the paired `ModelReply`) seals it. The renderer's `KIND_DISPOSITION` gains `ModelThinking: "rendered"`; `envelopeToRows` derives the row; the transcript row union gains the kind.
- **Live while the call runs.** This is the point of the work: the dead air becomes visible work. While the step is in flight the row streams the thinking as it arrives — the `ProgressStream` pattern.
- **Collapsed to a summary line when the reply lands.** The row folds to one dimmed line — `thinking · 12s · 2,300 tokens` (the duration from the first chunk's `t` to `eof`; the tokens from the reply's usage, or the chunk bytes) — click to expand the full text. Matches the Architect's "collapsed until you auto-expand it" and Claude Code's behavior (§8).
- **Dimmed, same container.** The row reuses the model reply's text rendering (the markdown path) at reduced brightness — the plumbing grey family (`#62676f`) or one step dimmer than the model blue; the exact value is a design-token pick, agent-resolvable against the existing transcript palette.
- **Signals.** The window vocabulary gains a fold toggle tag on the `TOOL_CARD_TOGGLED` precedent (`THINKING_TOGGLED`, payload: seq, open) if the collapse is a toggle rather than a re-render. The row's draw rides the existing `TRANSCRIPT_ROW_DRAWN` with its kind, as every row does.
- **The stream lens** shows the frames like any other kind (`KIND_COLOR` gains an entry; `PLUMBING` does not — thinking is content, not plumbing, and the `all` level should show it).

## 8. External practice

- **Anthropic — extended thinking is a first-class API feature.** The Messages API returns thinking as separate content blocks, streamed as deltas during generation (docs.anthropic.com/en/docs/build-with-claude/extended-thinking, fetched this session). Claude Code renders it as a collapsible, dimmed block above the reply, live while it streams, collapsed to a summary when done. The shape Substrate should build is the shape the frontier already standardized: distinct, de-emphasized, live, collapsible, persisted.
- **Ollama — the provider contract.** `think` on the request; `message.thinking` on the response; chunked `thinking` deltas under `stream: true`. All verified live (§2). Ollama counts thinking in `eval_count` — the provider treats it as first-class output, not metadata.
- **The cross-tool pattern** (Claude Code, ChatGPT's reasoning summaries, opencode — observed practice, not a cited source): reasoning is presented as a distinct region above the answer, visually de-emphasized, live while it arrives, collapsible afterward. No mainstream tool discards it outright anymore; the ones that summarize (ChatGPT) do so because their providers hide the raw text. Ollama hands us the raw text — Substrate's record-everything design is the better home for it.

## 9. The build order

Per the Architect's cadence ruling (recorded on the BLACKBOARD: chunks of work do not need to be so small), these are normal-sized sprints, not micro-cards:

1. **The switch** — `/think on|off|auto` + the bar-line tail entry + the PATCH merge (substrate-ui only; the trap is the replace-semantics merge, §4).
2. **The kernel** — the `ModelThinking` kind + the vocabulary v0.17 proposal + OllamaResponder's streaming branch + the model producer's thinking emission, coalesced at ~250 ms + `gen_kinds` + the prompt-clean test (a record full of thinking produces a prompt with none).
3. **The renderer** — the disposition, the row, the live stream, the fold-to-summary, the toggle signal, the gates (an Electron gate that drives a thinking model, asserts the live row grows, the fold, the expand, and the record holding every chunk).

Sprints 2 and 3 may merge if the kernel half lands clean. The cards are written after the Architect reads this.

## 10. Open questions

None user-only — the ruling settled the large one. Remaining, all agent-resolvable and named where they land:

- The streaming seam: protocol route vs. model-step branch (§5; recommend the branch).
- The coalescing cadence: ~250 ms recommended; the arithmetic is in §5.
- The vocabulary version number: v0.17, next free after the withdrawn v0.16 (§6).
- The dim color and the summary line's exact wording (§7; a design-token pick).
- Whether the language lens later profiles thinking (§6; a follow-up, not a dependency).
