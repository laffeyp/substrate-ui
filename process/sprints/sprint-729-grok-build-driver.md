# Sprint 729 — The third driver is Grok Build; no driver types a model or a level

```yaml
---
id: 729
status: pending
phase: model lists from providers
pass_kind: functional
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (serves ML4, ML6, ML7)
---
```

## scope

Replace `CURSOR_AGENT` in `cli_catalog.py` with `GROK`: `name="grok"`, `command=("grok", "-p", "--always-approve")`, `stream_format` the Cursor stream format substrate already parses (Grok's `-p --output-format stream-json` frames carry the same keys: plan r4 section 8 item 1, and the recordings `process/planning/2026-12-25-model-lists-from-providers/evidence/grok-p-stream-json-reply-2026-12-29.jsonl` and `process/planning/2026-12-25-model-lists-from-providers/evidence/grok-p-stream-json-tool-call-2026-12-29.jsonl`), `stream_flags=("--output-format", "stream-json")`, `mcp_style=McpStyle.CURSOR_WORKSPACE_FILE` (Grok reads `.cursor/mcp.json`: section 8 item 2), `login_command=("grok", "login", "--device-auth")`, `logout_command=("grok", "logout")`, `status_command=("grok", "whoami")`, `list_command=("grok", "agent", "stdio")` with `list_input` card 727's two requests. `_cursor_agent_effort` becomes `_grok_effort`, which adds `--reasoning-effort <level>`. In `backend/drivers/login.py` the key `cursor-agent` becomes `grok` (its check reads "Not logged in": section 8 item 3). Remove `parse_cursor_agent_list_models`. Remove `Driver.versions`, `Driver.default_family`, `Driver.reasoning_levels` and every typed `ModelFamily`/`ModelPin` and level in `cli_catalog.py` (ML7). `_curated_tree` goes: a list that cannot be read gives `VersionTree(families=(), default_family=None, source="unread", unread=<the reason>)` (`VersionTree` gains `unread: str | None = None`; ML6). Rename `cursor-agent` to `grok` in every file of plan r4's ML4 rename list. The sprint-725 refusal check (`src/renderer/controller/record_view/sign_in_refusal.ts`) keeps cursor-agent's text and gains none for grok unless a real grok refusal is recorded.

Verifiable property: the tests below, red before and green after.

## prerequisites

- 728 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`, in full.
- `process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md`, in full.
- `topologies/session/model_drivers/cli_versions.py`, `driver.py`, `cli_catalog.py`, `roster.py`, `ollama_probe.py`, `context_window.py`; `backend/drivers/login.py`; the tests under `tests/topologies/session/model_drivers/` this card touches; `WORKING_AGREEMENT.md` (its canonical home registry).

## signal contract

### Emits

- Existing tags at the same points; no new tag.

### Invariants

- No tag outside the vocabulary; no model, level or window typed in code.

## artifact contract

### Files created or modified

- Named in the scope and the tests.

## tests

Red first: a test that `KNOWN_CLI_ADAPTERS` is `claude`, `codex`, `grok`; that no `Driver` has typed models or levels; that grok's sign-in check reads `grok whoami`'s "Not logged in"; that effort adds `--reasoning-effort`; that a failed list gives an empty tree with `unread` set. Rewrite the tests plan r4 section 4 lists that name `cursor-agent` or the typed catalog, each to the new driver, never by deleting what it checked. A stream test that substrate's parser reads the two Grok recordings: the reply text, the thinking, and one tool call with its result. `npx tsx harness/shakeout/cli_login_signals.ts` and `cli_login_on_refusal.ts` (with the stand-in renamed `grok`) pass.

## observation contract

- The supervisor opens the app from the branch after the card and checks the picker against the program's own answer at that moment.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests first: write the tests this card names, run them, and show each one failing (red) before any code changes; then the code; then every test in the files named passes (green).
- The repository's rules: no `@dataclass` (msgspec `Struct` or a plain class); no comments in code except the one description at the top of a file; no model list, model name, reasoning level or context window typed by hand in code (recorded fixtures in tests are evidence, not code).
- Commit nothing and push nothing; the supervisor grades and commits. Leave the work in the working tree and report: each file changed, each command run with its exit code and the tail of its output, and anything the card did not settle.
- Ask nothing; where the card is silent, decide on the grounds in `AGENTS.md` (resolve-and-record) and report the decision.

## command exit codes

- `uv run --project . python -m pytest <the test files this card names> -q`: 0.
- `uv run --project . ruff check <changed python files>` and `uv run --project . ruff format --check <changed python files>`: 0.
- `uv run --project . mypy topologies backend`: 0.

## done criteria

The requirements this card serves hold, each with a test that was red before the change.
