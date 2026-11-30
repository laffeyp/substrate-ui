# RESEARCH — latency and dead air in the core loop

*2026-11-29, round 2 of the record-read-stalls folder. Round 1 (`RESEARCH-2026-11-29-record-read-stalls.md`) found the server-side reads that froze the app. This round answers the Architect's wider ask: everywhere the user puts information in and does not get information back in time they would expect. The evidence is the same two session records — every frame carries a `t` timestamp, so each model step decomposes exactly — plus the kernel and renderer source. The app is not buggy in the correctness sense; it is unproductionized latency, and the findings below name each member with a number.*

## 1. Summary

The core loop's wall clock belongs to the model call. Everything the kernel itself does between a tool result and the next model step takes a median of 0.4 seconds; the call itself takes a median of 4.9 s (deepseek) to 43 s (glm) and emits nothing while it runs. The user's experience of "the tool finished, then minutes of nothing" is the exact outside view of a non-streamed model call: 95–100% of model steps hold zero frames between `PromptComposed` and `ModelReply`, the request hardcodes `"stream": False`, and the renderer hides the plumbing frames (`ProducerStarted`, `TriggerFired`) that would say a step is running. Worse: the models run with thinking ON (the daemon's default for any model whose `/api/show` advertises `thinking` — all four daily drivers do, probe-verified 2026-11-29), and the kernel's parse reads only `message.content`, discarding `message.thinking`. Measured on these two records, **3–12% of the tokens the model generated ever reached the screen** (reply text plus tool-call arguments); the rest was thinking, thrown away at parse. The one live signal is the turn clock.

What makes a call long is decode, not prefill: the correlation between a call's output tokens and its duration is 0.99 (dev) and 0.88 (installed); the correlation with its input tokens is 0.42 and 0.23. The ~300 KB prompt the Architect named is real — it costs tokens per step, it is why the record reached 345 MB, and it sets a ~3.9 s prefill floor per step at a 165K-token input — but the minutes-long waits are the model writing thousands of tokens with the window blank.

Two further members: the history window never cut in either session (0 `TranscriptCompacted` frames; the prompts grew to fill the 262K-token window without crossing it), and a message typed while a turn runs is admitted to the queue silently — the local echo appears, nothing says it is waiting, and the acknowledgment only fires when the turn's lock releases.

## 2. Method

Each record's frames carry `t` (a float timestamp). A model step is bounded by `substrate.ProducerStarted` (kind `model`), `PromptComposed`, and `ModelReply`. Three intervals decompose every step:

- **trigger** — the previous `ToolResult` or `UserMessage` to the model's `ProducerStarted`: the kernel's own loop overhead (history read, prompt plan, trigger resolution).
- **compose** — `ProducerStarted` to `PromptComposed`: assembling the prompt text.
- **call** — `PromptComposed` to `ModelReply`: the model round trip, including prefill and decode.

Correlations are Pearson over per-step (tokens, seconds) pairs. "Shown frames during a call" counts frames the renderer draws (`UserMessage`, `ModelReply`, `ToolCall`, `ToolResult`, `Returned`, warnings) with seq strictly inside the call window.

## 3. Findings

### 3.1 The step decomposition

| Interval | dev session (glm-5.3:cloud, 143 steps) | installed session (deepseek-v4-pro:cloud, 462 steps) |
| --- | --- | --- |
| trigger | med 0.40 s, p90 0.82 s, max 3.49 s | med 0.36 s, p90 1.40 s, max 56.9 s |
| compose | med 0.00 s, max 0.05 s | med 0.00 s, max 0.41 s |
| call | med 43.0 s, p90 126.0 s, max 203.5 s | med 4.9 s, p90 23.0 s, max 129.9 s |

The installed session's one 56.9 s trigger is the read freeze of round 1. Every other trigger is under 4 s. The kernel's loop is not the slowness; the call is.

### 3.2 The call is decode-bound, not prefill-bound

| Measure | dev (glm-5.3) | installed (deepseek-v4-pro) |
| --- | --- | --- |
| input tokens per step | med 107,777, max 212,208 | med 168,440, max 386,049 |
| output tokens per step | med 9,334, max 55,511 | med 555, max 11,914 |
| corr(output tokens, call seconds) | **0.99** | **0.88** |
| corr(input tokens, call seconds) | 0.42 | 0.23 |
| decode rate (steps over 500 output tokens) | med 230 tok/s | med 153 tok/s |
| low-output steps (under 2,000 out): median call | 3.1 s at med 38K in | 3.9 s at med 165K in |

The per-step floor is prefill — about 3–4 s at these input sizes on the cloud models — and the tail is decode. glm-5.3 writes long steps (median 9.3K tokens), so its median call is 43 s; deepseek writes short ones, so its median is 4.9 s. The prompt's size is a weak predictor of the wait; the reply's size is a strong one. This partially deflates the "the 300 KB prompt makes every step slow on the model side" hypothesis: the prompt costs money every step, costs the record its mass, and sets the floor, but the minutes the user waits are tokens being generated in the dark.

### 3.3 The call is opaque — the dead air

- **95%** of the dev session's model steps and **100%** of the installed session's hold **zero frames** between `PromptComposed` and `ModelReply`. The maximum is 33 frames, in a handful of steps.
- Shown frames during a call: median **0**, max 1 (dev), max 0 (installed).
- The responder hardcodes it: `OllamaResponder`'s payload sends `"stream": False` and `"think": False` (`adapters/models.py`), with the comment "force useful output into `content`, not a hidden thinking field". There is no incremental output and no reasoning output; the whole call is one blocking round trip.
- The renderer hides the frames that would say work is running: `TriggerFired`, `ProducerStarted`, `ProducerCompleted`, `PromptComposed`, `RunStarted` are all `ignored` in `KIND_DISPOSITION` (`web/vm/session_controller.ts`).
- The contrast inside the same loop: bash tools stream. The dev session holds ~90 `ToolProgress` chunks per `ToolCall` — a running command shows its output live. The model call is the one producer with no live output.
- What remains visible during a call is the activity clock (the turn seconds counting). The user's report — "you can see the turn seconds counting, but you don't know what is happening" — is the complete inventory: one clock, no content.

So the reported pattern — a tool card completes, then several minutes pass before anything happens — decomposes as: the next model step starts within ~0.4 s (the producer does fire; the record proves it), and then the call runs its median-to-p90 duration with nothing drawn. From outside, "no model producer has been fired" and "a model producer fired and is generating silently" look identical.

### 3.4 The prompt grows without bound and compaction never fired

- Prompt size per step: dev — first 11 KB, median 327 KB, last 675 KB; installed — median 570 KB, last 1,379 KB.
- `TranscriptCompacted` frames: **0** in both sessions. The rolling-window plan (`plan_history`, window 262,144 tokens) never crossed its cut in either session; the history grew to fill the window instead of being trimmed by it.
- The kernel already owns the machinery to clear consumed tool output from history (`COMPACTION_TOOL_OUTPUT_CLEARED`, `cleared_through`) — it is the same plan — but at these window sizes it never triggers. The tuning question is where the cut should sit, not whether the machinery exists.

### 3.5 A message typed mid-turn is admitted silently

- `sendTurn` appends the local echo at once, so the text appears in the transcript.
- The server admits the turn under the queue cap (`try_enqueue_turn`), then `turn_sync` waits on the per-session `threading.Lock` behind the running turn. The `UserMessage` lands on the record only when the turn starts.
- The acknowledgment (`TURN_ACK`) fires when the `UserMessage` lands — so a queued message draws nothing until the running turn finishes, which at a 43 s median call is minutes.
- Round 1's T6 finding lives here: the invariant expects the ack within 10 s of submit, and every message queued behind a running turn breaks it by design. The dev session's three T6 breaks are all this.

### 3.6 Terms, corrected

Round 1 and the chat said "wedging the loop". That is not a software-engineering term, and the Architect was right to flag it. The real names for what happened: a **convoy effect** — short requests stuck behind long ones — producing **head-of-line blocking** at the HTTP handler, under **GIL contention** (the Python global interpreter lock serializing the request threads). "Starvation" names what the roster fetch suffered. This document uses those.

## 4. Fix directions, with verdicts

1. **Stream the model call.** Ollama's `/api/chat` streams; the session topology already has a streaming branch for harness CLIs (`astream`, `stream_format`), so the seam exists. Tokens arriving as they decode turns the 43 s median call from dead air into visible work, and is the single largest feel fix. Real fix, not a bandaid: the dead air is the absence of streaming.
2. **Show the running model step.** Until streaming lands — and even after, for the prefill gap — the pane should say what the record already knows: a model producer is running, step N, prompt size. The frames exist (`ProducerStarted`); the renderer hides them. Small UI change.
3. **Acknowledge a queued message at admission.** The server admits it; the UI should say "queued behind the running turn" instead of silence. This is the T6 vocabulary decision from round 1 — the ack belongs at admission, or a new signal does.
4. **Tune the history window.** The 262K-token window never cut; every step re-sent the whole history. Where the cut sits (and clearing consumed tool output earlier) is the "where we keep a little bit of the text" tuning the Architect named. It cuts cost per step and the record's growth; it will not cut the decode tail, which finding 3.2 says is the wait.
5. **The server-side reads** — round 1's fixes stand: the language view's in-flight coalescing and incremental compute, the per-frame SSE redemption, the kernel's turn-index scan.

## 5. What this is not

Not a correctness investigation: both records replay clean, no torn frames, no failed invariants except the by-design T6 queue breaks. The app's problem is that it was prototyped fast and works, and its latency was never productionized — the reads of round 1 and the opaque call of this round are the two faces of that.
