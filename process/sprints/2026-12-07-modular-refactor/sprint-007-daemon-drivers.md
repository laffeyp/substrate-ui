---
id: 7
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 7 — `daemon/drivers/`: the model drivers

## scope

Move the code that builds and runs model drivers out of `server.py` into a package `daemon/drivers/` of five modules: the CLI catalog (`cli_adapters`), CLI model versions (`cli_versions`), building a session's responder (`resolver`), the model roster (`roster`), and CLI sign-in in a pty (`login`). Each name moves with its body and its comments; `server.py` imports back the names its own code uses. Then each module's interface names, the names another module calls, lose their leading underscore. The daemon behaves exactly as before.

## prerequisites

- 6 (the moved modules' interface names)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`.

## the rules of a move

- A name moves with its body, its name, its docstring and its comments unchanged, in the order it had in `server.py`, with the comment block directly above it.
- A new module starts with the two header lines every Python file here has, then a one-line docstring that names its job, then its imports (only what its own code uses), then the moved names. `daemon/drivers/__init__.py` holds the two header lines and `"""The model drivers: the CLI catalog and versions, a session's responder, the roster, CLI sign-in."""`.
- `App` stays in `server.py` for now, and these functions use it only in annotations. A module that names `App` imports it as `if TYPE_CHECKING: from server import App`, and nothing under `daemon/` imports `server.py` at run time.
- A name a test patches is called through its module everywhere, the new modules included: `server.py` calls `resolver._daemon_driver_resolver(...)` and `resolver._model_class(...)`; `resolver` calls `cli_versions._cli_command(...)`; `roster` calls `cli_versions._probe_cli_versions(...)`. Then one `monkeypatch.setattr(<module>, "<name>", ...)` reaches every caller. A patched name read only inside its own module (`_model_supports_thinking`, `_CLI_PTY_LINGER_S`, `_probe_cli_versions` inside `_cli_command`) needs no change there.
- Every other moved name `server.py` uses is imported by name. No re-export. A test that reached a moved name through `server` reaches it through its module, and its `monkeypatch.setattr(server, ...)` becomes `monkeypatch.setattr(<module>, ...)`.
- Inside the package: `cli_versions`, `resolver`, `roster` and `login` may import `cli_adapters`; `resolver` and `roster` may import `cli_versions`. `cli_adapters` imports none of them.
- A baselined function that moves (`scripts/complexity_baseline.json`, `scripts/dead_code_baseline.json`) has its entry moved to its new path in the same commit, and no total rises.
- **Write no comments.** A moved name carries its own comments unchanged, and you add none. The only text you write in code is a new module's one-line docstring and a `# noqa:` code where a check requires one. Nothing in code says where code came from, what moved, which sprint, or what you changed: that goes in the commit message.

## the five commits, in this order

1. **`daemon/drivers/cli_adapters.py`**: `KNOWN_CLI_ADAPTERS`, the catalog of CLI drivers. Also `daemon/drivers/__init__.py`. Tests: `test_cli_adapter_discovery_133.py`, `test_server_composition_111.py`, `test_pty_routes_characterization.py`, `test_driver_slash_pass_through_123.py`, `test_driver_profile_120.py`, `test_harness_drivers_129.py`, `test_daemon_descriptor_bound.py`. Commit: `daemon/drivers/cli_adapters.py: the CLI catalog, from server.py`.
2. **`daemon/drivers/cli_versions.py`**: `_resolve_pin`, `_VERSION_CACHE_TTL_S`, `_parse_cursor_agent_list_models`, `_probe_cli_versions`, `_cache_layout_refusal`, `_cli_command`. Tests: `test_cli_adapter_discovery_133.py`, `test_cli_driver_workspace_114.py`, `test_driver_profile_120.py`, `test_server.py`, `test_run_routes_182.py`, `test_old_tilde_workspace_159.py`, `test_reread_endpoints_characterization.py`, `test_app_cli_folder_115.py`. Commit: `daemon/drivers/cli_versions.py: CLI model versions and the argv build, from server.py`.
3. **`daemon/drivers/resolver.py`**: `_params_cache_key`, `_mcp_url`, `_owned_workspace`, `_mcp_flags`, `_write_mcp_config`, `_daemon_driver_resolver`, `_MODEL_CLASS_CACHE`, `_model_class`, `_model_supports_thinking`. Tests: `test_daemon_uses_standard_121.py`, `test_model_class_278_daemon.py`, `test_server_composition_111.py`, `test_server_session_driver_params.py`, `test_language_shift_route_172.py`, `test_driver_slash_pass_through_123.py`, `test_driver_profile_120.py`, `test_old_tilde_workspace_159.py`, `test_server_session_patch_guidance_161.py`, `test_server_session_patch.py`, `test_harness_drivers_129.py`, `test_server_piece_b_review_folds.py`, `test_app_cli_folder_115.py`. Commit: `daemon/drivers/resolver.py: a session's responder, from server.py`.
4. **`daemon/drivers/roster.py`**: `_agent_models`. Tests: `test_cli_adapter_discovery_133.py`. Commit: `daemon/drivers/roster.py: the model roster, from server.py`.
5. **`daemon/drivers/login.py`**: `_CLI_PTY_MAX_BUFFER`, `_cli_status`, `_cli_pty_start`, `_cli_pty_write`, `_CLI_PTY_LINGER_S`, `_cli_pty_forget_later`, `_cli_pty_close`. Tests: `test_pty_routes_characterization.py`, `test_server_security_boundary_110.py`, `test_daemon_descriptor_bound.py`. Commit: `daemon/drivers/login.py: CLI sign-in in a pty, from server.py`.

## the renames, after the five moves

One commit per module, in this order, renaming its interface names everywhere they appear: definitions, calls, imports, `monkeypatch` targets and the strings that name them, the module-qualified form (`resolver._daemon_driver_resolver` becomes `resolver.daemon_driver_resolver`), the baselines, and any comment or docstring that names the old name. Whole word, in every tracked file except under `process/`, `runs/` and `_deprecated/`. Before each rename, check that the new name does not already occur as a whole word in a file the rename touches; if it does, stop and report it. A test that pins a renamed function in `SERVER_FAULTED.where` changes with it. Commit message: `<module path>: interface names without the underscore`.

| Module | Old name | New name |
|---|---|---|
| `daemon/drivers/cli_versions.py` | `_cli_command` | `cli_command` |
| | `_probe_cli_versions` | `probe_cli_versions` |
| | `_cache_layout_refusal` | `cache_layout_refusal` |
| `daemon/drivers/resolver.py` | `_daemon_driver_resolver` | `daemon_driver_resolver` |
| | `_model_class` | `model_class` |
| | `_mcp_flags` | `mcp_flags` |
| | `_write_mcp_config` | `write_mcp_config` |
| `daemon/drivers/roster.py` | `_agent_models` | `agent_models` |
| `daemon/drivers/login.py` | `_cli_status` | `cli_status` |
| | `_cli_pty_start` | `cli_pty_start` |
| | `_cli_pty_write` | `cli_pty_write` |
| | `_cli_pty_close` | `cli_pty_close` |

A name only its own module and tests use (`_model_supports_thinking`, `_parse_cursor_agent_list_models`, `_CLI_PTY_LINGER_S`, `_params_cache_key`) keeps its underscore.

These test lists come from a search for `server.<name>` and the name as a string. Another test that reaches a moved name through `server` fails when the name leaves; fix it in the commit that moves the name. If a moved name uses a `server.py` name that is neither in this card's groups nor in a `daemon` module, stop and report it.

## signal contract

### Emits

- none new. The driver and sign-in routes write the same tags with the same payloads.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes its name, and `server.py` holds no copy of one.

## artifact contract

### Files created

- `daemon/drivers/__init__.py`, `cli_adapters.py`, `cli_versions.py`, `resolver.py`, `roster.py`, `login.py`

### Files modified

- `server.py`, the test files named above, and a baseline file when a baselined function moves

### Content assertions

- `grep -cE '^(KNOWN_CLI_ADAPTERS\b|def (_?daemon_driver_resolver|_?model_class|_?cli_command|_?probe_cli_versions|_?agent_models|_?cli_status|_?cli_pty_start)\b)' server.py` prints 0.
- For each old name in the renames table, `git grep -wn '<old name>' -- ':!process' ':!runs' ':!_deprecated'` prints nothing.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line, the count to match at the end.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate lint-imports` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

- The Supervisor runs `npm run gates:electron` after the batch. You do not.

## done criteria

The five modules hold their names, `server.py` imports back what it uses, every caller of a patched name goes through its module, the interface names have no underscore, every command above returns its expected code, and the nine commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`): every commit goes to GitHub as it is made. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit, never a rewrite of a pushed one.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: five named groups, five modules, five moves and four renames.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract: no new tag.
- [x] Artifact contract is gradable by grep and by the commands.
- [x] Observation: `gates:electron`, run by the Supervisor.
- [ ] Two files, one concept: each commit touches `server.py`, one new module and its tests. Logged as a hard rule 6 bypass in the hand-author log when the batch closes.
