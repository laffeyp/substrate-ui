---
id: 34
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 34 — the file-route characterization in seven test modules

## scope

`tests/test_file_routes_characterization.py` is 1,587 lines and holds 48 tests (one parametrized), which pin what each file route answers. It splits into:
- a helper module, `tests/_file_routes.py`;
- the `daemon` fixture, moved to `tests/conftest.py`;
- seven test modules, one per route group.

The test count and every test's name stay as they are; only the file each test sits in changes. Each test module stays under 500 lines. This is the first of batch A9's two sprints (the plan's section 3.8.2).

## prerequisites

- 33 (batch A8 closed)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `tests/test_file_routes_characterization.py` (all of it), `tests/conftest.py` (all of it), `tests/_serving.py`, `harness/file_service_parity.ts` lines 1–12

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`. The baseline is 714 passed, 5 skipped, and the Supervisor runs the full suite after you report. The file under split runs in 26 seconds.

## what the Supervisor checked before this card

- **The sections**, by their `# ----` header comments:
  - the helpers, lines 64–162;
  - `/files`, 164;
  - `/file`, 273;
  - `PUT /file`, 383;
  - `/files/list`, 567;
  - `/files/find`, 591;
  - `/lines`, 674;
  - `/bytes`, 767;
  - `/diff`, 829;
  - `/search`, 1010;
  - `/search/replace`, 1243;
  - routing and the guards, 1364;
  - the watch, 1453.
- **Shared helpers.** Measured by name, the helpers more than one group uses are:
  - `TRACE`, `FILES`, `SESSION`, `BAD_JSON`;
  - `_sha`, `_mark`, `_records`, `_events`, `_refusals`, `_wait_for`;
  - `Daemon`, `_session`, `_tree`.
- **Single-group helpers**, which stay with their group:
  - `_events_of_any`, used only by `/diff`;
  - `NEEDLE_FILES`, `CASED_FILE`, `NO_MATCH` and `_searched`, used only by `/search`;
  - `_open_watch`, `_close_watch`, `_read_ready` and `_read_changes`, used only by the watch.
- **`server.Signal`.** The tests read it 39 times; the plan (section 3.8.2) has them take `Signal` from `signals_gen`, which `server.py` imports it from. The tests already take the other enums from `signals_gen`.
- **Import order.** `conftest.py` sets `SUBSTRATE_TRACE_DIR` at its import, and `TRACE` reads that variable at module import. So the `daemon` fixture in `conftest.py` imports what it uses inside its body, as the `app` fixture already imports `server`. Pytest finds a fixture in `conftest.py` for every test module in `tests/` (pytest docs, "conftest.py: sharing fixtures across multiple files"). The fixture keeps function scope.
- **Other references.** No other test imports from this file. `harness/file_service_parity.ts` line 7 names it in a comment.
- **Naming.** The shared helpers are used from other modules once they move, so the recorded rule of 2026-12-08 names them without the underscore. That rename is its own commit, last.

## the four commits, in this order

1. **`Signal` from `signals_gen`.** In `tests/test_file_routes_characterization.py`, add `Signal` to the `from signals_gen import (...)` list, and read `server.Signal.<NAME>` as `Signal.<NAME>` at all 39 uses. Nothing else changes. Test: the file. Commit: `tests/test_file_routes_characterization.py: Signal from signals_gen, not through server`.
2. **The helpers and the fixture.** Make **`tests/_file_routes.py`**. It holds the file's module docstring, unchanged, then these, unchanged and in today's order:
   - `TRACE`, `FILES`, `SESSION`, `BAD_JSON`;
   - `_sha`;
   - the trace readers: `_mark`, `_records`, `_events`, `_refusals`, `_wait_for`;
   - `Daemon`, `_session`, `_tree`;

   each with its comments and docstrings, and with the imports they use. In `tests/conftest.py`, after the `app` fixture, add the `daemon` fixture: its decorator, signature and body unchanged. Its body first imports, inside the function, `from _file_routes import Daemon, _session`, `from _serving import serving` and `from fixtures.workspace_builder import build_repo_workspace`. Its annotations name `Daemon` and `server.App` as strings, and `Iterator` comes from `collections.abc`. `tests/test_file_routes_characterization.py` loses the moved code and the fixture, and imports the helpers from `_file_routes`. Its docstring becomes the single line `"""Moved: tests/test_file_routes_*.py; the helpers and this docstring are in tests/_file_routes.py."""` until commit 3 removes the file. Test: the file. Commit: `tests/_file_routes.py: the file-route tests' helpers; the daemon fixture in conftest.py`.
3. **The split.** Seven modules. Each takes the sections named, unchanged and in today's order, including their `# ----` headers and their own helpers, and imports what it uses from `_file_routes`, `_serving`, `signals_gen`, `fixtures.workspace_builder` and the standard library. `tests/test_file_routes_characterization.py` is removed.

   | Module | Sections | Docstring |
   |---|---|---|
   | `tests/test_file_routes_listing.py` | `/files`, `/files/list`, `/files/find` | `"""What `/files`, `/files/list` and `/files/find` answer today; see `tests/_file_routes.py`."""` |
   | `tests/test_file_routes_read.py` | `/file`, `/lines`, `/bytes` | `"""What `/file`, `/lines` and `/bytes` answer today; see `tests/_file_routes.py`."""` |
   | `tests/test_file_routes_write.py` | `PUT /file` | `"""What `PUT /file` answers today; see `tests/_file_routes.py`."""` |
   | `tests/test_file_routes_diff.py` | `/diff` | `"""What `/diff` answers today; see `tests/_file_routes.py`."""` |
   | `tests/test_file_routes_search.py` | `/search`, `/search/replace` | `"""What GET and POST `/search` and `/search/replace` answer today; see `tests/_file_routes.py`."""` |
   | `tests/test_file_routes_guards.py` | routing and the guards | `"""The file routes' methods, guards and refusal areas today; see `tests/_file_routes.py`."""` |
   | `tests/test_file_routes_watch.py` | the watch | `"""What the watch, GET `/files/watch`, streams today; see `tests/_file_routes.py`."""` |

   Each docstring fits within 100 columns. `harness/file_service_parity.ts` line 7: `tests/test_file_routes_characterization.py` becomes `tests/test_file_routes_*.py`. Tests: the seven modules. Commit: `tests/test_file_routes_*.py: the file-route characterization, one module per route group`.
4. **The names.** The helpers `_file_routes.py` exports lose their underscore, and three that say little get names that say what they give:

   | Before | After |
   |---|---|
   | `_sha` | `sha256_hex` |
   | `_mark` | `trace_mark` |
   | `_records` | `trace_records` |
   | `_events` | `traced_events` |
   | `_refusals` | `traced_refusals` |
   | `_wait_for` | `wait_for` |
   | `_session` | `open_session` |
   | `_tree` | `workspace_files` |

   Apply each at every use: in `_file_routes.py`, in `conftest.py`'s fixture, and in the seven modules. Nothing else changes. Tests: the seven modules. Commit: `tests/_file_routes.py: the shared helpers named for what they give`.

## the rules

- Every test, helper, comment and docstring moves unchanged, in its order. Test function names do not change.
- No test is added, removed, merged or reworded.
- Each new file is under 500 lines.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write is the docstrings and the one comment edit this card gives.

## signal contract

### Emits

- none. The tests read the daemon's trace; they emit nothing.

### Consumes

- `FILES_LISTED`, `FILE_READ`, `FILE_WRITTEN`, `FILES_LISTED_ALL`, `FILES_FOUND`, `FILE_LINES_READ`, `FILE_BYTES_READ`, `DIFF_READ`, `FILES_SEARCHED`, `FILES_REPLACE_PREPARED`, `FILES_WATCH_OPENED`, `FILES_WATCH_CLOSED`, `API_REFUSED`, `SERVER_FAULTED`: read as today.

### Invariants

- The signal vocabulary is not modified.

## artifact contract

### Files created

- `tests/_file_routes.py` and the seven test modules

### Files modified

- `tests/conftest.py`, `harness/file_service_parity.ts`; `tests/test_file_routes_characterization.py` removed in commit 3

### Content assertions

- `git grep -c 'server\.Signal' -- tests/_file_routes.py 'tests/test_file_routes_*.py'` prints nothing.
- `wc -l tests/_file_routes.py tests/test_file_routes_*.py` shows every file under 500.
- These two lists of test names match:
  - `uv run --project ../substrate python -m pytest tests/test_file_routes_characterization.py --collect-only -q -p no:cacheprovider` at the base commit;
  - the same command over the seven new modules, after commit 3.

  Compare the names after the `::`; there are 48 lines, the parametrized test's cases among them.

### Command exit codes

Run each command from the repository root before each commit. Report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- These return 0:
  - `uv run --project ../substrate ruff check .`
  - `uv run --project ../substrate ruff format --check .`
  - `uv run --project ../substrate python scripts/check_server_refs.py`
- `uv run --project ../substrate python -m pytest <the commit's test files, with tests/> -q -p no:cacheprovider` returns 0. From commit 3 on, the count is 48 passed across the seven modules.

## observation contract

The Supervisor runs `npm run test:py` after the sprint; the builder does not. No product code changes, so no UI gate applies. `npm run gate:file-service-parity`, or the parity script `harness/file_service_parity.ts` names, is run if it reads the test files by name.

### UI driving steps

- none: test files only.

### Expected log substrings

- `714 passed, 5 skipped` from `npm run test:py`.

### Expected runtime signals

- the consumed tags above, read by the same tests.

### Expected screenshot / visual state

- none.

## done criteria

`tests/test_file_routes_characterization.py` is gone. Its 48 tests run from seven modules under their old names, sharing `tests/_file_routes.py` and the `daemon` fixture in `conftest.py`. Every command returns its expected code. The four commits are on `origin/modular-refactor` with the messages above, and no background process is left running at report time.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name (`git rm` for the removed file), commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report. It gives:
  - each commit's hash and files;
  - each command with its exit code and output tail;
  - each new file's line count;
  - the name comparison's result;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one test file into a helper module, one fixture and seven modules, in four commits.
- [x] `context_files` covers what the builder needs. The pre-checks name every section, every shared helper, the import-order trap and the one outside reference.
- [x] Signal contract: none emitted; the consumed tags named.
- [x] Artifact contract is gradable: the name lists compared, line counts, no `server.Signal`.
- [x] Observation contract present: the full suite by the Supervisor; no UI gate, since no product code changes.
- [ ] Sprint sweet spot: nine files from one, by design of the plan's section 3.8.2. Logged in the hand-author log when the sprint closes.
