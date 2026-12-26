# PLAN: each provider's models and commands, read from the provider

*2026-12-25. Round 3. Round 2 (in `superseded/`) planned the model lists only. A review on 2026-12-25 checked it against the code, the installed programs and Codex's reference, and found 22 faults; each was checked again before this round, and each is applied here. This round adds the commands (`RESEARCH-2026-12-25-provider-commands-r2.md`), drops the on-disk list store no one asked for, and follows every step of `PAPER-2026-12-18-adding-a-feature-to-existing-software.md` (workspace `docs/writing-and-refactoring-code-with-language-models-2026-12-18/`).*

**Input.** The Architect, 2026-12-25: a session on `claude-3-opus` failed ("There's an issue with the selected model (claude-3-opus). It may not exist or you may not have access to it"); the picker lacks Opus 5.6; one provider is now Grok Build; the picker must pull each provider's models automatically; Claude offers a choice of models and that list "must be programatically exposed somewhre"; every command each program supports is to pass through, per provider, Ollama included.

**Rulings that bound the plan.** Substrate's record is the conversation: one provider process per model call, never a process that lives for the session. No list of models is typed by hand. No `@dataclass`.

**Goal.** For each installed provider, the picker shows the models the provider offers on the day, and the slash menu shows the provider's commands beside Substrate's own; a provider command typed in a session reaches the provider in a call of its own and its output is recorded.

## 1. What exists today

Measured in `worktrees/pass6/substrate-ui` at `5259fab4` (code unchanged since `2a221a9b`).

- **Typed models.** `topologies/session/model_drivers/cli_catalog.py` types 20 models for `claude` (8 Opus, `claude-3-opus` among them; 7 Sonnet; 3 Haiku; 2 Fable), 8 for `codex`, 5 for `cursor-agent`, and each driver's reasoning levels (Codex: `minimal`, `low`, `medium`, `high`, `xhigh`).
- **One live list.** `cli_versions.py` runs a driver's `list_command` and keeps the answer 300 seconds (`_VERSION_CACHE_TTL_S`); on failure it falls back to the typed catalog (`_curated_tree`). Only `cursor-agent` has a list command and a parser.
- **Ollama is live.** `roster.py` reads `GET /api/tags` on each `agent_models` call.
- **Typed context windows.** `context_window.py` types 23 Claude and 10 OpenAI ids (`DOCUMENTED_CONTEXT_WINDOWS`). It lacks `claude-opus-5-6`, `claude-sonnet-5-6`, `claude-fable-5-2` and `claude-haiku-4-5-20251001`, which fall to `DEFAULT_CLI_CONTEXT_TOKENS = 100_000`.
- **Reasoning levels per driver.** `OllamaProbe.reasoning` (`ollama_probe.py:96-98`) returns the driver's typed tuple for a driver; `roster.agent_models` sends it as `reasoning_levels[driver]`; `/think` (`slash_commands.ts:113-116`) offers it.
- **An empty list vanishes.** `roster.py:75` keeps a driver's tree only `if tree.families`.
- **Commands.** `slash_commands.ts` holds Substrate's 17 commands. A `//name` line is sent as `/name` with `driver_command: true` (`slash_commands.ts:70-71`); `routes_turn.py:_check_driver_command` accepts it only for a driver with `slash_commands=True`, which only `CLAUDE` has. The menu lists none of a provider's commands.
- **One process per call.** `substrate/src/substrate_language_models/command_line/responder.py`, `CommandLineResponder.astream`, starts the program per call and writes the prompt to its standard input (`_call`, lines 101-105).
- **No requirement markers.** No test in the repository carries a requirement marker.

What each program reports, run 2026-12-25:

