# RESEARCH: the terms for a model's context and Substrate's history, and where the code uses the wrong ones

*2026-12-30, round 1. The Architect, 2026-12-30: "we've run into a huge, huge issue, which is now our number one priority. To resolve correctly from first principles using the correct language. Anywhere the code doesn't use the correct language. We must change it." This document defines the terms, from the code and the providers' own documents, and lists every place the code uses a wrong word or a number typed by hand. It decides nothing; the plan that changes the code is written from it.*

## How Substrate runs a model today

In the one way Substrate runs a model today, Substrate holds the whole conversation in its own record and starts a new call for every model turn: a command-line agent (`claude -p`, `codex exec`, `grok -p`) is started fresh per call by `CommandLineResponder.astream` (substrate, `src/substrate_language_models/command_line/responder.py`), and an Ollama model is sent one HTTP request per turn (`OllamaResponder`, substrate, `src/substrate_language_models/ollama/responder.py`). No provider holds a session. Each call's prompt is composed from Substrate's record (`PromptComposed`): a head (system context, guidance) and as much of the conversation history as fits. Substrate alone decides what fits and compacts what does not. The two other ways (a session rebuilt and passed in on each call; a session the provider holds) are planned in `../2026-12-25-provider-session-modes/RESEARCH-2026-12-25-provider-session-modes-r4.md` and are not this document's subject.

## The terms

1. **The model's context window.** The most tokens the model takes in one call. A fact of the provider, never set by Substrate. Claude reports it in each reply as `modelUsage.contextWindow` (Claude Opus 5.6: 1,000,000). Codex lists it per model as `max_context_window` (`codex debug models`). Grok Build lists it per model as `contextWindow` in its `session/new` reply (grok-4.7: 500000, from a choice of 256000 and 500000). Ollama reports it per model as `context_length` in `POST /api/show`.

2. **The context window Substrate holds for the model.** The number Substrate plans a session's history against. It must equal term 1. In the code it is `SessionConfig.driver_context_tokens` (`topologies/session/configuration.py:33`), set once when the session opens by `resolve_driver_context` (`topologies/session/model_drivers/context_window.py`), and it is replaced by `HistoryState.window` (`topologies/session/views/projections.py:80, 145-146`) once a reply reports term 1; `topologies/session/triggers/inputs.py:226` plans with `state.window or facts.config.driver_context_tokens`. Only Claude's replies report term 1 (substrate, `command_line/stream_parsers.py:127`). For Codex, Grok and Ollama, term 2 is whatever was set at session open for the whole session.

3. **Substrate's history budget.** The most tokens of conversation history Substrate puts into one composed prompt: term 2 × `driver_headroom_frac`, less the tokens of the prompt's head (`topologies/session/prompt_assembly/history_window.py`, `_room_for_history`). `driver_headroom_frac` is 0.6 (`configuration.py:46`).

4. **Substrate's compaction.** What Substrate does to history beyond its history budget: old tool outputs are cleared first, then the oldest turns are dropped; the current turn always stays (`history_window.py`, module docstring and `plan_window`).

