# PLAN: the context window, read from the provider, and one rule for cutting the transcript

*2026-12-30, round 1. From `RESEARCH-2026-12-30-context-and-history-terms-r2.md`. The Architect, 2026-12-30: the first priority; the code must use the correct language wherever it does not; root out every overcomplication in this space. The files below were read whole at `957a843d` on `main`: `history_window.py`, `context_window.py`, `views/projections.py`, `triggers/inputs.py`, `configuration.py`, `cli_versions.py`, `driver.py`, and plan r4.*

## The original goal, kept

Plan r4's goal: "For each installed provider, the picker shows the models the provider offers on the day, with each model's reasoning levels and context window as the provider reports them." The models and levels are done (cards 726 to 730 and 733). The context window is this plan. Plan r4's CW1 to CW4 and cards 731 and 732 are replaced by it.

## How it works

The model has a context window. Substrate sends a transcript on every call. The model's reply shares the context window with the transcript inside the call. So:

**Substrate cuts the oldest part of the transcript until it fits in the context window less the maximum output tokens.**

Three names, used everywhere and nowhere else:

| Name | What it is | Where it comes from |
| --- | --- | --- |
| `context_window` | the most tokens the model works with in one call | the provider |
| `max_output_tokens` | the most tokens the model writes in one reply | the provider |
| `transcript` | what Substrate sends on a call | Substrate's record |

Ollama's request options `num_ctx` and `num_predict` are named only on the line that builds an Ollama request.

## What is overcomplicated, and what replaces it

Each item is a fact of the code read whole; each replacement keeps what the code does for the user and drops only the extra machinery.

1. **Two numbers for one fact.** `SessionConfig.driver_context_tokens` is set when a session opens; `HistoryState.window` replaces it once a reply reports a window (`projections.py:145-146`, `inputs.py:226`), and only Claude's replies do. Replaced by one `context_window`, read from the provider when the session opens, for every provider.
2. **A chain of seven sources.** `ContextSource` has `LIVE`, `CLI_SETTINGS`, `LISTED`, `CONFIG`, `DEFAULT`, `PROBED`, `FIXED`; `resolve_cli_context` tries Codex's own config file, then the list, then Substrate's config, then 100,000; `resolve_driver_context` adds a 60-second cache and a 4,096 for the test stand-in. Replaced by: the provider's list gives `context_window` (Codex `max_context_window`, Grok `contextWindow`, Ollama `/api/show` `context_length`, Claude the source found in step 1 below); the user may set a smaller one (`[driver.<name>].context_tokens`, kept, as the Architect asked for a way to set it); nothing else. No typed number. A provider whose window cannot be read gives a session that says so and does not open, the way an unread model list shows its reason (ML6).
3. **A fixed share in place of the rule.** `driver_headroom_frac = 0.6` (`configuration.py:46`) cuts at 60% of the window whatever the model writes. Replaced by the rule: `context_window - max_output_tokens`.
4. **A cap and two typed fallbacks for Ollama.** `_MOST_CONTEXT_TOKENS = 262144`, `_CONTEXT_TOKENS_NOT_REPORTED = 32768` (`responders.py:26-27`), and substrate's `num_ctx: int = 32768` default (`ollama/responder.py:40`). Replaced by `num_ctx = context_window` on every Ollama request.
5. **The reply limit set to the window.** substrate's `ollama/responder.py:60` sets `num_predict` to `num_ctx` for a local model. Replaced by `num_predict = max_output_tokens`.
6. **Three estimates of the counting error.** `history_scale` (`inputs.py:191-196`) takes `CLAUDE_FACTOR` for Claude, `first_call_scale` for command-line agents, and `measured_scale` (clamped 1.0 to 4.0) for Ollama. The correction is real (Substrate counts with its own tokenizer; the provider reports the true count), so it stays; it becomes one: the provider's reported prompt tokens over Substrate's count for the same prompt, from the last reply, 1.0 before the first.
7. **Clearing old tool outputs before dropping turns** (`_cleared_to_fit`, `KEEP_WHOLE_TOOL_OUTPUTS = 3`, and a clear down to half the room, `budget // 2`, `history_window.py:122-135`). Clearing old tool results first is the documented practice for agent transcripts (Anthropic, "Context editing", tool result clearing), so it stays, under the same rule: clear, then cut, until the transcript fits `context_window - max_output_tokens`. The `budget // 2` overshoot has no ground in the rule and goes.
8. **A provider's own compaction passed on a one-call run.** Plan r4 CW2 (`--autocompact`, `model_auto_compact_token_limit`). Never built; withdrawn: every call is new and Substrate has already fitted the transcript.

## The names that change