| Provider | Models | Commands |
| --- | --- | --- |
| Claude Code 2.1.358 | The reply to `initialize`: `claude -p --input-format stream-json --output-format stream-json --verbose`, given `{"type":"control_request","request_id":"r1","request":{"subtype":"initialize"}}` and a newline on its input, writes one `control_response` line whose `response.response.models` holds 15 entries and exits. First `default` ("Default (recommended)", `claude-opus-5-6`), then `opus` (Opus 5.6), `fable` (Fable 5.2), `sonnet` (Sonnet 5.6), `haiku` (Haiku 5.5); then 10 marked `overflow`: Opus 5.5, Sonnet 5.5, Fable 5.1, Haiku 4.5 (`claude-haiku-4-5-20251001`), Sonnet 5, Opus 5, Fable 5, Opus 4.8, Opus 4.7, Opus 4.6. Haiku 4.5 carries no effort levels; Opus 4.6 carries `low`, `medium`, `high`, `max`. No entry carries a context window. | The same reply's `commands`: 55 with the app's flags (`--setting-sources ""`, `--strict-mcp-config`), each with `name`, `description`, `argumentHint`, `source` |
| Codex 0.177.4 | `codex debug models`: 13, 9 with `visibility: list`; `priority` 1 is `gpt-6.3-astra`; no default flag; each with `context_window` (272,000 for the GPT-6 models), `max_context_window` (872,000), `default_reasoning_level`, `supported_reasoning_levels` (`low` to `xhigh`, `max`, `ultra`; `persistent` on `gpt-6.3-astra`) | No program lists them; the reference lists 61 (research section 2.1) |
| Grok Build 2.0.25 | `grok models`: "Default model: grok-4.7", a `- default` line, `* grok-4.7 (default)`, `grok-4.6`, `composer-2.5`, `claude-opus-5-6`, … | 48 in the Agent Client Protocol's `available_commands_update` (research section 2) |
| Ollama 0.40.19 | `GET /api/tags`, as today | None on the server; `ollama run`'s own |

Grok Build signs in through cursor.com (`grok models`: "You are logged in with cursor.com"); `cursor-agent` stays installed (`~/.local/share/cursor-agent/versions/`) but signed out ("Authentication required"). Grok Build's one-call mode is `grok -p` (`--single`), with `-m`, `--reasoning-effort` and `--output-format stream-json`; its sign-in commands are `login`, `logout` and `whoami`.

**Context windows and auto-compaction.** Providers now start a session below the model's largest window and leave the user to raise it (the Architect, 2026-12-25: Claude's auto-compact window had fallen to about 400k on Opus 5.5 and was reset to 1m with `/autocompact`). What each provider lets a caller set, from its own docs, read 2026-12-25:

| Provider | Largest window | What a call can set | Source |
| --- | --- | --- | --- |
| Claude | 1M on Fable, Sonnet 5 and later, Haiku 5.5, Opus 4.7 and later; Opus 4.6 and Sonnet 4.6 only through the `[1m]` suffix, by plan. The program reports it before any model call: `/context` in a one-call run printed "Model: claude-opus-5-6, Tokens: 18.2k / 1m", and `/autocompact` printed "Auto-compact window for Opus 5.6: auto (400k tokens)", both at cost 0 and 0 output tokens; each reply's `modelUsage.contextWindow` reports it again | `--autocompact <tokens>`, which "overrides a window set in any settings scope"; Claude "caps it at the model's context window". Without it, `auto` picks "a window tuned for your model", below the largest | code.claude.com/docs/en/model-config.md, "Set the auto-compact window"; `claude --help` |
| Codex | `max_context_window` in `codex debug models` (872,000 for GPT-6); default `context_window` 272,000 | `-c model_context_window=<n>` and `-c model_auto_compact_token_limit=<n>` | learn.chatgpt.com/docs/config-file/config-reference.md |
| Ollama | the model's reported length | `num_ctx`, which Substrate sets on every call (`responders._context_tokens_to_ask_for`, capped by Substrate at 262,144) | `responders.py:26-27, 65-70` |
| Grok Build | reported by the program: `/session-info` in a one-call run printed "Model: grok-4.7 … Context: 0 / 500000 tokens" with no model call | nothing per call; `auto_compact_threshold_percent` (default 85) only in the user's `~/.grok/config.toml`; a workspace's `.grok/config.toml` "only contributes `[mcp_servers]`, `[plugins]`, and `[permission]`"; `context_window` only for a custom `[model.<id>]` | docs.grok.com/build/settings/reference.md |

## 2. Step 1: the requirements

substrate-ui has no product or technical specification beyond the design spec; the requirements are numbered here and this table is the change list every later check reads.

