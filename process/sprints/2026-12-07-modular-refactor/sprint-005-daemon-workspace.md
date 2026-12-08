---
id: 5
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 5 — `daemon/workspace/`: the workspace's files, git, search and reads

## scope

Move the code that works on a session's workspace folder out of `server.py` into a package `daemon/workspace/` of five modules: holding a path inside the workspace (`target`), listing and walking its files (`listing`), its git diff (`git`), search and replace (`search`), and reading a file whole, by bytes or by lines (`read`). Each name keeps its name, its body and its comments; `server.py` imports back the names its own code uses. The daemon behaves exactly as before.

## prerequisites

- 4 (the five leaf modules)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py`, `harness/file_service_parity.ts` (the three Python strings named below), and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`.

## the rules of a move

- A name moves with its body, its name, its docstring and its comments unchanged, in the order it had in `server.py`, together with the comment block directly above it.
- A new module starts with the two header lines every Python file here has (`# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`, `# Copyright (C) 2026 Peter Laffey`), then a one-line docstring that states its job, then its imports (only what its own code uses), then the moved names.
- `daemon/workspace/__init__.py` holds the two header lines and one docstring line: `"""A session's workspace folder: its files, its git diff, search and reads."""`.
- Inside the package a module imports another by name (`from daemon.workspace.target import _workspace_target`). `target` imports none of the others; `listing`, `git`, `search` and `read` may import `target`, and `search` may import `listing`. Nothing under `daemon/workspace/` imports `server.py`.
- `server.py` imports by name only the moved names its own code uses (`from daemon.workspace.listing import _workspace_list, ...`). No re-export.
- A name a test patches is read only inside its own new module, so the test patches that module: `monkeypatch.setattr(git, "_scratch_index", ...)`, `monkeypatch.setattr(search, "WORKSPACE_SEARCH_MAX_LINES", ...)`, `monkeypatch.setattr(listing, "WORKSPACE_FIND_MAX_FILES", ...)`, with `from daemon.workspace import git` and the like. A test that read a moved name through `server` imports it from its new module; a test that reads the counter `line_index_scans` reads `read.line_index_scans` (the module's global, which `_scan_lines` updates).

## the five commits, in this order

1. **`daemon/workspace/target.py`**: `_resolve_workspace_arg`, `WorkspaceEscapeError`, `_workspace_target`, `WRITE_TEMP_PREFIX` (holding a path inside the workspace). Also create `daemon/workspace/__init__.py`. Tests: `test_session_hunks_418.py`, `test_session_search_435.py`, `test_workspace_files_348.py`, `test_write_temp_hidden_467.py`. Commit: `daemon/workspace/target.py: holding a path inside the workspace, from server.py`.
2. **`daemon/workspace/listing.py`**: `_workspace_list`, `WORKSPACE_SKIP_NAMES`, `WORKSPACE_SKIP_DIRS`, `WORKSPACE_IGNORE_FILES`, `WORKSPACE_WALK_MAX_FILES`, `SearchQueryError`, `_glob_regex`, `_Glob`, `_ignore_rules`, `_ignored`, `_globs`, `_workspace_files`, `WORKSPACE_FIND_MAX_FILES`, `_name_regex`, `_workspace_find_names` (the listing, the walk with its ignore rules, the find by name). Tests: `test_file_routes_characterization.py`, `test_files_list_441.py`, `test_session_search_434.py`, `test_session_search_435.py`, `test_tree_find_437.py`, `test_workspace_files_348.py`, `test_write_temp_hidden_467.py`. Harness: in `PYTHON_PATTERNS`, `server.SearchQueryError` becomes `listing.SearchQueryError`, imported from `daemon.workspace`. Commit: `daemon/workspace/listing.py: the workspace's listing, walk and find, from server.py`.
3. **`daemon/workspace/git.py`**: `_git_out`, `_git_bytes`, `_REPO_SCAN_SKIP`, `_REPO_SCAN_DEPTH`, `_repositories_under`, `_repository_of`, `_workspace_diff`, `_diff_base`, `_scratch_index`, `_HUNK_HEADER`, `_workspace_hunks`, `_parse_hunks`, `_plain_utf8`, `_shown_text`, `_decoded_hunks` (the git diff and its hunks). Tests: `test_compare_one_file_474.py`, `test_diff_repositories_502.py`, `test_hunks_any_encoding_466.py`, `test_session_diff_412.py`, `test_session_hunks_418.py`. Harness: `PYTHON_DIFF` (`harness/file_service_parity.ts`, the array that starts `const PYTHON_DIFF = [`) imports `from daemon.workspace import git` in place of `import server`, and every `server.` becomes `git.` (`git.subprocess.run = ...` sets the same `subprocess.run` that `server.subprocess.run = ...` set). Commit: `daemon/workspace/git.py: the workspace's git diff and hunks, from server.py`.
4. **`daemon/workspace/search.py`**: `WORKSPACE_SEARCH_MAX_LINES`, `WORKSPACE_SEARCH_MAX_TEXT`, `_read_text`, `_search_regex`, `_u16`, `_lines`, `_workspace_search`, `WORKSPACE_SEARCH_MAX_NAMES`, `_name_matches`, `_expand_replacement`, `_replaced`, `_workspace_replace`, `_buffers` (search and replace). Tests: `test_no_size_limit_471.py`, `test_session_search_434.py`, `test_session_search_435.py`, `test_session_search_436.py`, `test_session_search_442.py`. Harness: `PYTHON_SEARCH` and `PYTHON_PATTERNS` import `from daemon.workspace import listing, search` in place of `import server`, and `server._workspace_search`, `server._workspace_replace`, `server._search_regex`, `server._u16` become `search.` names. Commit: `daemon/workspace/search.py: the workspace's search and replace, from server.py`.
5. **`daemon/workspace/read.py`**: `_file_sha256`, `WorkspaceConflictError`, `_workspace_read`, `WORKSPACE_BYTES_MAX`, `_workspace_bytes`, `LINES_STEP`, `LINES_MAX`, `LINE_PIECE`, `_LINE_BLOCK`, `_LINE_INDEXES`, `_LINE_INDEX_LOCK`, `_LINE_INDEX_KEEP`, `line_index_scans`, `_LineIndex`, `_aligned_find`, `_scan_lines`, `_line_index`, `_read_line`, `_whole_characters`, `_workspace_lines` (reading a file whole, by bytes, by lines). Tests: `test_file_bytes_463.py`, `test_file_encodings_462.py`, `test_file_lines_469.py`, `test_workspace_files_348.py`. Commit: `daemon/workspace/read.py: the workspace's file reads, from server.py`.

The lists of tests above come from a search for `server.<name>` and the name as a string. Any other test that reaches a moved name through `server` fails when the name leaves; fix it in the commit that moves the name, as the rules above say. If a moved name uses a `server.py` name that is not in this card's groups and not already in a `daemon` module, stop and report it.

## signal contract

### Emits

- none new. The file routes write the same tags with the same payloads.

### Consumes

- `server.py`, `harness/file_service_parity.ts`, the tests named above.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes its name, and `server.py` holds no copy of one.

## artifact contract

### Files created

- `daemon/workspace/__init__.py`, `target.py`, `listing.py`, `git.py`, `search.py`, `read.py`

### Files modified

- `server.py`, `harness/file_service_parity.ts`, and the test files named above

### Content assertions

- `grep -cE '^(def|class) (_workspace_target|_workspace_list|_workspace_files|_workspace_diff|_workspace_hunks|_workspace_search|_workspace_replace|_workspace_read|_workspace_bytes|_workspace_lines|_scan_lines|SearchQueryError|WorkspaceEscapeError|WorkspaceConflictError)\b' server.py` prints 0.
- `grep -c 'import server' harness/file_service_parity.ts` prints 0.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py` and `npm run test:file-parity`; keep each one's last lines: the counts to match at the end.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate lint-imports` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `uv run --project ../substrate python scripts/check_dead_code.py` return 0 (if `uvx vulture` cannot reach the package index, run it with `UV_OFFLINE=1`).
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After commit 3: `FILE_PARITY_ONLY=diff npm run test:file-parity` returns 0. After commit 4: `FILE_PARITY_ONLY=search npm run test:file-parity` returns 0.
- After the fifth commit: `npm run test:py` and `npm run test:file-parity` return 0 with the same counts as before the first.

## observation contract

- The Supervisor runs `npm run gates:electron` after the batch. You do not.

## done criteria

The five modules hold their names, `server.py` imports back what it uses, every test and harness string that reached a moved name reaches its module, every command above returns its expected code, and the five commits are on `modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work, records it, and pushes. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file. Do not push.
- Stage only the files of each commit by name. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. You may fold a fix into one of your own unpushed commits with `--fixup` and `rebase --autosquash`.
- **Write no comments.** A moved name carries its own comments unchanged, and you add none. The only text you write in code is a new module's one-line docstring naming its job, and a `# noqa:` code where a check requires one. No comment or docstring says where code came from, what moved, which sprint or card, or what you changed: that goes in the commit message.
- Your final message is your report: each commit's hash and files; the test and parity counts before and after; each command with its exit code and output tail; any test outside this card's lists that you changed; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: five named groups, five modules, five commits.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract: no new tag.
- [x] Artifact contract is gradable by grep and by the commands.
- [x] Observation: `gates:electron`, run by the Supervisor; the file parity run checks the moved diff and search against the service host.
- [ ] Two files, one concept: each commit touches `server.py`, one new module, its tests and the harness. Logged as a hard rule 6 bypass in the hand-author log when the batch closes.
