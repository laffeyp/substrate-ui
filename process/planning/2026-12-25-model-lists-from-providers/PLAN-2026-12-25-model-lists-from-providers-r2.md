# PLAN: the model picker lists what each provider offers today

*2026-12-25. Round 2: Claude's models are read from the `claude` program, as Codex's and Grok Build's are from theirs; round 1, which gave Claude three aliases in place of a list, is in `superseded/`. Written to the method of `PAPER-2026-12-18-adding-a-feature-to-existing-software.md` (workspace `docs/writing-and-refactoring-code-with-language-models-2026-12-18/`): the requirements first, then the skeleton and its table, then the refactor, the cards and the removal.*

**Input.** The Architect's report of 2026-12-25: a session on `claude-3-opus` failed with "There's an issue with the selected model (claude-3-opus). It may not exist or you may not have access to it", the picker does not show Opus 5.6, which has been released, and one of the providers is now Grok Build. The Architect asked that the picker pull the models each provider offers, automatically.

**Goal.** The picker shows, for each installed provider, the models that provider offers on the day the picker opens. No model name the provider has dropped can be picked, and a new model shows without a change to Substrate.

## 1. What exists today

Measured in `worktrees/pass6/substrate-ui` at `2a221a9b`.

- **The hand-typed catalog.** `topologies/session/model_drivers/cli_catalog.py` names three drivers, `claude`, `codex` and `cursor-agent`, and types every model of each: 20 for `claude` (Opus 5.5 down to `claude-3-opus`, Sonnet, Haiku, Fable 5.1), 8 for `codex` (GPT-6, GPT-5.6, GPT-5), 5 for `cursor-agent`. It has no Opus 5.6 and no GPT-6.1, 6.2 or 6.3.
- **The live list, for one driver.** `cli_versions.py` runs a driver's `list_command`, parses it, and keeps the answer 300 seconds (`_VERSION_CACHE_TTL_S`); when the command fails it falls back to the catalog (`_curated_tree`, `source="curated"`). Only `cursor-agent` has a list command and a parser (`parse_cursor_agent_list_models`).
- **Ollama is already live.** `roster.py` reads `GET /api/tags` from Ollama on every roster request.
- **Hand-typed facts beside the catalog.** `context_window.py` types the context window of 23 Claude and 10 OpenAI model ids (`DOCUMENTED_CONTEXT_WINDOWS`), and `cli_catalog.py` types each driver's reasoning levels.

What each provider's own program reports, run on this machine on 2026-12-25:

| Provider | The program's list | What it returned |
| --- | --- | --- |
| Codex | `codex debug models`: JSON, one object per model, with `slug`, `display_name`, `visibility` (`list` or `hide`), `priority`, `context_window`, `default_reasoning_level` and `supported_reasoning_levels` | 13 models, 9 with `visibility: list`, `gpt-6.3-astra` first |
| Grok Build | `grok models`: text, "Default model: …" then one model a line, `*` on the default | `grok-4.7` (default), `grok-4.6`, `composer-2.5`, `claude-opus-5-6`, `claude-opus-5-5`, `claude-opus-5`, `claude-opus-4-8`, `gemini-4-neon`, `gpt-6.2-sol`, … |
| Claude | the reply to the `initialize` control request: `claude -p --input-format stream-json --output-format stream-json --verbose`, sent `{"type":"control_request","request_id":"r1","request":{"subtype":"initialize"}}` on its input, answers a `control_response` whose `response.response.models` is the list. Each entry has `value` (the `--model` argument), `resolvedModel`, `displayName`, `description`, `supportsEffort`, `supportedEffortLevels`, and `overflow: true` on the older ones. This is the list the Claude Agent SDK's `supportedModels()` returns (code.claude.com/docs/en/agent-sdk/typescript.md; `sdk.mjs` of `@anthropic-ai/claude-agent-sdk` 0.3.195: `supportedModels(){return(await this.initialization).models}`). The request calls no model. | 15 models from Claude Code 2.1.358: `default` and `opus` (both `claude-opus-5-6`), `fable` (`claude-fable-5-2`), `sonnet` (`claude-sonnet-5-6`), `haiku` (`claude-haiku-5-5`), then 10 marked `overflow`, `claude-opus-5-5` down to `claude-opus-4-6` |