| Id | Change | Text |
| --- | --- | --- |
| ML1 | Added | For each provider, the picker shows the models the program reports (section 1's table), in the program's order. Claude's and Grok Build's default is the one the program names; Codex's is the listed model with the lowest `priority`. |
| ML2 | Added | A model Codex marks `visibility: hide` is not shown. |
| ML3 | Added | A session runs a Claude model with `--model <value>`, the entry's `value` from the `initialize` reply. |
| ML4 | Changed | Was: the third driver is `cursor-agent`. Now: it is Grok Build (`grok`), run as `grok -p`, models from the `session/new` reply of `grok agent stdio` (section 9), signed-in check `grok whoami`. |
| ML5 | Added | A model's reasoning levels and context window come from the program's list where the list carries them (Codex: `supported_reasoning_levels`, `context_window`; Claude: `supportedEffortLevels`), and `/think` offers the picked model's levels. |
| ML6 | Changed | Was: a failed list shows the typed catalog. Now: the picker shows the provider with no models and the reason the list could not be read. |
| ML7 | Removed | The typed model lists and typed reasoning levels of `claude`, `codex` and `cursor-agent`. |
| CW1 | Added | A session's context window is the model's largest unless the user's `[driver.<name>].context_tokens` (`~/.substrate/config.toml`) sets a smaller one. Substrate budgets each prompt against it. |
| CW2 | Added | Each call passes that window to the provider where the provider takes it: Claude `--autocompact <n>`; Codex `-c model_context_window=<n>` and `-c model_auto_compact_token_limit=<n>`; Ollama `num_ctx`. |
| CW3 | Changed | Was: Substrate caps Ollama's `num_ctx` at 262,144 and assumes 32,768 when a model reports nothing. Now: `num_ctx` is the `context_length` the model's `/api/show` reports, or the user's smaller setting; the cap and the assumed value go. |
| CW4 | Added | Grok Build takes no window per call. Substrate budgets against the window `/session-info` reports and leaves `~/.grok/config.toml`, the user's own file, untouched. |
| PC1 | Added | The slash menu lists, for the session's provider, the commands of section 10 marked supported, beside Substrate's own, each named as the provider's. |
| PC2 | Changed | Was: only Claude takes a `//` command. Now: Claude and Grok Build do. A `//` line goes to the provider as the prompt of a call of its own (`claude -p`, `grok -p`), and the call's `result` is recorded. Codex and Ollama take none (section 10). |
| PC3 | Added | A provider skill (`/<skill-name>`) is supported: Claude's skill names are the `initialize` reply's commands that are not built-ins in Claude's commands reference; Grok Build's are its `available_commands_update` entries that its "Modes and commands" page does not list. |
| PC4 | Added | A name both Substrate and the provider use (`/model`, `/think` and effort, `/clear`, `/exit`) reaches Substrate's own command. |

## 3. Step 2: the skeleton and its table

```python
# topologies/session/model_drivers/cli_versions.py
class VersionTree(Struct, frozen=True):
    families: tuple[ModelFamily, ...]
    default_family: str | None
    source: str
    default_pin_id: str | None | UnsetType = UNSET
    reasoning: dict[str, tuple[str, ...]] = {}
    context_windows: dict[str, int] = {}
    unread: str | None = None

def parse_claude_models(text: str) -> VersionTree | None: raise NotImplementedError
def parse_codex_models(text: str) -> VersionTree | None: raise NotImplementedError
def parse_grok_models(text: str) -> VersionTree | None: raise NotImplementedError
def _listed_tree(driver: Driver) -> VersionTree: raise NotImplementedError
def _grok_effort(command: list[str], level: str) -> list[str]: raise NotImplementedError

# topologies/session/model_drivers/driver.py
class Driver(Struct, frozen=True, kw_only=True):
    list_input: bytes = b""
    command_source: CommandSource | None = None

# topologies/session/model_drivers/provider_commands.py
class ProviderCommand(Struct, frozen=True):
    name: str
    description: str
    argument_hint: str
    offered: bool
    runs_as: tuple[str, ...]

def claude_commands(text: str) -> tuple[ProviderCommand, ...]: raise NotImplementedError
def grok_commands(text: str) -> tuple[ProviderCommand, ...]: raise NotImplementedError
CODEX_COMMANDS: tuple[ProviderCommand, ...]
OLLAMA_COMMANDS: tuple[ProviderCommand, ...]
```

| Class or function | Difference | Requirements |
| --- | --- | --- |
| `parse_claude_models`, `parse_codex_models`, `parse_grok_models` | New; entries in `_LIST_PARSERS` under `claude`, `codex`, `grok` | ML1, ML2, ML3, ML5 |
| `parse_cursor_agent_list_models`, its `_LIST_PARSERS` entry | Removed | ML4 |
| `_listed_tree` | Behavior: writes `driver.list_input` and closes the input; on failure returns an empty tree with `unread` set, never the catalog | ML1, ML6 |
| `_curated_tree` | Removed | ML6, ML7 |
| `VersionTree` | Gains `reasoning`, `context_windows`, `unread` | ML5, ML6 |
| `Driver` | Gains `list_input`, `command_source`; `versions`, `default_family`, `reasoning_levels` removed | ML3, PC1, ML7 |
| `CLAUDE` | `list_command` and `list_input` set (section 1); `versions` gone | ML1, ML3, ML7 |
| `CODEX` | `list_command=("codex", "debug", "models")`; `versions` gone | ML1, ML7 |
| `GROK` | New, for `CURSOR_AGENT`: `command=("grok", "-p", "--always-approve")`, `stream_flags=("--output-format", "stream-json")`, `list_command=("grok", "models")`, `login_command=("grok", "login")`, `logout_command=("grok", "logout")`, `status_command=("grok", "whoami")` | ML4 |
| `_grok_effort` | New, for `_cursor_agent_effort`: adds `--reasoning-effort <level>` | ML4 |
| `backend/drivers/login.py` `_IS_SIGNED_IN`, `_LOGIN_ENVIRONMENT` | Key `cursor-agent` becomes `grok` | ML4 |
| `OllamaProbe.reasoning` | Behavior: for a driver, the picked model's levels from its tree | ML5 |
| `roster.agent_models` | Behavior: keeps a tree with `unread` set | ML6 |
| `cli_versions._window_argv(name, tokens, command)` | New: adds CW2's flags for `claude` and `codex` | CW2 |
| `context_window.program_window(name, model) -> int \| None` | New: the window the program reports with no model call: Claude's `/context` ("Tokens: … / <window>"), Grok Build's `/session-info` ("Context: … / <window> tokens"), Codex's `max_context_window` from its list; read once when a session opens | CW1, CW4, ML5 |
| `context_window.resolve_cli_context` | Behavior: the program's window, or the user's smaller setting; `DOCUMENTED_CONTEXT_WINDOWS` and its lookup removed | CW1, ML5 |
| `responders._context_tokens_to_ask_for` | Behavior: the model's reported `context_length`, or the user's smaller setting; `_MOST_CONTEXT_TOKENS` and `_CONTEXT_TOKENS_NOT_REPORTED` removed | CW3 |
| `provider_commands.py` | New: `ProviderCommand`, the two readers, the two tables | PC1, PC2, PC3 |
| `routes_turn._check_driver_command` | Behavior: accepts every driver and Ollama; routes by `runs_as` | PC2, PC4 |
| `slash_commands.ts`, `slash_menu.ts` | Behavior: the menu lists the provider's offered commands; `//` reaches them | PC1, PC4 |

**Changed values.** A Codex model's window moves from the typed 922,000 to the `max_context_window` its list reports (CW1). Codex's `/think` offers the `supported_reasoning_levels` its list reports, in place of the typed `minimal` to `xhigh`.

**`CODEX_COMMANDS` and `OLLAMA_COMMANDS` are typed.** No program lists them; each is typed from its source (Codex's reference, read 2026-12-25; Ollama's `cmd/interactive.go` at `v0.40.19`), names that source and its date, and its test fails when the installed program's version differs from the one it was typed from.

## 4. Step 3: the refactor

The intermediate skeleton drops the new classes and functions and keeps the old signatures; it equals today's code, so this step moves nothing. Before any line changes, a coverage run over the 20 test files below shows which changed lines no test runs; for each, a test is written that records what the code does now, marked with the requirement it falls under.

The 20 test files (`git grep -l -e cursor-agent -e cli_catalog -e DOCUMENTED_CONTEXT_WINDOWS -e KNOWN_CLI_ADAPTERS -- tests 'src/**/__tests__/**'`): `src/renderer/controller/__tests__/harness_tool_rows.spec.ts`, `src/renderer/views/__tests__/session_bar_line.spec.ts`, and under `tests/`: `backend/drivers/test_daemon_descriptor_bound.py`, `test_models_route.py`, `test_pty_routes.py`, `test_sign_in_table.py`; `backend/sessions/test_driver_slash_pass_through.py`, `test_server_agent_compat.py`; `backend/test_stream_frames.py`; `topologies/session/model_drivers/test_cli_reasoning_argv.py`, `test_context_window.py`, `test_driver_catalog.py`, `test_driver_effort_and_cache.py`, `test_harness_driver_profiles.py`, `test_harness_driver_streams.py`, `test_roster_discovery.py`, `test_roster_reasoning_levels.py`; `topologies/session/prompt_assembly/test_compaction_real_drivers.py`; `topologies/session/test_harness_calls_recorded.py`, `test_modules_import_alone.py`.

Each of these is marked with the requirements it tests (`@pytest.mark.requirement`, registered in `pyproject.toml`; a comment line `// requirement:` in a spec), so a program can derive each card's `tests_to_rewrite`.

## 5. Step 4: the cards

Each card writes its tests first and shows one failing for each requirement it serves, then writes the code, runs every test, and commits tests and code together; every commit leaves every test passing.

```yaml
- piece: cli_versions.py::parse_codex_models
  change: new
  serves: [ML1, ML2, ML5]
  behavior: [9 listed models from the 13 in a recorded fixture, priority order, gpt-6.3-astra the default, reasoning levels and max_context_window per model]
  tests: tests/topologies/session/model_drivers/test_list_parsers.py
- piece: cli_versions.py::parse_grok_models
  change: new
  serves: [ML1, ML4]
  behavior: [the "- default" line skipped, grok-4.7 the default, claude-opus-5-6 present]
- piece: cli_versions.py::parse_claude_models, driver.py::Driver.list_input, cli_versions.py::_listed_tree
  change: new, behavior
  serves: [ML1, ML3, ML5, ML6]
  behavior: [15 entries from the recorded initialize reply in its order, default first, value as the pin flag, Haiku 4.5 with no levels; a failed list gives an empty tree with unread set]
- piece: cli_catalog.py (CLAUDE, CODEX, GROK), login.py, cli_versions.py::_grok_effort, driver.py
  change: behavior, removed
  serves: [ML4, ML7]
  behavior: [KNOWN_CLI_ADAPTERS is claude, codex, grok; no driver types a model or a level; grok's sign-in check is whoami; effort adds --reasoning-effort]
  tests_to_rewrite: [the files above that name cursor-agent or the typed catalog]
  callers: [routes_turn.py, roster.py, ollama_probe.py, responders.py, login.py]
- piece: ollama_probe.py::OllamaProbe.reasoning, roster.py::agent_models, slash_commands.ts (think)
  change: behavior
  serves: [ML5, ML6]
- piece: context_window.py::resolve_cli_context
  change: behavior
  serves: [ML5]
  behavior: [a Codex model gets the max_context_window its recorded list fixture gives]
- piece: cli_versions.py::_window_argv, context_window.py::resolve_cli_context, responders.py::_context_tokens_to_ask_for
  change: new, behavior
  serves: [CW1, CW2, CW3, CW4]
  behavior: [a claude call carries --autocompact with the session's window; a codex call carries model_context_window and model_auto_compact_token_limit; an Ollama model reporting 1,000,000 is asked for 1,000,000; a user setting of 200000 wins where smaller; a grok call carries no window and ~/.grok/config.toml is not written]
- piece: provider_commands.py
  change: new
  serves: [PC1, PC2, PC3]
- piece: routes_turn.py::_check_driver_command, slash_commands.ts, slash_menu.ts
  change: behavior
  serves: [PC1, PC2, PC4]
```

M4's rename list, every file naming `cursor-agent` that is not history: `README.md`, `WORKING_AGREEMENT.md`, `backend/drivers/login.py`, `harness/fixtures/code/README-substrate-ui.md`, `harness/shakeout/packaged_app_smoke.ts`, `src/renderer/views/ansi_terminal.ts`, `src/renderer/views/transcript/SignInTerminal.tsx`, `cli_catalog.py`, `cli_versions.py`, and the tests above. `BLACKBOARD.md`, `KIT_DIARY.md` (append-only), the design sheets v12 and v13, `docs/design/docs/PLANNING-THROUGH-JIRA -2026-11-05-.md` and `gitleaks-baseline.json` keep the name as history.

**The observation check.** Each expected value is read from the provider at the time of the check, never written here. The app open from the branch shows, for each provider, the models its program lists at that moment, in that order, with the program's default lit; a session on each answers one message; `//` with one offered command of each provider records the provider's output; `/think` on a model offers the levels its provider reports for it; each call's argv carries, as its window, the largest window its provider reports for that model (Claude's `modelUsage.contextWindow`, Codex's `max_context_window`).

## 6. Step 5: the removal

Removed with their tests: `parse_cursor_agent_list_models`, `_cursor_agent_effort`, `_curated_tree`, `CURSOR_AGENT`, the `versions`, `default_family` and `reasoning_levels` fields of `Driver`, and `DOCUMENTED_CONTEXT_WINDOWS` with its 33 typed rows, which the programs' own reports replace.

## 7. When it is finished

1. The code matches the skeleton in section 3.
2. Every requirement in section 2 has a test, and every test passes.
3. No test names a requirement that section 2 does not hold.
4. No test for a requirement not in section 2 has a changed assertion.

## 8. The questions, settled 2026-12-25 before any card

Every question is answered before any card begins; one answer waits on the Grok account (item 1).

1. **Grok Build's prompt and stream.** `printf '...' | grok -p --output-format stream-json` reads the prompt from standard input: its second frame is the `user` message holding that text. Its first two frames carry the same keys as the Cursor stream substrate parses today (`src/substrate_testing/harness_streams/cursor.jsonl`): `system`/`init` with `apiKeySource`, `cwd`, `session_id`, `model`, `permissionMode`; then `user` with `message` and `session_id`. The run then stopped: "Error: Weekly usage limit reached. It resets in 3 days." A `/session-info` run, which calls no model, then gave an `assistant` frame (`message.content` of `text` parts) and a `result` frame (`subtype: success`, `result`, `session_id`), the shapes the Cursor fixture holds. The `thinking` and `tool_call` frames come only from a model reply; they are recorded from the first run the account allows and become the Grok fixture, and no Grok card begins before that recording.
2. **Grok Build's MCP servers.** Grok reads a workspace's `.cursor/mcp.json`: with that file in a folder, `grok mcp list` printed `substrate-probe: http://127.0.0.1:9/mcp (project, .cursor/mcp.json)`. `responders.write_mcp_config` and `McpStyle.CURSOR_WORKSPACE_FILE` stay as they are.
3. **`grok whoami` signed out.** With an empty home folder it prints "Not logged in" on both standard output and standard error and exits 0. `login.py`'s `_is_not_signed_out`, which looks for "Not logged in", reads it correctly; the `grok` key takes the same check.
4. **Whether reading Grok's commands writes a session.** It does: `session/new` wrote `~/.grok/agent-host/sessions/<id>/` (`meta.json`, `session.sqlite`). Grok's headless page says "Headless runs are saved as sessions", so every Grok call already leaves one; Substrate's record stays the conversation. The command list is read once when a Substrate session opens.
5. **Each provider's context window, before the first call.** Each program reports it with no model call: Claude's `/context` ("Tokens: 18.2k / 1m" on Opus 5.6) and `/autocompact` ("auto (400k tokens)"); Grok Build's `/session-info` ("Context: 0 / 500000 tokens" on grok-4.7); Codex's `max_context_window` in `codex debug models`. Claude's replies report it again in `modelUsage.contextWindow`, which `stream_parsers._claude_context_window` already reads. No typed table is needed.
6. **Which commands work in a one-call run.** Claude: the `initialize` reply of a `-p` session lists only commands that run there; it leaves out the terminal-only built-ins (`/login`, `/help`, `/theme`, `/resume`), which Claude's commands reference says "can't run in those sessions" (code.claude.com/docs/en/slash-commands.md). PC1 offers that list. Grok Build: not settled by its docs. `/context`, one of the 48 in `available_commands_update`, returned an empty `result` in a one-call run, while `/session-info` returned its text; each of the 48 is run once in a one-call run, and only those that return their output are offered. Codex: research section 2.1.

## 9. Asked of the programs, 2026-12-25

Each value the plan needs, asked of the installed program; none is typed.

| What | Asked how | What it returned | What the plan does with it |
| --- | --- | --- | --- |
| Grok Build's models, windows, efforts | `grok agent stdio`, `initialize` then `session/new` | `models.availableModels`: 60 entries, each with `modelId`, `name`, and in `_meta` `contextWindows` (grok-4.7: `[256000, 500000]`), `contextWindow` (500000), `reasoningEfforts` with the default marked (grok-4.7: `high`), `modelOptions` (Fast) | `parse_grok_models` reads this JSON, not the text of `grok models`; `list_command` is `("grok", "agent", "stdio")` with `list_input` the two requests |
| Grok Build's window in use | `/session-info` in a one-call run | "Context: 0 / 500000 tokens" | CW4 |
| Codex's window and auto-compact limit in use | `codex app-server`, `config/read` | `model_context_window` 1000000, `model_auto_compact_token_limit` 1000000 (the user's own `~/.codex/config.toml`), `model_reasoning_effort` medium | CW1: Codex's window is the value `config/read` returns where the user set one, else the list's `max_context_window` |
| Codex's models | `codex app-server`, `model/list` | the models with `supportedReasoningEfforts`, `hidden` | the same list as `codex debug models`; ML1 reads either |
| Codex's slash commands in a one-call run | `codex exec --json "/status"` | the model answered the text "/status" (14,068 input tokens, 57 output); Codex ran no command | confirms research 2.1: a Codex command goes through its own `codex` command or an app-server method; its table comes from Codex's reference, since Codex lists none |
| Ollama's windows | `POST /api/show` per model | `context_length` for every installed model, from 8,192 (llama3) to 2,097,152 (ripple-preview) | CW3 |
| Claude's window | `/context`, `/autocompact` in a one-call run | "Tokens: 18.2k / 1m"; "auto (400k tokens)" | CW1 |