5. **Ollama's run-time context length (`num_ctx`).** Ollama's documentation: "Context length is the maximum number of tokens that the model has access to in memory" (https://docs.ollama.com/context-length.md); `num_ctx` is "Context length size (number of tokens)", one of the "Runtime options that control text generation" (https://docs.ollama.com/api/chat.md). Ollama sets it by the machine's memory when nothing asks (under 24 GiB VRAM 4k, 24-48 GiB 32k, 48 GiB and up 256k). "Cloud models are set to their maximum context length by default"; no page says whether a `num_ctx` sent with a cloud call is honored or ignored. It is not term 1: for a local model it can be less than the most the model was built for.

6. **The most tokens a reply may hold (`num_predict`).** An Ollama option that caps the length of one reply. Not a context length.

Substrate's own compaction (term 4) is the only compaction in this way of running models. A provider's own compaction (Claude's auto-compact, Grok's `auto_compact_threshold_percent`) works on a session the provider holds, and every call here is a new session whose prompt Substrate has already fitted.

## Where the code uses a wrong word or a number typed by hand

Measured at `5c0c1669`, the commit on `main` on 2026-12-30.

### Numbers typed by hand where term 1 belongs

| Where | What it is | What it should be |
| --- | --- | --- |
| `topologies/session/model_drivers/context_window.py:58` `DEFAULT_CLI_CONTEXT_TOKENS = 100_000` | Term 2 for any command-line model whose list gives no window and whose user set none. Since card 731 (`5c0c1669`) this is every Claude session's term 2 until its first reply, because Claude's list gives no window. | Term 1, read from the provider. |
| `topologies/session/model_drivers/responders.py:26` `_CONTEXT_TOKENS_NOT_REPORTED = 32768` | Term 2 and term 5 for an Ollama model whose `/api/show` does not answer. | Term 1 from `/api/show`; a session whose term 1 cannot be read says so. |
| `topologies/session/model_drivers/responders.py:27` `_MOST_CONTEXT_TOKENS = 262144` | A cap on term 2 and term 5 for every Ollama model, below term 1 for models that report 1,048,576 or 2,097,152. | No cap below term 1. |
| substrate `src/substrate_language_models/ollama/responder.py:40` `num_ctx: int = 32768` | Term 5's default in the Ollama adapter. | Not set by a typed default. |
| substrate `ollama/responder.py:60` `self._max_tokens = num_ctx` | For a local Ollama model with no reply limit given, term 6 is set to term 5. | Term 6 and term 5 are different quantities. |
| `topologies/session/configuration.py:46` `driver_headroom_frac = 0.6` | The share of term 2 that term 3 may use. | To be stated by the Architect: the share is a decision, not a fact of the provider. |
| `topologies/session/model_drivers/context_window.py:61` `_DETERMINISTIC_CONTEXT_TOKENS = 4096` | Term 2 for the deterministic stand-in model used in tests. | The stand-in has no provider; this number is its own. |

### Names that call term 2 the model's window

- `driver_context_tokens`: 89 files at `5c0c1669`. It is term 2 but reads as term 1. It is a field of two recorded events, `SessionStarted` and `SessionWarning` (`topologies/session/events.py:37, 193`), so every session record on disk carries it; a rename is a change to the record's schema, and the four golden-master fixtures under `harness/fixtures/golden_master/` hold it.
- `driver_context_source` (`events.py:47`) and `ContextSource` (`context_window.py`): the source of term 2.
- `resolve_cli_context`, `resolve_driver_context` (`context_window.py`): they produce term 2.
- `driver_headroom_frac` (`configuration.py:46`, 6 files): the share of term 2 for term 3.
- `context_window` and `context_tokens` in substrate-ui: `build_and_review_runs/build.py`, `review.py`, `run_specification.py`, `start.py`; `model_drivers/__init__.py`, `cli_versions.py` (`VersionTree.context_windows`, `window_of`, which do hold term 1), `context_window.py`, `responders.py`, `response_execution.py` (`reported_window`, which holds term 1); `prompt_assembly/baseline.py`; `session_management/session_creation/from_manifest.py`; `views/projections.py` (`HistoryState.window`, term 2 once a reply reports term 1).
- In substrate: `command_line/stream_parsers.py:32, 127` (`context_window`, term 1); `model_capabilities.py:49` and `ollama/introspection.py:11` (`context_tokens()`, term 1 from `/api/show`); `ollama/responder.py:40, 61, 95` (`num_ctx`, term 5).

### Documents that used the wrong words

- `../2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md`, requirements CW1 to CW4: CW1 says "a session's context window is the model's largest" (term 1) for what the code sets as term 2; CW2 passes `--autocompact` to Claude and `model_auto_compact_token_limit` to Codex, a provider's own compaction, which does not apply to a one-call run.
- `process/sprints/sprint-731-codex-window-listed.md` and `sprint-732-window-per-call.md`, written on CW1 to CW4.

## What stands on `main` and in the worktree, 2026-12-30

- `5c0c1669` (card 731): term 2 for Codex and Grok is read from their lists (term 1); the typed table that gave Claude 1,000,000 is removed, so a Claude session's term 2 is 100,000 until its first reply reports 1,000,000.
- Card 732 was stopped while it ran; its edits to seven files are in the worktree, uncommitted: `topologies/session/build_and_review_runs/start.py`, `model_drivers/cli_catalog.py`, `cli_versions.py`, `context_window.py`, `driver.py`, `responders.py`, `session_management/session_creation/from_manifest.py`.
