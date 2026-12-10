---
id: 35
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 35 — the re-read characterization in two test modules

## scope

`tests/test_reread_endpoints_characterization.py` (668 lines, 11 tests) pins what the four re-read routes answer: `/tasks`, `/runs`, `/children` and `/language`. It splits into:
- a helper module, `tests/_reread.py`;
- the `busy` fixture, moved to `tests/conftest.py`;
- two test modules: the three routes that answer from the daemon's tables, and the route that answers the kernel's language view.

The test count and every test's name stay as they are. This is the second of batch A9's two sprints (the plan's section 3.8.7), and it follows sprint 34's pattern.

## prerequisites

- 34 (the file-route characterization in seven modules)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `tests/test_reread_endpoints_characterization.py` (all of it), `tests/conftest.py` (all of it, the `daemon` fixture of sprint 34 among it), `tests/_file_routes.py` (as the pattern)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`, write each command out in full rather than storing it or a list of names in a variable, and run every command in the foreground. The harness moves any command running past 180 seconds into the background, so do not run `npm run test:py`. The baseline is 714 passed, 5 skipped, and the Supervisor runs the full suite after you report. The file under split runs in 13 seconds.

## what the Supervisor checked before this card

- **The sections**, by their `# ----` header comments:
  - the helpers, lines 53–94;
  - the busy session, line 96;
  - tasks, 175;
  - runs, 265;
  - children, 367;
  - language, 410.
- **Shared helpers.** More than one group uses each of these: `_mark`, `_refusals`, `_of_kind`, `_wait_for`, `_frames`, `Busy`, and the `busy` fixture. `TRACE` is used only inside `_mark` and `_refusals`.
- **Single-group helpers.** `_SLEEPS` is used only by runs, and `WATCHED` only by language.
- **`server.Signal`.** It is read once, in `_refusals`; the plan has the tests take `Signal` from `signals_gen`. `server.App` is read 11 times, and `server.py` still exports it.
- **Where `Busy` goes.** The plan puts `SCRIPT`, `Busy` and the fixture in `conftest.py`. This card keeps `SCRIPT` and `Busy` in `tests/_reread.py` and moves only the fixture to `conftest.py`, as sprint 34 kept `Daemon` in `tests/_file_routes.py`. `conftest.py` then imports nothing that reads `SUBSTRATE_TRACE_DIR` or imports `server` at load, and the test modules annotate `busy: Busy` from a module they import.
- **The docstring.** Sprint 34 kept the whole docstring in the helper module and gave each test module one line. This card does the same, rather than splitting the docstring by paragraph as the plan has it.
- **Fixture scope.** `busy` keeps `scope="module"`, so each of the two modules builds its own busy session: twice in a full run, where it is built once today. The plan accepts this; a session-scoped fixture would leave its `sleep 600` command running through every later test.
- **Other references.** Outside the records, nothing names this file.

## the four commits, in this order

1. **`Signal` from `signals_gen`.** Add `Signal` to the file's `signals_gen` import, and read `server.Signal.API_REFUSED` in `_refusals` as `Signal.API_REFUSED`. Test: the file. Commit: `tests/test_reread_endpoints_characterization.py: Signal from signals_gen, not through server`.
2. **The helpers and the fixture.** Make **`tests/_reread.py`**. It holds the file's module docstring, unchanged, then `TRACE`, `_wait_for`, `_mark`, `_refusals`, `_frames`, `_of_kind`, the busy-session header comment, `SCRIPT` with its comment, and `Busy`, all unchanged and in today's order, with the imports they use.

   In `tests/conftest.py`, after the `daemon` fixture, add the `busy` fixture: its decorator (module scope), signature and body unchanged. Its body first imports, inside the function, `import server`, `from _reread import SCRIPT, Busy, _frames, _of_kind, _wait_for` and `from _serving import call, serving`. Its annotations follow the `daemon` fixture's: `Busy` comes from a `TYPE_CHECKING` import, and the return type is `Iterator["Busy"]`.

   The test file loses the moved code and the fixture, and imports the helpers from `_reread`. Its docstring becomes the single line `"""Moved: tests/test_reread_*_characterization.py; helpers and this docstring in tests/_reread.py."""` until commit 3 removes the file. Test: the file. Commit: `tests/_reread.py: the re-read tests' helpers; the busy fixture in conftest.py`.
3. **The split.** Two modules. Each takes the sections named, unchanged and in today's order, including their `# ----` headers and their own constants, and imports what it uses. `tests/test_reread_endpoints_characterization.py` is removed.

   | Module | Sections | Docstring |
   |---|---|---|
   | `tests/test_reread_tables_characterization.py` | `_SLEEPS` with its comment, then tasks, runs, children | `"""What `/tasks`, `/runs` and `/children` answer today, from the daemon's tables; see `tests/_reread.py`."""` |
   | `tests/test_reread_language_characterization.py` | language, `WATCHED` with it | `"""What `/language` answers today, the kernel's language view; see `tests/_reread.py`."""` |

   If a docstring passes 100 columns, cut `today, ` from it, and say so in your report. Tests: the two modules. Commit: `tests/test_reread_*_characterization.py: the re-read characterization, tables and language`.
4. **The names.** The helpers `_reread.py` exports lose their underscore, and take the names sprint 34 gave their twins in `_file_routes.py`:

   | Before | After |
   |---|---|
   | `_wait_for` | `wait_for` |
   | `_mark` | `trace_mark` |
   | `_refusals` | `traced_refusals` |
   | `_frames` | `record_frames` |
   | `_of_kind` | `frames_of_kind` |

   Apply each at every use: in `_reread.py`, in `conftest.py`'s `busy` fixture, and in the two modules. Nothing else changes. Tests: the two modules. Commit: `tests/_reread.py: the shared helpers named for what they give`.

## the rules

- Every test, helper, comment and docstring moves unchanged, in its order. Test function names do not change.
- No test is added, removed, merged or reworded.
- Move the text with a script that cuts by line range, and check the result against the original.
- If the hook refuses a commit on a file you may not edit, stop and report it. If a command is denied by the harness's permission check, stop and report the exact command and the denial text; do not work around it.
- **Write no comments.** The only text you write is the docstrings this card gives.

## signal contract

### Emits

- none.

### Consumes

- `API_REFUSED` from the trace, as today, and the record frames `ToolResult`, `BackgroundTaskEnded`, `TopologyRunStarted` and `TopologyRunEnded`, read through `api.read_record`.

### Invariants

- The signal vocabulary is not modified.

## artifact contract

### Files created

- `tests/_reread.py`, `tests/test_reread_tables_characterization.py`, `tests/test_reread_language_characterization.py`

### Files modified

- `tests/conftest.py`; `tests/test_reread_endpoints_characterization.py` removed in commit 3

### Content assertions

- `git grep -c 'server\.Signal' -- tests/_reread.py 'tests/test_reread_*'` prints nothing.
- Every new file is under 500 lines.
- These two lists of test names match after the `::`, 11 each:
  - `uv run --project ../substrate python -m pytest tests/test_reread_endpoints_characterization.py --collect-only -q -p no:cacheprovider` at the base commit;
  - the same command over the two new modules, after commit 3.

### Command exit codes

Run each command from the repository root before each commit. Report each exit code and the last lines of its output, reading each exit code from the command itself and not from a pipe after it.

- `git status --short` prints nothing before you start.
- These return 0:
  - `uv run --project ../substrate ruff check .`
  - `uv run --project ../substrate ruff format --check .`
  - `uv run --project ../substrate python scripts/check_server_refs.py`
- `uv run --project ../substrate python -m pytest <the commit's test files, with tests/> -q -p no:cacheprovider` returns 0. From commit 3 on, the count is 11 passed across the two modules.

## observation contract

The Supervisor runs `npm run test:py` after the sprint; the builder does not. No product code changes, so no UI gate applies.

### UI driving steps

- none: test files only.

### Expected log substrings

- `714 passed, 5 skipped` from `npm run test:py`.

### Expected runtime signals

- the consumed tags and frames above, read by the same tests.

### Expected screenshot / visual state

- none.

## done criteria

`tests/test_reread_endpoints_characterization.py` is gone. Its 11 tests run from two modules under their old names, sharing `tests/_reread.py` and the `busy` fixture in `conftest.py`. Every command returns its expected code. The four commits are on `origin/modular-refactor` with the messages above, and no background process is left running at report time.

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

- [x] Scope is concrete and bounded: one test file into a helper module, one fixture and two modules, in four commits.
- [x] `context_files` covers what the builder needs. The pre-checks name every section, every shared helper and the departures from the plan's section 3.8.7.
- [x] Signal contract: none emitted; the consumed tag and frames named.
- [x] Artifact contract is gradable: name lists compared, line counts, no `server.Signal`.
- [x] Observation contract present: the full suite by the Supervisor; no UI gate, since no product code changes.
- [ ] Sprint sweet spot: four files from one, by the plan's section 3.8.7. Logged in the hand-author log when the sprint closes.
