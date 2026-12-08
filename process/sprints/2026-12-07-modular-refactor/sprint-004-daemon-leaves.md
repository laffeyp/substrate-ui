---
id: 4
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 4 — the five leaf modules of `daemon/`

## scope

Move five groups of names out of `server.py` into five new modules under `daemon/`: the server's trace, the state-root paths, the record tail reads, the text decoding rules, and the descriptor wait. Each name keeps its name, its body and its comments; `server.py` imports it back. None of the five modules imports another, and none imports `server.py`, so import-linter's contract keeps them in its bottom layer. The daemon behaves exactly as before.

## prerequisites

- 3 (the `daemon` package)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `server.py`, and each test file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`.

## the rules of a move

- A name moves with its body, its name, its docstring and its comments unchanged. The only edits inside a moved body are the two `__file__` fixes below.
- A new module starts with the two header lines every Python file here has (`# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`, `# Copyright (C) 2026 Peter Laffey`), then a one-line docstring that states its job, then its imports (only what its own code uses), then the moved names in the order they had in `server.py`.
- A name a test patches is called through its module. In `server.py`, `from daemon import paths` and `from daemon import waits`, and every call becomes `paths._runs_dir()`, `paths._sessions_base()`, `waits._readable_within(...)`. Then one `monkeypatch.setattr(paths, "_sessions_base", ...)` reaches every caller. Every other moved name is imported by name: `from daemon.trace import TRACE, _api_area, ...`, listing only the names `server.py` uses.
- No re-export. `server.py` imports a name only when its own code uses it. A test that reached a moved name through `server` reaches it through its new module (`from daemon import paths`, `from daemon.trace import _fault_where`, `trace.TRACE`), and a `monkeypatch.setattr(server, "<name>", ...)` of a moved name becomes `monkeypatch.setattr(<module>, "<name>", ...)`.

## the five commits, in this order

1. **`daemon/trace.py`**: `_AREA_RULES`, `_api_area`, `_site`, `_Trace`, `TRACE`, `_DAEMON_DIR`, `_fault_where`, `_install_fault_hooks` (the server's part of the launch trace, and what names a fault). `_DAEMON_DIR` and `_fault_where` read `__file__`, which now names `daemon/trace.py`. So `_DAEMON_DIR` becomes the folder of this module plus `os.sep`, a new `_SERVER_FILE` is `server.py` in the folder above it, and `_fault_where`'s test is true when the frame's file is `_SERVER_FILE` or starts with `_DAEMON_DIR`. The comment above them says what each names. Tests: `test_server_faults.py`, `test_language_in_child_722.py`, `test_files_list_441.py`, `test_file_routes_characterization.py`, `test_server_signals.py`. Commit: `daemon/trace.py: the server's trace and the fault's function name, from server.py`.
2. **`daemon/paths.py`**: `_WEB_SRC`, `_WEB_DIST`, `WEB`, `_runs_dir`, `_sessions_base`, `_sessions_dir_root`, `_bench_results` (where the daemon's files are). `_WEB_SRC` reads `__file__`: it becomes `Path(__file__).resolve().parent.parent / "web"`, so it still names the repository's `web/` folder. Tests: the twelve files that patch `_sessions_base` (`test_app_cli_folder_115.py`, `test_harness_drivers_129.py`, `test_pair_coding_composite_225c.py`, `test_reread_endpoints_characterization.py`, `test_run_routes_182.py`, `test_server_composition_111.py`, `test_server_security_boundary_110.py`, `test_server_faults.py`, `test_server_session_isolate.py`, `test_server_topology_status_225d.py`, `test_server_topology_run_225a.py`, `test_server.py`) and the three that patch `_runs_dir` (`test_api_record_projection.py`, `test_server_composition_111.py`, `test_server_records_bundles.py`). Commit: `daemon/paths.py: the daemon's state-root and web paths, from server.py`.
3. **`daemon/record_io.py`**: `_RECORD_IO_ERRORS`, `_tail_seq`, `_builtins` (reading a record that may be mid-write). Tests: `test_api_record_projection.py`. Commit: `daemon/record_io.py: record tail reads, from server.py`.
4. **`daemon/text_forms.py`**: `_line_endings`, `FILE_ENCODINGS`, `FILE_READ_ENCODING`, `_written_encoding`, `WRITE_CODECS`, `_decode_as`, `_encode_as`, `ATTACH_BINARY_SNIFF`, `_decode_any`, each with the comment above it (how the file routes decode and encode text). Tests: `test_file_lines_469.py`. Commit: `daemon/text_forms.py: text decoding and encoding rules, from server.py`.
5. **`daemon/waits.py`**: `_readable_within` (waiting on a descriptor). Tests: `test_daemon_descriptor_bound.py`. Commit: `daemon/waits.py: the descriptor wait, from server.py`.

If a moved name turns out to use another `server.py` name that is not in its group, stop and report it: the contract says these five import nothing from each other and nothing from `server.py`.

## signal contract

### Emits

- none new. Every tag the trace writes is written by the same code with the same payloads.

### Consumes

- `server.py` and the tests named above.

### Invariants

- The signal vocabulary is not modified.
- No moved name changes its name.
- `server.py` holds no copy of a moved name.

## artifact contract

### Files created

- `daemon/trace.py`, `daemon/paths.py`, `daemon/record_io.py`, `daemon/text_forms.py`, `daemon/waits.py`

### Files modified

- `server.py`, and the test files named above

### Content assertions

- `grep -nE '^(def|class) (_Trace|_api_area|_site|_fault_where|_install_fault_hooks|_runs_dir|_sessions_base|_sessions_dir_root|_bench_results|_tail_seq|_builtins|_decode_any|_written_encoding|_decode_as|_encode_as|_line_endings|_readable_within)\b' server.py` prints nothing.
- `grep -c 'monkeypatch.setattr(server, "_sessions_base"' tests/*.py` prints 0 in every file.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- Before the first commit, `npm run test:py`, and keep its last line: the count to match at the end.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate lint-imports` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `uv run --project ../substrate python -m pytest <the commit's test files> -q -p no:cacheprovider` returns 0.
- After the fifth commit, `npm run test:py` returns 0 with the same counts as before the first.

## observation contract

- The Supervisor runs `npm run gates:electron` and the packaged build and smoke after the batch. You do not.

## done criteria

The five modules hold their names, `server.py` imports them back, every test that patched a moved name patches its module, every command above returns its expected code, and the five commits are on `modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work, records it, and pushes. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file. Do not push.
- Stage only the files of each commit by name. The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line.
- Comments you write follow the project's rule: they state what the code beside them does, in the present tense, with no sprint numbers, dates or history.
- Your final message is your report: each commit's hash and files; the test counts before and after; each command with its exit code and output tail; any name that used another `server.py` name outside its group; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: five named groups, five modules, five commits.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract: no new tag; the trace's code moves unchanged.
- [x] Artifact contract is gradable by grep and by the commands.
- [x] Observation: `gates:electron` and the packaged build, run by the Supervisor.
- [ ] Two files, one concept: each commit touches `server.py`, one new module and its tests. Logged as a hard rule 6 bypass in the hand-author log when the batch closes.
