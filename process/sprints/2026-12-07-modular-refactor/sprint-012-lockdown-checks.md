---
id: 12
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 12 — the checks that hold the moves: emits, imports, comment paths

## scope

Three checks that the moves of sprints 3 to 11 showed missing or weak, and the comments they find. (1) The vocabulary linter counts a tag as emitted only where code emits it, not where code reads it. (2) The import contract fails a run-time import of `server` from anything under `daemon/`. (3) A new check fails a comment, docstring or string that names `server.py` beside a name that lives under `daemon/`, not in `server.py`. Then the eight comments it finds today are corrected, and seven module docstrings over 100 characters are wrapped. No behaviour of the app changes.

## prerequisites

- 11 (`daemon/exchange.py`)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- `web/vm/tools/check-vocabulary-parity.ts`, `.importlinter`, `.pre-commit-config.yaml`, `scripts/check_code_unchanged.py` (the shape of a check script here), and each file named below before you edit it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`. The shell is zsh: quote a revision followed by a path as `"${rev}:path"`.

## the five commits, in this order

1. **The linter counts emits.** In `web/vm/tools/check-vocabulary-parity.ts`, a `Signal.X` counts as emitted only when it is the first argument of a call to a function that emits: find every such function in the scanned code (Python `TRACE.emit`; the TypeScript emitters, among them those `RAW_RE` names) and list them in one constant. A `Signal.X` anywhere else (a comparison, a type, a checker's table) does not count. Prove it both ways: (a) on this commit `npm run signals` exits 0 with the same 172 live tags emitted that it reports today; if a tag drops, it is emitted nowhere, and you stop and report it with the lines that only read it; (b) a planted file under `daemon/` that only reads `Signal.SERVER_UNCAUGHT` while the two real emit sites are commented out makes it exit non-zero naming `SERVER_UNCAUGHT`; remove the plant. Commit: `check-vocabulary-parity: a tag counts as emitted only at an emit call`.
2. **No run-time import of `server` from `daemon/`.** In `.importlinter`, set `include_external_packages = True` and add a `forbidden` contract: source `daemon`, forbidden `server`. `exclude_type_checking_imports = True` stays, so the `if TYPE_CHECKING: from server import App` imports pass. Prove it: `lint-imports` exits 0; a planted run-time `from server import App` in `daemon/waits.py` makes it exit non-zero naming the contract; remove the plant. If the forbidden contract cannot name `server` this way in import-linter 2.11, stop and report what it does instead. Commit: `.importlinter: nothing under daemon/ imports server.py at run time`.
3. **`scripts/check_server_refs.py`.** Exits 1 and lists `path:line: name` for each line in a tracked `.py`, `.ts`, `.tsx`, `.md` file outside `process/`, `runs/`, `_deprecated/`, `web/vm/signals/`, `handoffs/`, `BLACKBOARD.md` and `KIT_DIARY.md` where `server.py` is followed, within four characters (spaces, a backtick, a colon, an opening parenthesis), by a name that `server.py` does not define at its top level or as a member of a class it defines, and that a module under `daemon/` defines at its top level or as a class member. Exit 0 otherwise. Add it to `.pre-commit-config.yaml` as a local hook beside `import-layers`, and add a test `tests/test_check_server_refs.py` with one passing and one failing case in a temporary tree. Commit: `scripts/check_server_refs.py: a comment that places a moved name in server.py fails`.
4. **The comments it finds.** Run the check. Today it finds at least: `electron/service_host/files.ts` lines 94 (`_begin_stream`) and 720 (`_send`), `web/vm/client.ts` line 78 and `web/vm/electron_client.ts` line 80 (`_error`), `vulture_whitelist.py` line 29 (`Handler._refuse_foreign_host`). Each names `daemon/exchange.py` in place of `server.py`, and `Handler` becomes `Exchange` where the comment names the method's class. Also: `daemon/exchange.py` line 130, the `_fault` docstring, says "the deepest server.py function"; `fault_where` counts `server.py` and every file under `daemon/`, so it says "the deepest function in server.py or under daemon/". `daemon/paths.py` lines 17 to 19 name `web/index.html` and `./app.ts`, which do not exist: read what `WEB` serves today (`_static` in `daemon/exchange.py` serves `/reveal.html` for `/`) and say that. `daemon/runs/records.py` line 56, the `record_path` docstring, names "the dock's `followLive` polling loop", which exists only under `_deprecated/`: drop that clause. Change only these comments. `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD~1` passes, and `scripts/check_server_refs.py` exits 0. Commit: `comments: the daemon module, not server.py, for names sprint 11 moved; three daemon docstrings that named code that is not there`.
5. **Module docstrings within 100 characters.** These module docstrings run past the 100-character line the comment rule sets: `daemon/exchange.py`, `daemon/sessions/lifecycle.py`, `daemon/runs/applications.py`, `daemon/runs/records.py`, `daemon/sessions/build.py`, `daemon/workspace/listing.py`, `daemon/drivers/__init__.py`. Wrap each at 100 characters, words unchanged. `check_code_unchanged.py HEAD~1` passes. Commit: `daemon: module docstrings wrapped at 100 characters`.

**Write no comments** beyond what these commits name: the new script gets a module docstring of one or two lines saying what it checks, and nothing in code says which sprint, what moved or why; that goes in the commit message.

## signal contract

### Emits

- none. The checks read the vocabulary and the code; the app emits the same tags.

### Consumes

- `web/vm/signals/versions/current.json`, read by the linter as today.

### Invariants

- The signal vocabulary is not modified.
- `npm run signals` reports the same live tags emitted before and after commit 1.

## artifact contract

### Files created

- `scripts/check_server_refs.py`, `tests/test_check_server_refs.py`

### Files modified

- `web/vm/tools/check-vocabulary-parity.ts`, `.importlinter`, `.pre-commit-config.yaml`, the comment and docstring files named in commits 4 and 5

### Content assertions

- `grep -c 'forbidden' .importlinter` prints at least 1, and `grep -c 'include_external_packages = True' .importlinter` prints 1.
- `grep -c 'check_server_refs' .pre-commit-config.yaml` prints at least 1.
- `uv run --project ../substrate python scripts/check_server_refs.py` exits 0 after commit 4.
- `awk 'length > 100' daemon/*.py daemon/*/*.py` prints nothing after commit 5.

### Command exit codes

Run from the repository root before each commit; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `npm run signals` returns 0, with its live-tag count, before commit 1 and after each commit.
- `uv run --project ../substrate ruff check .`, `uv run --project ../substrate ruff format --check .`, `uv run --project ../substrate mypy server.py daemon`, `uv run --project ../substrate lint-imports` return 0.
- The two planted failures in commits 1 and 2: each command's non-zero exit code and the line naming what failed.
- `uv run --project ../substrate python -m pytest tests/test_check_server_refs.py -q -p no:cacheprovider` returns 0.
- `npm run build` returns 0 after commits 1 and 4 (they touch TypeScript).
- After the last commit, `npm run test:py` returns 0 with 612 passed (610 and the new test file's two), 5 skipped.

## observation contract

- No app behaviour changes, so no gate drives this sprint. The Supervisor runs `npm run signals`, `lint-imports`, `scripts/check_server_refs.py` and the two plants again after the sprint.

### UI driving steps

- none.

### Expected log substrings

- `[vm-vocab-parity] OK` with 172 live tags; `Contracts: 2 kept, 0 broken.`

### Expected runtime signals

- none.

### Expected screenshot / visual state

- none.

## done criteria

The linter counts only emit calls and reports 172 live tags emitted; the import contract forbids a run-time `server` import under `daemon/`; `scripts/check_server_refs.py` runs in the hook and exits 0; the stale comments and long docstrings are fixed; every command returns its expected code; the five commits are on `origin/modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work and records it. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file.
- Stage only the files of each commit by name, commit, and push at once (`git push`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line. A fix to a pushed commit is a new commit.
- Your final message is your report: each commit's hash and files; each command with its exit code and output tail; the two plants' outputs; the emit functions the linter now lists; anything the new check found beyond the five comments named; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: three checks, each proven on a planted failure, and the comments they find.
- [x] `context_files` covers what the builder needs.
- [x] Signal contract: no tag; the vocabulary unchanged; the live-tag count held.
- [x] Artifact contract is gradable: greps, the check's exit code, `awk` on line length.
- [x] Observation contract present: the checks rerun by the Supervisor, with the plants.
- [ ] Sprint sweet spot: five commits over about fifteen files, one concept (the checks that hold the moves). Logged in the hand-author log when the sprint closes.
