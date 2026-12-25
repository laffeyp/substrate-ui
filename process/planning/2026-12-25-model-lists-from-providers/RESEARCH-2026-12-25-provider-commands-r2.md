# RESEARCH: each provider's own commands, passed through

*2026-12-25. Round 2: the Architect ruled out a provider process that lives for the session; section 3 is rewritten to the ruling, and round 1's section 4 is withdrawn. Round 1 is in `superseded/`. Research before the plan: the model-list plan (`PLAN-2026-12-25-model-lists-from-providers-r2.md`) is redone from this once its open question is answered.*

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

## 3. The Architect's ruling, and what a pass-through needs under it

**Ruling, 2026-12-25.** A provider does not run as a process that lives for the session. Substrate keeps one provider process per call (section 1), as it does today. The reason: Substrate's record is the conversation. Every call is built from the record, so every turn can be read and replayed and the model changed mid-session; a provider process that held its own copy of the conversation across turns would put the conversation outside the record. Round 1's proposal of a long-lived process, and the question of who keeps the conversation that followed from it, are withdrawn.

Under the ruling, a pass-through is a call:

1. **A provider's command is sent in a call of its own**, as `//` already does for Claude: the program is started, given the command where it reads its prompt, and its output recorded.
2. **The menu lists the provider's commands** beside Substrate's own, read from the provider when the session opens (section 2's channels, each asked once and the program left to end), and names whose they are.
3. **Ollama's commands are Substrate's to carry out**, since Ollama's server has none: each sets the field of the API call that `ollama run` would set.
4. **Substrate's own commands that overlap** a provider's (`/model`, `/clear`, `/think` and effort, `/exit`) need one rule for which one a typed name reaches.

## 4. Not yet verified

- Which of each provider's commands work in a one-call run: Claude's `-p`, Codex's `exec`, Grok Build's `-p`. A command that acts on the provider's own session has, in a one-call run, only that call's session to act on. Each command's result in a one-call run is recorded before it is offered.
- Whether Codex's app server accepts a ChatGPT-plan login as `codex exec` does.
- Ollama's full command list, from its source at `v0.40.19`.
- The commands Claude lists when run with the app's own flags (`--setting-sources ""`, `--strict-mcp-config`).
