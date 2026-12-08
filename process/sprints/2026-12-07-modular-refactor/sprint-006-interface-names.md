---
id: 6
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 6 — the moved modules' interface names lose their underscore

## scope

A name another module calls is part of its module's interface, and a leading underscore says it is not. Rename every interface name of the ten modules already moved out of `server.py`, by the table below, everywhere the name appears in code: definitions, calls, imports, `monkeypatch` targets, the Python strings in `harness/file_service_parity.ts`, the baselines, and the comments and test strings that name it. A name only its own module and tests use keeps its underscore. Nothing else changes.

## prerequisites

- 5 (`daemon/workspace/`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- each file a rename reaches, before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. Every Python tool runs through `uv run --project ../substrate`.

## the names

| Module | Old name | New name |
|---|---|---|
| `daemon/trace.py` | `_api_area` | `api_area` |
| | `_fault_where` | `fault_where` |
| | `_install_fault_hooks` | `install_fault_hooks` |
| | `_site` | `call_site` |
| `daemon/paths.py` | `_runs_dir` | `runs_dir` |
| | `_sessions_base` | `sessions_base` |
| | `_sessions_dir_root` | `sessions_dir_root` |
| | `_bench_results` | `bench_results` |
| `daemon/record_io.py` | `_RECORD_IO_ERRORS` | `RECORD_IO_ERRORS` |
| | `_tail_seq` | `tail_seq` |
| | `_builtins` | `to_builtins` |
| `daemon/text_forms.py` | `_decode_any` | `decode_any` |
| | `_decode_as` | `decode_as` |
| | `_encode_as` | `encode_as` |
| | `_written_encoding` | `written_encoding` |
| | `_line_endings` | `line_endings` |
| `daemon/waits.py` | `_readable_within` | `readable_within` |
| `daemon/workspace/target.py` | `_resolve_workspace_arg` | `resolve_workspace_arg` |
| | `_workspace_target` | `workspace_target` |
| `daemon/workspace/listing.py` | `_workspace_list` | `workspace_list` |
| | `_workspace_files` | `workspace_files` |
| | `_workspace_find_names` | `workspace_find_names` |
| `daemon/workspace/git.py` | `_workspace_diff` | `workspace_diff` |
| | `_workspace_hunks` | `workspace_hunks` |
| `daemon/workspace/search.py` | `_workspace_search` | `workspace_search` |
| | `_workspace_replace` | `workspace_replace` |
| | `_search_regex` | `search_regex` |
| | `_u16` | `utf16_index` |
| | `_buffers` | `body_buffers` |
| `daemon/workspace/read.py` | `_workspace_read` | `workspace_read` |
| | `_workspace_bytes` | `workspace_bytes` |
| | `_workspace_lines` | `workspace_lines` |
| | `_file_sha256` | `file_sha256` |

## how to rename

- One commit per module, in the table's order. Commit message: `<module path>: interface names without the underscore`.
- A rename is whole-word, in every tracked file under the repository except `process/`, `runs/` and `_deprecated/`: code, tests, the Python strings in `harness/file_service_parity.ts`, `scripts/complexity_baseline.json`, `scripts/dead_code_baseline.json`, `vulture_whitelist.py`, and any comment or docstring that names the old name. It includes the module-qualified form (`paths._sessions_base` becomes `paths.sessions_base`) and the name inside strings (`monkeypatch.setattr(paths, "_sessions_base", ...)`, a test's expected `"where": "_workspace_list"`).
- Before each rename, check that the new name does not already occur as a whole word in any file the rename touches. If it does, stop and report it.
- `SERVER_FAULTED.where` is the name of the deepest daemon function a fault passed through, so a renamed function appears under its new name there. A test that pins `where` changes with the rename.
- Change nothing but the names. Write no comments.

## signal contract

### Emits

- none new. `SERVER_FAULTED.where` and `RUN_FAULTED`'s function name carry the new names for renamed functions.

### Invariants

- The signal vocabulary is not modified.
- No old name in the table occurs as a whole word in a tracked file outside `process/`, `runs/` and `_deprecated/`.

## artifact contract

### Files modified

- the ten modules, `server.py`, the tests and harness strings that name a renamed name, and the baselines

### Content assertions

- For each old name in the table, `git grep -wn '<old name>' -- ':!process' ':!runs' ':!_deprecated'` prints nothing.

### Command exit codes

Run from the repository root; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`; keep its last line, the count to match at the end.
- Before each commit: `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports`, `uv run --project ../substrate python scripts/check_complexity.py` and `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0, and `uv run --project ../substrate python -m pytest <the tests the rename touched> -q -p no:cacheprovider` returns 0.
- After the last commit, `npm run test:py` returns 0 with the same counts as before the first, and `npm run test:file-parity` prints `file_service_parity: ok`.

## observation contract

- The Supervisor runs `npm run gates:electron` after the sprint. You do not.

## done criteria

Every name in the table has its new name everywhere, every command above returns its expected code, and the ten commits are on `origin/modular-refactor`.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and the files it touched; the test counts before and after; each command with its exit code and output tail; any new name that already occurred; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: 33 names, ten modules, ten commits.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract: no new tag; `where` values follow the renames.
- [x] Artifact contract is gradable by `git grep -w`.
- [x] Observation: `gates:electron`, run by the Supervisor.
- [ ] Two files, one concept: a rename reaches every file that names it. Logged as a hard rule 6 bypass in the hand-author log when the sprint closes.