**Grok Build is the Cursor program under a new name.** `grok models` prints "You are logged in with cursor.com", `grok` has a `generate-rule` command that makes "a new Cursor rule", and `cursor-agent --list-models` now fails with "Authentication required". Its one-turn mode is `grok -p <prompt>` with `--output-format stream-json`, `-m <model>` and `--reasoning-effort <level>`.

## 2. Step 1: the requirements

substrate-ui has no product or technical specification of its own beyond the design spec, so the requirements are numbered here, `ML1` on.

| Requirement | Change | Text |
| --- | --- | --- |
| ML1 | Added | For a provider whose program lists its models, the picker shows that list, read from the program, in the program's order, with the program's default marked. |
| ML2 | Added | A model the program hides (`visibility: hide` in Codex's list) is not shown. |
| ML3 | Added | For Claude, the picker shows the models the `claude` program reports in its reply to `initialize`, in its order, with their display names; the ones marked `overflow` sit under the others, as older versions. A session runs with `--model <value>`. |
| ML4 | Changed | Was: the `cursor-agent` driver runs `cursor-agent -p`. Now: the driver is Grok Build and runs `grok -p`, with its models from `grok models`. |
| ML5 | Added | Where the program's list gives a model's context window or reasoning levels (Codex), those are used in place of typed tables. |
| ML6 | Changed | Was: when a list command fails, the picker shows the typed catalog. Now: it shows the last list the program gave on this machine, kept on disk; with none, it shows the provider with no models and says the list could not be read. |
| ML7 | Removed | The typed model lists of `claude`, `codex` and `cursor-agent` in `cli_catalog.py`. |

ML6 replaces the typed fallback because the typed list is what offered `claude-3-opus`. A list the program gave is out of date by at most the time since it was read; a typed one is out of date from the day it is typed.

## 3. Step 2: the skeleton and its table

| Class or function | Difference | Requirements |
| --- | --- | --- |
| `cli_versions.parse_codex_models(text) -> VersionTree \| None` | New: reads `codex debug models` JSON; drops `visibility: hide`; orders by `priority`; one family per model line (`gpt-6.3`, `gpt-6.2`, …) | ML1, ML2, ML5 |
| `cli_versions.parse_grok_models(text) -> VersionTree \| None` | New: reads `grok models` text; the default from `*` or "Default model:" | ML1, ML4 |
| `cli_versions.parse_cursor_agent_list_models` | Removed, with its entry in `_LIST_PARSERS` | ML4 |
| `cli_catalog.GROK` (a `Driver`) | New, in place of `CURSOR_AGENT`: `command=("grok", "-p", …)`, `list_command=("grok", "models")`, `stream_flags=("--output-format", "stream-json")`, its login, logout and status commands | ML4 |
| `cli_catalog.CODEX` | `list_command=("codex", "debug", "models")` added; `versions` emptied | ML1, ML7 |
| `cli_versions.parse_claude_models(text) -> VersionTree \| None` | New: reads the `control_response` line of the reply; one family per `displayName` line (Opus, Fable, Sonnet, Haiku), the entries without `overflow` first; each entry's effort levels kept | ML3, ML5 |
| `Driver.list_input: bytes` | New field: what a driver's list command is sent on its input; for Claude, the one `initialize` request and a newline. `_listed_tree` writes it and closes the input, so `claude` answers and exits | ML3 |
| `cli_catalog.CLAUDE` | `list_command=("claude", "-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose")`, `list_input` set; `versions` emptied | ML3, ML7 |
| `cli_versions.CliVersions.probe` | Behavior: on a failed list, the last list read from disk, not the catalog | ML6 |
| `cli_versions.ListStore` | New: writes each good list to `~/.substrate/model_lists/<driver>.json` and reads it back | ML6 |
| `VersionTree` | Gains `context_windows: dict[str, int]` and per-model reasoning levels, filled by `parse_codex_models` | ML5 |
| `context_window.resolve_cli_context` | Behavior: a context window from the driver's list comes before `DOCUMENTED_CONTEXT_WINDOWS` | ML5 |
| `cli_versions._cursor_agent_effort`, `_EFFORT_ARGV["cursor-agent"]` | Replaced by `_grok_effort`: `--reasoning-effort <level>` | ML4 |
| `responders.py`, `driver.py` (`McpStyle.CURSOR_WORKSPACE_FILE`), `backend/drivers/login.py`: every `"cursor-agent"` | Renamed to `"grok"` | ML4 |

Every class constructed here has a plain constructor or is a msgspec `Struct`, like the code around it; no `@dataclass`.

## 4. Step 3: the refactor, before any behavior changes

One pass, files only: nothing moves. The intermediate skeleton is today's, so step 3 has no work. The 19 test files that name `cursor-agent`, the catalog or the context table (`git grep` on 2026-12-25) are run first to record the baseline.

## 5. Step 4: the cards

Each card writes its tests first, shows at least one failing, then writes the code; the tests and code are committed together.

| Card | Files | Requirements | Check |
| --- | --- | --- | --- |
| M1 | `cli_versions.py`, its test | ML1, ML2, ML5: `parse_codex_models` | A fixture of `codex debug models` gives 9 models, `gpt-6.3-astra` first, no hidden one, each with its context window |
| M2 | `cli_versions.py`, its test | ML1, ML4: `parse_grok_models` | A fixture of `grok models` gives `grok-4.7` as the default and `claude-opus-5-6` among the models |
| M3a | `cli_versions.py`, `driver.py`, their tests | ML3: `parse_claude_models`, `list_input` | A fixture of the recorded `initialize` reply gives 15 models, Opus 5.6 first, the 10 `overflow` ones last, each with its effort levels |
| M3 | `cli_catalog.py`, its test | ML3, ML4, ML7: `GROK` for `CURSOR_AGENT`; `CODEX` and `CLAUDE` list | `KNOWN_CLI_ADAPTERS` is `claude`, `codex`, `grok`; no driver has typed models; no pin names `claude-3-opus` |
| M4 | every other file naming `cursor-agent`: `responders.py`, `driver.py`, `backend/drivers/login.py`, `ansi_terminal.ts`, `SignInTerminal.tsx`, `harness/shakeout/packaged_app_smoke.ts`, `README.md`, `WORKING_AGREEMENT.md`, and their tests | ML4 | `git grep cursor-agent` outside `process/`, `runs/`, `captures/` and `_deprecated/` finds nothing |
| M5 | `cli_versions.py` (`ListStore`, `probe`), its test | ML6 | With the list command failing, `probe` gives the last list from disk; with no file, an empty tree and its reason |
| M6 | `context_window.py`, its test | ML5 | A Codex model in the list gets the list's window, `source=documented` no longer |

**The observation check, after M6.** On this machine: the app open from the branch shows Opus 5.6, Fable 5.2, Sonnet 5.6 and Haiku 5.5 under Claude, with the older versions under them, `gpt-6.3-astra` first under Codex, and Grok Build with `grok-4.7` lit as its default; a session on each opens and answers one message. Grok's `stream-json` is read by the parser written for Cursor's; if its frames differ, that is found here, with a recorded run as the fixture, and fixed in a card of its own.

## 6. Step 5: the removal

M3 removes the typed lists (ML7). `DOCUMENTED_CONTEXT_WINDOWS` keeps its Claude rows, since Claude's list carries no context window; its OpenAI rows go when M6 shows every listed Codex model carries `context_window`. `parse_cursor_agent_list_models` and `_cursor_agent_effort` go in M2 and M4.

## 7. Open questions

1. **Grok's stream.** Whether `grok -p --output-format stream-json` writes the frames `cursor-stream-json` reads. Settled by the recorded run in the observation check, not by guess.
2. **How often to read the lists.** Today's 300 seconds stays; a provider's new model shows within five minutes of the picker opening.
