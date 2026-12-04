# Sprint 636 — mutation testing for Python, by hand: mutmut

```yaml
---
id: 636
status: closed-partial
phase: analysis-tooling wave D
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card D8b)
---
```

## scope

Add the Python half of `scripts/mutate_changed.sh` (sprint 635): it lists the Python files changed against `origin/main`, committed or not, among the top-level modules and `scripts/` (not `tests/`, not the generated `signals_gen.py`), and runs mutmut on them with the pytest suite, through `uv run --project ../substrate --with mutmut==<pinned version>`, so no kernel file changes. mutmut 3 reads its configuration from `setup.cfg` (`[mutmut]`) or `pyproject.toml` (`[tool.mutmut]`); substrate-ui has neither, and a `pyproject.toml` would make the directory look like a Python project to tools that reach it only through `--project ../substrate`, so the configuration goes in a new `setup.cfg`. The modules sit at the repository root, not under `src/`: `source_paths` names them, and `also_copy` carries what the tests need beside the mutated code, such as `gen_demo_records.py` (imported by `tests/conftest.py`), `substrate_boundary.py`, `scripts/`, and the files the tests read. Verifiable property: with one uncommitted change to a function in `session_errors.py`, the script prints mutmut's results for that file.

**Verify first:** mutmut's README and documentation for the pinned version (github.com/boxed/mutmut, mutmut.readthedocs.io): `source_paths` (or its current name), `also_copy`, `pytest_add_cli_args`, `pytest_add_cli_args_test_selection`, `mutants_dir`, how `mutmut run` selects functions, `mutmut results`, and support for macOS and Python 3.14. pytest's documentation on which config files it reads (a `setup.cfg` matters to pytest only with a `[tool:pytest]` section). Cite every URL.

## prerequisites

- 635 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `scripts/mutate_changed.sh` (from 635).
- `tests/conftest.py` — read in full.
- `session_errors.py` and the tests that cover it (search `tests/` for `session_errors`).
- `.gitignore` (mutmut writes `mutants/`).
- `WORKING_AGREEMENT.md` — "Dependency policy".

## signal contract

### Emits

None.

### Consumes

- The changed Python files and the suite.

### Invariants

- No source file changes, except the uncommitted trial change, reverted after. No file in `../substrate` changes. mutmut's sandbox is ignored by git.

## artifact contract

### Files created

- `setup.cfg` (`[mutmut]` only, with a comment saying why the file exists).
- `process/signal_reports/sprint-636-report.md` — the trial: function, mutants, killed, survived, wall time; the survivors and what they show.

### Files modified

- `scripts/mutate_changed.sh`, `.gitignore`, `WORKING_AGREEMENT.md`.

### Content assertions

- `setup.cfg` has one section, `[mutmut]`.

### Command exit codes

Logs to `runs/packaged/sprint-636-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- Trial: change one comparison in `session_errors.py` (uncommitted); `bash scripts/mutate_changed.sh`: exit 0, mutmut's results for `session_errors.py`. Revert.
- `npm run test:py`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### Input fixtures

- `session_errors.py` with one uncommitted change.

### Expected log substrings

- mutmut's results naming `session_errors`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

The one script mutates the TypeScript and the Python a branch changed and reports which mutants the tests miss.

## notes

- Do not commit or push. Stop a run at 30 minutes.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the script, the suite's setup and the trial file.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one new file and one script edited (plus records); one concept.