Not yet asked: each of Claude's 55 and Grok Build's 48 commands, one at a time, in a one-call run. Some change the user's own accounts or settings (`/logout`, `/always-approve`, `/hooks-add`); those are run only in a home folder made for the test, and the rest in a scratch workspace. No card begins before every command has been run.

## 10. The supported commands

Substrate runs each provider one call at a time and keeps its own record as the conversation. A provider command is supported when the provider documents or shows it working in a one-call run, and it does its work within that call without changing the provider's own session or the user's own settings.

| Provider | Command | Supported | Evidence |
| --- | --- | --- | --- |
| Claude | `/context` | Yes: prints the model's window and token use | Run 2026-12-25, cost 0: "Model: claude-opus-5-6, Tokens: 18.2k / 1m" |
| Claude | `/mcp` (no argument) | Yes: prints server status | Reference: "In non-interactive mode (`-p`), `/mcp` with no argument prints a text summary of server status" |
| Claude | skills, `/<skill-name>` | Yes (PC3) | slash-commands reference: through `claude -p`, "Claude Code loads only the first skill, with the rest of the line as its arguments" |
| Claude | `/model`, `/effort` | No: Substrate's `/model` and `/think` set these per call | Reference marks both for `-p`; PC4 |
| Claude | `/autocompact` | No: Substrate sets the window per call with `--autocompact` (CW2); the command "saves the value to user settings" | Reference; run 2026-12-25 |
| Claude | `/config key=value` | No: sets the user's own Claude settings | Reference marks it for `-p` |
| Claude | `/rename` | No: names Claude's own session, which a one-call run discards | Reference marks it for `-p` |
| Claude | `/color`, `/fast`, `/reload-plugins`, `/import` | No: the prompt bar's color, a mode that lasts the one call, plugin reload, importing another tool's setup into the user's Claude | Reference marks each for `-p` |
| Grok Build | `/session-info` | Yes: prints the model and window | Run 2026-12-25, no model call: "Model: grok-4.7 … Context: 0 / 500000 tokens" |
| Grok Build | skills, `/<skill-name>` | Yes (PC3) | Modes and commands: "Any user-invocable skill can also appear as a slash command" |
| Grok Build | `/context` | No | Run 2026-12-25: empty `result` |
| Grok Build | `/goal`, `/flush`, `/memory`, `/dream` | Not yet decided: the page names them as the agent's own; `/flush`, `/memory` and `/dream` act on Grok's cross-session memory, and `/goal` works "across many rounds". Each is run once in a one-call run, under a home folder made for the run, before the Grok card | docs.grok.com/build/modes-and-commands.md |
| Codex | any slash command | No: `codex exec` passes it to the model as text | Run 2026-12-25: `/status` answered by the model, 14,068 input tokens |
| Ollama | any slash command | No: Ollama's server has none; `ollama run`'s commands set what Substrate already sets per call | Ollama's API |

