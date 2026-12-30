# The context window, the transcript and the cut: what they are, and where the code says otherwise

*2026-12-30, round 2. Supersedes round 1 (`superseded/RESEARCH-2026-12-30-context-and-history-terms-r1.md`), whose terms ("history budget", "the window Substrate holds", "room for the reply") were not real and could not carry a true account. The Architect, 2026-12-30: this is the first priority; the code must use the correct language wherever it does not.*

## How it works

Substrate runs a model one call at a time. It keeps the conversation in its own record and sends the model a transcript on every call. Each call is new; no provider keeps a session.

- **The context window** is the most tokens the model can work with in one call. It is a fact of the model, stated by the provider.
- **The transcript** is what Substrate sends: the head of the prompt (system context, guidance) and the conversation so far.
- **The maximum output tokens** is the most tokens the model writes in one reply. It is a fact of the model, stated by the provider.

A model writes its reply one token at a time, and to write each token it reads the whole transcript and every token of the reply written so far. The transcript and the reply therefore share the context window within the one call. Anthropic: the context window is "all the text a language model can reference when generating a response, including the response itself"; it "holds the conversation history plus the new output Claude generates"; and if generation reaches the limit it "stops with `stop_reason: "model_context_window_exceeded"`" (https://platform.claude.com/docs/en/build-with-claude/context-windows).

So the rule is one sentence: **Substrate cuts the oldest part of the transcript until it fits in the context window less the maximum output tokens.** Both numbers come from the provider. The cut is the only compaction in this way of running models.

Each provider's own names for these: Claude reports `contextWindow` and `maxOutputTokens` in each reply's `modelUsage`. Codex lists `max_context_window` per model (`codex debug models`). Grok Build lists `contextWindow` per model (`session/new` reply of `grok agent stdio`). Ollama reports `context_length` per model (`POST /api/show`); `num_ctx` and `num_predict` are only the names of Ollama's request options for the context length and the most tokens to generate.

## Where the code says otherwise

Measured at `5c0c1669` on `main`, in substrate-ui unless marked.

1. **A misleading name.** `driver_context_tokens` (`topologies/session/configuration.py:33`, 89 files) is the number Substrate cuts against. It is not always the context window, and its name does not say what it is. It is written into every session's `SessionStarted` and `SessionWarning` events (`topologies/session/events.py:37, 193`), so a new name changes the record's schema and the golden-master fixtures under `harness/fixtures/golden_master/`.
2. **Numbers typed by hand in place of the context window.** `DEFAULT_CLI_CONTEXT_TOKENS = 100_000` (`model_drivers/context_window.py:58`): used when no list or user setting gives a window; since card 731 (`5c0c1669`) every Claude session uses it until its first reply. `_CONTEXT_TOKENS_NOT_REPORTED = 32768` (`model_drivers/responders.py:26`): used when Ollama's `/api/show` does not answer. Substrate's Ollama adapter defaults `num_ctx` to 32768 (substrate, `ollama/responder.py:40`).
3. **A cap below the context window.** `_MOST_CONTEXT_TOKENS = 262144` (`model_drivers/responders.py:27`): an Ollama model that reports 1,048,576 or 2,097,152 is cut against 262,144.
4. **A cut at a fixed share instead of the rule.** The transcript is cut to `driver_context_tokens × 0.6` less the head (`prompt_assembly/history_window.py`, `_room_for_history`; `driver_headroom_frac = 0.6`, `configuration.py:46`). The rule cuts to the context window less the maximum output tokens; on a 1,000,000-token window the share leaves 400,000 tokens unused, far more than any reply.
5. **The number changes in the middle of a session for one provider only.** Once a reply reports the context window, the cut uses it (`views/projections.py:145-146`; `triggers/inputs.py:226`). Only Claude's replies report it (substrate, `command_line/stream_parsers.py:127`), so a Claude session cuts against one number on its first turn and another after.
6. **The maximum output tokens set to the context window.** For a local Ollama model with no output limit given, Substrate's Ollama adapter sets `num_predict` (most tokens to generate) equal to `num_ctx` (the context length) (substrate, `ollama/responder.py:60`).
7. **The maximum output tokens is not read.** Claude reports `maxOutputTokens` in every reply; nothing in the code reads it.
8. **Documents in the wrong words.** `../2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md` CW1 to CW4, and `process/sprints/sprint-731-codex-window-listed.md` and `sprint-732-window-per-call.md`, speak of "a session's context window" for the number in item 1, and CW2 passes a provider's own compaction setting (`--autocompact`, `model_auto_compact_token_limit`), which does nothing when every call is new.

## Where the work stands

- Card 731 is on `main` (`5c0c1669`): the cut number for Codex and Grok now comes from their lists; for Claude it is 100,000 until the first reply.
- Card 732 was stopped while it ran; its edits to seven files are uncommitted in the worktree: `topologies/session/build_and_review_runs/start.py`, `model_drivers/cli_catalog.py`, `cli_versions.py`, `context_window.py`, `driver.py`, `responders.py`, `session_management/session_creation/from_manifest.py`.
