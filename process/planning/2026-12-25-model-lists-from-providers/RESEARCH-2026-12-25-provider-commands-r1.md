# RESEARCH: each provider's own commands, passed through

*2026-12-25. Round 1. Research before the plan: the model-list plan (`PLAN-2026-12-25-model-lists-from-providers-r2.md`) is redone from this once its open question is answered.*

**Input.** The Architect, 2026-12-25: Substrate must pass through all the commands each command-line program supports, per provider, "fully functional as if its a passthrough", Ollama included. Today `/think` is translated to each provider's effort setting; the rest of a provider's commands should reach it as they are. The Architect named this a big change, calling for wider scope and closer scrutiny.

Every fact below was measured on this machine on 2026-12-25, or is quoted from a named source.

## 1. What Substrate does today

- **Substrate's own commands.** `src/renderer/controller/input/slash_commands.ts` holds 17 commands of the app's own: `/exit`, `/model`, `/name`, `/guidance`, `/length`, `/tone`, `/handoff`, `/think`, `/dellm`, `/list`, `/interrupt`, `/language`, `/run`, `/fold` and `/unfold`, `/clear`, `/help`. The menu and `/help` list these only.
- **The one pass-through.** A line that starts `//` is sent as `/…` with `driver_command: true` (`slash_commands.ts:70`). The server accepts it only for a driver with `slash_commands=True` (`backend/sessions/routes_turn.py:_check_driver_command`), and only `CLAUDE` has that (`cli_catalog.py:23`). Codex, Cursor and Ollama refuse it with "This driver has no slash commands". No provider's commands appear in the menu.
- **One process per call.** `substrate/src/substrate_language_models/command_line/responder.py` (`CommandLineResponder.astream`) starts the provider's program for each model call, writes the prompt to its input, reads the reply and lets the process end. No provider process lives from one turn to the next.

## 2. What each provider exposes

| Provider | Where its commands are read | Count, this machine | What else the same channel gives |
| --- | --- | --- | --- |
| Claude Code 2.1.358 | The reply to the `initialize` control request: `claude -p --input-format stream-json --output-format stream-json --verbose`, sent `{"type":"control_request","request_id":"r1","request":{"subtype":"initialize"}}`; the `control_response` carries `commands`, each with `name`, `description`, `argumentHint`, `source` | 73, with this user's own settings loaded; the app runs Claude with `--setting-sources ""`, which loads fewer | `models` (15), `agents`, `available_output_styles`, `account`; the Agent SDK's `supportedModels()` and command list read the same reply (`@anthropic-ai/claude-agent-sdk` 0.3.195, `sdk.mjs`) |
| Codex | No method lists slash commands. The terminal's commands are the terminal's own; the app-server protocol (`codex app-server`, JSON-RPC over stdio; schema from `codex app-server generate-json-schema`) exposes the actions behind them | 199 methods, among them `model/list`, `review/start`, `thread/compact/start`, `skills/list`, `plugin/list`, `mcpServerStatus/list`, `config/read`, `experimentalFeature/list` | The app server is marked `[experimental]` in `codex app-server --help` |
| Grok Build 2.0.25 | The Agent Client Protocol over `grok agent stdio`: after `initialize` and `session/new`, a `session/update` of kind `available_commands_update` lists the commands, each with `name`, `description`, `input` | 48 (`compact`, `context`, `memory`, `hooks-*`, `plugins`, `session-info`, `resume-claude`, `resume-codex`, …) | `session/new` returns `models` (current `grok-4.7`) and `modes` (Agent, Plan, Ask); agent capabilities include `loadSession`, `list`, `resume`, `close` |
| Ollama 0.40.19 | No list. The commands (`/set`, `/show`, `/load`, `/save`, `/clear`, `/think`, `/bye`, `/?`) are part of the `ollama run` program, found in its binary's strings; the server's HTTP API has none. Each one sets a field of the API call: options, `system`, `think`, `format`, the model, the message history | — | The full list and what each sets is read from Ollama's source (`cmd/interactive.go`) at tag `v0.40.19` before any card is written |

## 3. What a full pass-through needs

1. **A provider process that lives for the session.** Commands such as `/compact`, `/context`, `/memory` and Codex's review act on the provider's own session. With one process per call (section 1) there is no session for them to act on. Each provider is then run through the channel in section 2: Claude's stream-json control protocol, Codex's app server, Grok Build's Agent Client Protocol. This changes `CommandLineResponder` in the substrate core, not only the app.
2. **The menu lists the provider's commands** beside Substrate's own, read from the provider when the session opens, and names whose they are.
3. **Ollama's commands are Substrate's to carry out**, since Ollama's server has none: each sets the field of the API call that `ollama run` would set.
4. **Substrate's own commands that overlap** a provider's (`/model`, `/clear`, `/think` and effort, `/exit`) need one rule for which one a typed name reaches.

## 4. The question only the Architect can answer

**Who keeps the conversation.** Today Substrate keeps it: the record is the conversation, and each call sends the provider what the record holds. A provider's `/compact` or `/clear` changes the provider's own session. If the provider's session lives across turns (3.1), it holds a second copy of the conversation, and after `/compact` the provider's copy and Substrate's record differ. Either the provider's session is the conversation and Substrate records what it does, or Substrate's record stays the conversation and a provider's commands that rewrite history are not passed through. The plan cannot be written until this is decided.

## 5. Not yet verified

- Which of Claude's commands work in `-p` stream-json mode; the `initialize` reply lists them without saying.
- Whether Codex's app server accepts a ChatGPT-plan login as `codex exec` does.
- Ollama's full command list, from its source at `v0.40.19`.
- The commands Claude lists when run with the app's own flags (`--setting-sources ""`, `--strict-mcp-config`).
