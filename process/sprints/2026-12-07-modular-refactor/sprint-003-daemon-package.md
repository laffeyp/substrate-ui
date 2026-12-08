---
id: 3
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 3 — the `daemon` package, in every list that names `server.py`

## scope

Create the empty package `daemon/`, which will hold the modules `server.py` is split into, and enter it in every build, packaging and check list that names `server.py`. Add import-linter's layers contract for it, with every layer optional so the empty package keeps it. Widen `_fault_where` so a fault inside a module under `daemon/` names its function, as a fault inside `server.py` does now. No function moves in this sprint, and the daemon behaves exactly as before.

## prerequisites

- 2 (`server.py`'s comments)

## context_files

- `../sdd-kit-3/AGENTS.md`
- this card
- the files named under "Files modified", each read before it is edited

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The kernel sits beside it at `../substrate`; every Python tool runs through `uv run --project ../substrate`.

## the work

Two commits.

### Commit 1: the package and its lists

1. `daemon/__init__.py`: the two header lines every Python file here starts with (`# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`, `# Copyright (C) 2026 Peter Laffey`) and one docstring line: `"""The daemon's modules; server.py is the entry point that runs them."""`. Nothing else.
2. `.importlinter` at the repository root, exactly:

   ```ini
   [importlinter]
   root_package = daemon
   exclude_type_checking_imports = True

   [importlinter:contract:daemon-layers]
   name = daemon: each layer imports only the layers below it
   type = layers
   containers =
       daemon
   layers =
       (listeners) | (process)
       (handler)
       (app_state)
       (sessions) | (runs)
       (drivers)
       (workspace)
       (exchange)
       (trace) | (paths) | (record_io) | (text_forms) | (waits)
   ```

   A name in parentheses is an optional layer: the contract holds while it does not exist (import-linter 2.11, `importlinter/contracts/layers.py`). `|` joins layers that must not import each other. import-linter reads `setup.cfg` only when it has an `[importlinter]` section, which it does not, so it reads `.importlinter`; `lint-imports` puts the working directory on `sys.path`, so `daemon` imports as a top-level package.
3. `electron-builder.config.js`: add `"daemon/**"` to `asarUnpack` after `"substrate_boundary.py"`, and to `files` after `"substrate_boundary.py"`. The daemon's Python must sit on disk in `app.asar.unpacked/`, as `server.py` does.
4. `package.json`, script `build`: `uv run --project ../substrate mypy server.py` becomes `uv run --project ../substrate mypy server.py daemon`.
5. `scripts/check_complexity.py`: the modules it checks are `MODULES` plus every `daemon/**/*.py` file, found when the script runs (sorted, as paths relative to `ROOT`).
6. `scripts/check_dead_code.py`: add `"daemon"` to the vulture path list, after `"server.py"`.
7. `.jscpd.json`: add `"daemon"` to `path`, after `"server.py"`.
8. `setup.cfg`, `[mutmut]` `also_copy`: add `daemon/` after `server.py`, so a mutation run copies the package `server.py` will import.
9. `.pre-commit-config.yaml`:
   - hook `status-literals`: `bash "$gate" *.py scripts web` becomes `bash "$gate" *.py daemon scripts web`.
   - a new hook after `ruff-format`, in the same `local` repo:

     ```yaml
           - id: import-layers
             name: import-layers
             description: the daemon package's layers (import-linter 2.11, .importlinter)
             entry: uv run --project ../substrate lint-imports
             language: unsupported
             pass_filenames: false
             files: ^(server\.py|daemon/.*\.py|\.importlinter)$
     ```

   CI's `web` job runs this hook list over the whole tree, so the contract is checked in CI by the same hook.

Commit message: `daemon package: in the build, packaging, lint, complexity, dead-code, duplication and mutation lists, and import-linter's layers contract`.

### Commit 2: `_fault_where` counts `daemon/`

In `server.py`, above `_fault_where`, add:

```python
# Every file under daemon/ counts as the server's own code for _fault_where.
_DAEMON_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "daemon") + os.sep
```

and change the test in `_fault_where` from `tb.tb_frame.f_code.co_filename == __file__` to a test that is true when the frame's file is `__file__` or starts with `_DAEMON_DIR`. Its docstring becomes: `"""The deepest function in server.py or under daemon/ an exception passed through; "unknown" if none.` (the second line, on what reads it, stays).

Add to `tests/test_server_faults.py` a test that compiles a two-line function under a filename inside `server._DAEMON_DIR` (`compile(source, os.path.join(server._DAEMON_DIR, "probe.py"), "exec")`, then `exec` into a dict), calls it so it raises, and asserts `server._fault_where(exc)` is the function's name; and a second test that does the same under a filename outside both `server.py` and `daemon/` and asserts `"unknown"`. No file is written to disk.

Commit message: `_fault_where counts frames in server.py and in every file under daemon/`.

## signal contract

### Emits

- none new. `SERVER_FAULTED.where`, `RUN_FAULTED` and `SERVER_UNCAUGHT` name the same functions they name today, since no code sits under `daemon/` yet.

### Consumes

- the files above.

### Invariants

- The signal vocabulary is not modified.
- No function moves out of `server.py`.

## artifact contract

### Files created

- `daemon/__init__.py`
- `.importlinter`

### Files modified

- `electron-builder.config.js`, `package.json`, `scripts/check_complexity.py`, `scripts/check_dead_code.py`, `.jscpd.json`, `setup.cfg`, `.pre-commit-config.yaml`, `server.py`, `tests/test_server_faults.py`

### Content assertions

- `grep -c '"daemon/\*\*"' electron-builder.config.js` prints 2.
- `grep -c 'mypy server.py daemon' package.json` prints 1.
- `grep -c '_DAEMON_DIR' server.py` prints at least 2.

### Command exit codes

Run from the repository root; report each exit code and the last lines of its output.

- `git status --short` prints nothing before you start.
- `uv run --project ../substrate lint-imports` returns 0 and reports the contract kept.
- Plant: create `daemon/trace.py` holding `from daemon import handler` and an empty `daemon/handler.py`; `uv run --project ../substrate lint-imports` returns 1 and names `daemon.trace` importing `daemon.handler`; delete both files; it returns 0 again.
- `uv run --project ../substrate mypy server.py daemon` returns 0.
- `uv run --project ../substrate ruff check .` and `uv run --project ../substrate ruff format --check .` return 0.
- `uv run --project ../substrate python scripts/check_complexity.py` and `uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `npm run dup` returns 0.
- `uvx pre-commit@4.7.0 run import-layers --all-files` and `uvx pre-commit@4.7.0 run status-literals --all-files` pass.
- `uv run --project ../substrate python -m pytest tests/test_server_faults.py tests/test_server_signals.py -q -p no:cacheprovider` returns 0, with the two new tests among the passed.

## observation contract

- The Supervisor builds the packaged app (`npm run pack:dev`) and finds `daemon/__init__.py` under `dist-electron/mac-arm64/Substrate.app/Contents/Resources/app.asar.unpacked/`, then runs the packaged smoke (runbook chapter 5, step 10). You do not run these.

## done criteria

The package exists and every list names it, the contract holds and fails on a planted upward import, a fault under `daemon/` names its function, and the two commits are on `modular-refactor` with the messages above.

## notes

- You are the builder. The Supervisor grades your work, records it, and pushes. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`, and do not write a Signal Report file. Do not push.
- Stage only the files of each commit by name (`git add <paths>`). The commit hook runs the project's checks; a failure there is a failure to fix, not to bypass. Write no `Co-Authored-By`, "Generated with" or any other attribution line.
- Comments you write follow the project's rule: they state what the code beside them does, in the present tense, with no sprint numbers, dates or history.
- Your final message is your report: the scope in one line; each commit's hash and files; each command with its exit code and output tail; the plant's output; and anything in this card you found wrong.

## self-review checklist

- [x] Scope is concrete and bounded: one package, its list entries, one contract, one widened check.
- [x] `context_files` covers what the builder needs: the card gives every edit and the contract's text.
- [x] Signal contract emits no new tag; the existing three keep their values.
- [x] Artifact contract is gradable by grep and by the commands.
- [x] Observation: the packaged build and smoke, run by the Supervisor.
- [ ] Two files, one concept: eleven files, one concept (enrolling the package). Logged as a hard rule 6 bypass in the hand-author log when the batch closes, as batch M0 was.
