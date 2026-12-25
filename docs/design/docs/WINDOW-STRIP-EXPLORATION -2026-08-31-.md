# The window strip — full exploration · round 2

*Working document, 2026-08-31 (round 2 — cost talk removed permanently; every candidate now cites the code it reads from). Companion to DESIGN-DECISIONS.md D43/D44. Rule of admission: the strip only exists after a vertical split, so everything on it must be a fact about the WINDOW — the set of sessions — never one session (that's the pane header's job, D42).*

**Standing rule: no cost, no spend, no money — ever.** Tokens appear below only as *context pressure*, which is an engineering fact about the session, not a bill.

---

## 0. The framing question

Four sessions = four agents in parallel. The strip answers only the questions that exist *because* there are several:

- **Who needs me?** (a session parked while I looked elsewhere)
- **Is anything wrong?** (failure / throttling / context trouble in an unfocused pane)
- **Is the machinery alive?** (one daemon under all panes)

---

## 1. Attention dots

One small dot per pane, pane order, mirroring each pane's logo-dot (D31): blue pulsing = turn running, dim = parked, red = failed. Click focuses the pane.

**Data:** running = between `UserMessage` and the next `Park` on that record; parked = after `Park{awaiting: UserMessage}`; failed = `ProducerFailed`. All streamed today per session over SSE (`GET /api/session/<id>/events`).

**Useful:** the core multi-session failure is missing the pulse→dim transition in an unfocused pane — the agent finished and waits, silently. **Minimal:** ~10px per pane, no labels, hover = session name + elapsed + last-event gist. **Open question:** show dots only for UNfocused panes (the strip answers "what am I not looking at") vs. all panes for stable geography.

## 2. Context-pressure gauge (the honest token display)

**What it is.** A tiny per-session fill bar (or dot that fills) showing how full the model's context window is — and a tick when the transcript gets compacted.

**Data — all real, none of it money:**
- `SessionStarted.driver_context_tokens` — the window size for this driver.
- `RenderedTranscript.tokens_estimated` — what the rolling-window renderer thinks the next prompt costs (transcript.py).
- `TranscriptCompacted{strategy, dropped_seq_range, tokens_before, tokens_after, reason}` — emitted by the model producer when the rolling window squeezes the transcript.
- `SessionWarning{kind: "seed_alone_exceeds", seed_tokens, driver_context_tokens}` — fired once at session open when the seed alone won't fit with headroom (session/__init__.py, sprint 208).

**Useful:** context exhaustion is the silent killer of long sessions — the agent gets dumber as compaction eats history, and today nothing shows it. A gauge that creeps up and *ticks down on compaction* makes the invisible mechanic visible; `seed_alone_exceeds` at open is a red gauge from minute zero.

**Minimal:** a 14px vertical sliver per pane next to its attention dot; hover = `31.4k / 128k · compacted twice (rolling_window)`. No numbers ambient.

**Where it really belongs:** arguably the pane header, not the strip — it's per-session. The strip version only makes sense fused with the attention dots (one small cluster per pane: dot + sliver).

## 3. Live-children count

**What it is.** `⑂ 2` per pane while delegate children are running.

**Data:** a child is live between the parent's `ToolCall{tool: "delegate"}` and its matching `ToolResult{call_id}` (the fold-back). Standing-session children resolve their name via the daemon's name→session map (`child_session_name`); one-shots are `delegate_child_<hash>_c0` records. Depth capped at 2 by the engine.

**Useful:** a pane that looks idle may have two children fanned out — this is the difference between "parked, waiting on me" and "quiet but working." **Minimal:** the glyph appears only when count > 0; disappears at zero. Click = focus the pane with its delegate inset expanded.

## 4. Throttled state

**What it is.** A waiting glyph on a pane whose responder is rate-limited.

**Data:** `RateLimitedResponder` (adapters/rate_limit.py) wraps a driver and delays calls under provider limits — the session is running but deliberately stalled. Today that stall is invisible.

**Useful:** distinguishes "model is thinking" from "we're in a rate-limit queue" — the difference between waiting and *waiting for no reason you can see*. **Minimal:** the pane's attention dot gains a hollow ring while throttled; nothing new added, one state modifier. Hover: `rate-limited · retrying`.

## 5. Cross-pane fold-back notice (ticker, grounded properly this time)

**Where the words actually come from.** The line `reviewer-a folded back in fix-race-in-metering` is assembled entirely from record data: the parent's `ToolResult{tool: "delegate", call_id}` event arriving on the SSE stream (fold-back moment), the child's registered name from the daemon's name→session_id map (that's where "reviewer-a" lives), the parent session's own name (pane identity), and the ToolResult's output text for the hover preview. No new machinery — a filter over the same event feeds as §1, restricted to `Park`, `ProducerFailed`, and delegate `ToolResult` kinds.

**Verdict unchanged but honest:** the data exists; the objection is design, not feasibility — prose on chrome (D40), duplicates §1's job, stale when glanced late. If wanted, its right form is a transient toast that fades, not a persistent line.

## 6. The mascot as the daemon

**What it is.** The little robot (KEEPER art) sits at the strip's right end, small — the *face of the daemon*. Quiet and still when healthy. On daemon trouble it's the alarm: alert pose + `daemon ✗ — reconnecting · parked sessions are safe on disk`.

**Data:** daemon lock at `~/.substrate/daemon.pid`; on death, parked sessions survive (record + manifest on disk), running turns marked `interrupted`, resume offers retry. The mascot delivering "your work is safe" is the one place character earns its keep.

**Useful:** fills the space with the brand's only illustration, and it's the exception-state carrier (D7: success is silence — the healthy state is just a calm little guy). **Risk:** whimsy on a pro tool; mitigated by it doing nothing at all until something breaks.

## 7. Rejected outright

- **Anything cost/spend/money.** Not displayed, not aggregated, not discussed again.
- **Aggregate anything.** Sums across sessions hide which session matters; every signal above stays per-pane.
- **Tab strip.** No tabs exist (D44).
- **Blank strip.** Rejected — the space should work.

## 8. Running state, minimal and useful (unchanged from round 1, restated)

Ambient = pulsing dot only. Hover = elapsed + last-event gist. Focused pane may show elapsed inline. Spinners no, progress never (a tool loop has no total).

## 9. Straw proposal · round 2

Strip, left→right: **lights · per-pane clusters (attention dot + context sliver + ⑂n when live + throttle ring when limited) · [space] · mascot (daemon exception carrier)**.
Everything is per-pane, everything is silent until it changes, the only prose anywhere is in tooltips, and the only illustration is the daemon's face.