| Now | Becomes |
| --- | --- |
| `driver_context_tokens` (89 files; `SessionStarted`, `SessionWarning`) | `context_window` |
| `driver_context_source`, `ContextSource` | `context_window_source`, with the values `listed`, `reported` (Ollama `/api/show`), `user_setting` |
| `resolve_driver_context`, `resolve_cli_context` | `read_context_window` |
| `driver_headroom_frac` | removed; the rule uses `max_output_tokens` |
| `HistoryState.window` | removed; one `context_window` |
| `_room_for_history`, `budget` in `history_window.py` | `transcript_limit = context_window - max_output_tokens - head` |
| `plan_window`, `plan_history` | `cut_transcript` |

**Old records.** `SessionStarted` and `SessionWarning` on disk carry `driver_context_tokens`. The event reads either name (msgspec field rename with the old name accepted on decode) and writes `context_window`; the four golden-master fixtures are regenerated in the same card. No record on disk is rewritten.

## Step 1: the lookups, before any card

Each is a fact read from the provider; none is a decision.

1. `max_output_tokens` for each provider: Claude reports `maxOutputTokens` in each reply and on the models page; Codex and Grok Build, from their documentation or list; Ollama, from `/api/show` or its documentation, and Ollama's own default for `num_predict`.
2. Claude's `context_window` before the first call: the initialize reply carries none; plan r4 section 8 records `/context` in a one-call run ("Tokens: 18.2k / 1m") at no model cost. The lookup settles which documented source the code reads.


**Looked up, 2026-12-30.** What each program reports, and what each provider's own model page says:

| Provider | The program reports | The provider's page says |
| --- | --- | --- |
| Claude | `modelUsage.maxOutputTokens` in each reply (128,000 on Opus 5.6, `substrate/src/substrate_testing/harness_streams/claude.jsonl`); nothing before the first reply (the `initialize` reply and `/context` carry none) | the models overview lists each model's output limit |
| Codex | nothing: `codex debug models` carries `context_window`, `max_context_window`, `effective_context_window_percent` (95) and `truncation_policy` (the cap on a tool's output, 10,000), no output limit | gpt-6.3-astra: "1,050,000 context window", "Maximum input tokens: 922,000", "128,000 max output tokens" (developers.openai.com/api/docs/models/gpt-6.3-astra.md) |
| Grok Build | nothing: `session/new` `_meta` carries `contextWindows`, `contextWindow`, `totalContextTokens`, no output limit | grok-4.7: "Context window: 500,000 tokens"; no output limit stated (docs.x.ai/developers/models/grok-4.7.md) |
| Ollama | nothing in `/api/show` | `num_predict`: "Maximum number of tokens to predict when generating text. (Default: -1, infinite generation)" (docs.ollama.com/modelfile); the caller sets it |


**Settled from the lookups.** Every model API takes the reply limit from the caller (Anthropic `max_tokens`, OpenAI `max_output_tokens`, Ollama `num_predict`). No program reports its output limit when a session opens (Claude reports `maxOutputTokens` only in a reply), so Substrate sets `max_output_tokens`, as every caller of a model API does: 128,000, the limit Anthropic and OpenAI state for their current models (Opus 5.6, gpt-6.3-astra), and never more than half the `context_window`. Both numbers are read once, when the session opens, and recorded on `SessionStarted`. Ollama is sent the same number as `num_predict`.

## Step 2: the cards

Each card is one concept and at most two source files, writes its tests first, and follows `standards/python-form.md`.

| Card | Change | Files |
| --- | --- | --- |
| A | Withdraw: card 732's uncommitted edits in the worktree are discarded (written on CW1 to CW4); cards 731 and 732 marked superseded; plan r4 CW1 to CW4 marked replaced by this plan | `process/sprints/`, plan r4 |
| B | `read_context_window` and `max_output_tokens` from each provider's list or report; `ContextSource` reduced; the 100,000, the 4,096's typed role, and the 60-second cache gone (fixes `5c0c1669`'s Claude regression) | `context_window.py`, `cli_versions.py` |
| C | The rename `driver_context_tokens` to `context_window`, old name read on decode; golden masters regenerated | `events.py`, `configuration.py`, and the callers by mechanical rename |
| D | The rule: `cut_transcript` against `context_window - max_output_tokens`; `driver_headroom_frac`, `budget // 2` and `HistoryState.window` gone; one counting correction | `history_window.py`, `inputs.py` |
| E | Ollama: `num_ctx = context_window`, `num_predict = max_output_tokens`; cap and fallbacks gone | `responders.py`; substrate `ollama/responder.py` |

## When it is finished

1. No file outside the Ollama request line names `num_ctx`, `num_predict`, `driver_context_tokens`, `driver_headroom_frac` or `history budget`.
2. No number in the code stands for a model's context window or output limit.
3. A Claude session on Opus 5.6 cuts its transcript at 1,000,000 less Claude's reported `maxOutputTokens`, from its first turn.
4. An Ollama model reporting 2,097,152 is sent `num_ctx` 2,097,152.
5. Every test passes, and the picker shows each model's `context_window` beside its levels, which closes plan r4's goal.
