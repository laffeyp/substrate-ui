# PLAN: the model picker lists what each provider offers today

*2026-12-25. Round 1. Written to the method of `PAPER-2026-12-18-adding-a-feature-to-existing-software.md` (workspace `docs/writing-and-refactoring-code-with-language-models-2026-12-18/`): the requirements first, then the skeleton and its table, then the refactor, the cards and the removal.*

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
| Claude | no list command | `claude --help`: "Use an alias for the latest model (e.g. 'fable', 'opus', or 'sonnet') or a model's full name" |

**Grok Build is the Cursor program under a new name.** `grok models` prints "You are logged in with cursor.com", `grok` has a `generate-rule` command that makes "a new Cursor rule", and `cursor-agent --list-models` now fails with "Authentication required". Its one-turn mode is `grok -p <prompt>` with `--output-format stream-json`, `-m <model>` and `--reasoning-effort <level>`.

## 2. Step 1: the requirements

substrate-ui has no product or technical specification of its own beyond the design spec, so the requirements are numbered here, `ML1` on.

| Requirement | Change | Text |
| --- | --- | --- |
| ML1 | Added | For a provider whose program lists its models, the picker shows that list, read from the program, in the program's order, with the program's default marked. |
| ML2 | Added | A model the program hides (`visibility: hide` in Codex's list) is not shown. |
| ML3 | Added | For Claude, which has no list command, the picker shows the aliases `fable`, `opus` and `sonnet`, and a session runs with `--model <alias>`, so it always gets the newest model of that kind. |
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
| `cli_catalog.CLAUDE` | `versions` becomes three families with one pin each, the alias: `("--model", "opus")`, `("--model", "sonnet")`, `("--model", "fable")` | ML3, ML7 |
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
| M3 | `cli_catalog.py`, its test | ML3, ML4, ML7: `GROK` for `CURSOR_AGENT`; `CODEX` lists; `CLAUDE` aliases | `KNOWN_CLI_ADAPTERS` is `claude`, `codex`, `grok`; no pin names `claude-3-opus` |
| M4 | every other file naming `cursor-agent`: `responders.py`, `driver.py`, `backend/drivers/login.py`, `ansi_terminal.ts`, `SignInTerminal.tsx`, `harness/shakeout/packaged_app_smoke.ts`, `README.md`, `WORKING_AGREEMENT.md`, and their tests | ML4 | `git grep cursor-agent` outside `process/`, `runs/`, `captures/` and `_deprecated/` finds nothing |
| M5 | `cli_versions.py` (`ListStore`, `probe`), its test | ML6 | With the list command failing, `probe` gives the last list from disk; with no file, an empty tree and its reason |
| M6 | `context_window.py`, its test | ML5 | A Codex model in the list gets the list's window, `source=documented` no longer |

**The observation check, after M6.** On this machine: the app open from the branch shows Opus, Sonnet and Fable under Claude, `gpt-6.3-astra` first under Codex, and Grok Build with `grok-4.7` lit as its default; a session on each opens and answers one message. Grok's `stream-json` is read by the parser written for Cursor's; if its frames differ, that is found here, with a recorded run as the fixture, and fixed in a card of its own.

## 6. Step 5: the removal

M3 removes the typed lists (ML7). `DOCUMENTED_CONTEXT_WINDOWS` keeps its Claude rows, which the aliases still resolve through once a session reports its model; its OpenAI rows go when M6 shows every listed Codex model carries `context_window`. `parse_cursor_agent_list_models` and `_cursor_agent_effort` go in M2 and M4.

## 7. Open questions

1. **Grok's stream.** Whether `grok -p --output-format stream-json` writes the frames `cursor-stream-json` reads. Settled by the recorded run in the observation check, not by guess.
2. **Claude's Haiku.** `claude --help` names `fable`, `opus` and `sonnet` as aliases. Whether `haiku` is one is checked with one `claude -p --model haiku` call before M3; if it is, it is a fourth family.
3. **How often to read the lists.** Today's 300 seconds stays; a provider's new model shows within five minutes of the picker opening.
