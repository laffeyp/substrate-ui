# RESEARCH — the tool step budget

*2026-11-29, round 3 of the record-read-stalls folder. The Architect hit a wall mid-task: the model stopped calling tools and answered with "I hit the tool budget". He asks what the thing is, why it stopped us, and how to get rid of it — "budgets are for things that cost stuff." This document answers from the kernel source and both session records.*

## 1. Summary

The "tool budget" is `turn_max_steps = 24`: a cap on how many model steps one turn may take. It is a real, deliberate design element — copied from opencode's `max-steps.ts` in the kernel's prototype era — and it is the one limit in the system that cuts off legitimate work: **12 of the installed session's 38 turns (32%) ended at the cap**, forced to answer "with what you have". The Architect's instinct is half right and the record says which half: tool calls cost nothing, but each *step* is a model call at 100–200K input tokens, so the cap is a per-turn spend limit wearing a step-count costume. Its unit is wrong (steps, not money or progress), its number is inherited and arbitrary, it is invisible in the UI until it fires, and its enforcement spends a full model call (740 KB prompt, 225,586 input tokens, measured) just to say goodbye.

## 2. What the thing is

- `SessionConfig.turn_max_steps: int = 24` — kernel `topologies/session/config.py:53`. The daemon hardcodes it at `server.py:1001` (`turn_max_steps=24`); CI uses 8 (`ci.py:104`). No user setting reaches it; nothing in the UI names it.
- The session topology holds two triggers that share the boundary (`topologies/session/__init__.py:1780–1795`):
  - `model-on-tool-result` — fires the model on each `ToolResult` while `_step_of(c) + 1 < turn_max_steps`.
  - `model-wrap-up-on-tool-result` — at the boundary, fires the model once more with `final=True`.
- The wrap-up step appends `_WRAP_UP_DIRECTIVE` to the prompt (`__init__.py:398`): *"You cannot call more tools this turn (budget reached). Answer the user in plain text with what you have. If the tool failed, explain why in one or two sentences and suggest a workable next step. Do not emit a tool call — plain text only."*
- The reply lands with `stop_reason: "wrap_up"`, the turn ends `Returned{reason: "replied"}`, and the session parks. The user can continue by sending another message — the record is intact, nothing is lost but momentum.

Distinct from `max_turns = 200` (how many user turns a session holds) and from `_MAX_CONSECUTIVE_FAILS = 3` (the repeated-tool-failure guard). This cap counts *successful* steps.

## 3. Where it came from

KIT_DIARY 502 (the kernel's own diary): the pattern was taken from **opencode** — "Best-in-class tool-loop behavior came from reading opencode's actual `tool.ts` / `max-steps.ts` … the step budget ends gracefully on a forced answer … turned out to be MORE substrate-idiomatic, not less." Sprint 049 (2026-08-31) refined the ending: the wrap-up calls the model once more with tools disabled, rather than synthesizing a `FinalAnswer` without it. So: a deliberate import of another harness's defensive pattern, tuned for graceful degradation, never re-examined against Substrate's own costs. The number 24 carries no recorded rationale.

## 4. Measured: how often it fires, and what it costs

| | installed session (deepseek-v4-pro, 38 turns) | dev session (glm-5.3, 17 turns) |
| --- | --- | --- |
| turns ended naturally (`end_turn`) | 22 — median 3 steps, max 22 | 4 — median 12 steps, max 21 |
| turns ended at the cap (`wrap_up`, step 24) | **12 (32%)** | 1 (the "commit and push" turn, 25 steps) |
| turns interrupted mid-loop | 1 | 8 |

- The cap is not a rare pathology guard. A third of the installed session's turns — real work turns, the long investigative ones — were cut off at step 24 and forced to summarize.
- The wrap-up enforcement is a **full model call**: on the dev session's capped turn, the final prompt was 740 KB (225,586 input tokens) for a 2,024-token reply — one more complete prefill spent to end the turn.
- The directive's phrase "budget reached" is where the Architect's "tool budget" came from: the model paraphrased the directive into its reply. The user learned the limit's name from the model's apology, not from the product.

## 5. What it actually guards — and the unit mismatch

The Architect's claim: "It doesn't cost anything. Budgets are for things that cost stuff." The record splits it:

- **Tool calls cost nothing** — local bash, file reads, greps. True.
- **Steps cost money** — every step is a model call (median 168K input tokens installed, 108K dev), and a model that loops tools forever burns a model call per iteration. So the cap *is* a spend limit: 24 steps ≈ 25 model calls per turn maximum. It guards a real cost.
- **But its unit is a proxy.** It counts steps, not spend and not progress. A turn doing genuine work and a turn spinning in circles are identical to it — which is why 32% of real work turns hit it. The failure it exists for (opencode's runaway loop) has better signatures: consecutive identical tool calls, or no new bytes produced.
- **And the attended case already has a circuit breaker**: Esc interrupts the running turn. The cap's only unique value is the *unattended* runaway — a session left running overnight, looping model calls with nobody watching.

## 6. Why it stopped us

Opacity, on three levels. The UI never surfaces `stop_reason` (no mention in `web/` outside specs) — a capped turn looks like an ordinary reply. The setting is hardcoded, not a setting. And the directive's language ("budget reached") leaks into the model's reply, so the first time a user meets the limit is when it cuts their work off and the model apologizes for a thing the user never configured. Combined with round 2's dead-air finding, the experience is: minutes of silent generation, then an unexplained stop.

## 7. Options, with verdicts

1. **Remove it.** Mechanically: delete the `model-wrap-up-on-tool-result` trigger, drop the `turn_max_steps` term from `model-on-tool-result`'s `when`, remove the field from `SessionConfig` and `server.py:1001`. Honest to the attended case — Esc is the circuit breaker, and no turn in either record naturally wanted more than 25 steps. **Verdict: a real fix, but it surrenders the one unattended guard; a runaway loop would burn model calls until the user comes back.** If chosen, pair it with option 4.
2. **Raise it to match `max_turns` (200).** One-line change in two files. The cap stops firing on real work entirely (nothing in either record passed 25) and survives as a distant backstop. **Verdict: the minimal real fix; the pathology guard stays, the work stoppage goes.**
3. **Make it a session setting** (driver param or the settings dialog), surfaced beside the model pick. **Verdict: fixes the opacity, not the unit; the budget still counts the wrong thing.**
4. **Replace the step count with a no-progress guard** — consecutive identical tool calls (same tool, same args), or a step that produces no new bytes. **Verdict: the correct fix — it guards the actual failure mode instead of a proxy, and never fires on genuine work. Kernel work in the session topology's trigger `when` clauses.**
5. **Whatever is chosen, the wrap-up should not spend a full prefill.** The graceful ending is worth keeping; a 225K-token prompt to say goodbye is not. A truncated wrap-up prompt (recent turns only) keeps the model's explanation at a fraction of the cost.

## 8. Recommendation

Option 2 now (raise to 200 — two lines, the stoppage ends today), option 4 as the follow-up sprint (the progress guard, at which point the step count can be deleted outright), and option 5 folded into whichever lands first. Option 1 alone is defensible but leaves the unattended case naked; if the Architect prefers full removal, do it together with 4 in one sprint so the runaway guard ships as the step count dies.
