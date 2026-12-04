# Sprint 600 — CI installs the kernel's locked environment with its dev extras

```yaml
---
id: 600
status: closed
phase: analysis-tooling wave A
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card A1)
---
```

## scope

Change the kernel install step of the `server-tests` job and of the `web` job in `.github/workflows/ci.yml` so each installs the kernel's locked environment with its `dev` extras, by `uv sync --locked --extra dev`, in place of today's `uv venv --python 3.14` followed by `uv pip install -e ".[dev]"` (`server-tests`) and `uv pip install -e .` (`web`). After this card, CI's `web` job has `mypy` (today it fails with `Failed to spawn: mypy`), and both jobs run the mypy and coverage versions that `../substrate/uv.lock` names instead of the newest release. Verifiable property: in the kernel checkout beside this worktree, the exact command the workflow now runs exits 0, and `uv run mypy --version` there prints the mypy version that `../substrate/uv.lock` names.

**Verify first** (before editing): uv's own documentation (docs.astral.sh/uv) for `uv sync`, its `--locked` and `--extra` flags, how it chooses the Python version (the jobs use 3.14 today; read `requires-python` in `../substrate/pyproject.toml`), and whether a later `uv run` in the same directory keeps the extras installed (the `--exact` / inexact sync behaviour of `uv run`). Write in the Signal Report what each page says, with its URL. Do not take a flag or default from this card without checking it there.

## prerequisites

- none

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — the plan; this card is its A1. Read "Where substrate-ui starts" and Wave A.
- `.github/workflows/ci.yml` — the file this card changes. Read in full.
- `../substrate/pyproject.toml` — the kernel's `dev` extras and `requires-python`.
- `../substrate/uv.lock` — the locked versions (search it for `name = "mypy"` and `name = "coverage"`; do not read it whole).
- `WORKING_AGREEMENT.md` — "Build and verification commands", "Dependency policy", "Documents".

## signal contract

### Emits

None. This card changes CI configuration; no runtime code changes and no tag in `web/vm/signals/versions/current.json` fires. The Signal Report's `signal_trace` is empty and says so.

### Consumes

- `.github/workflows/ci.yml`, `../substrate/pyproject.toml`, `../substrate/uv.lock`.

### Invariants

- No file under `../substrate` is changed (`git -C ../substrate status --porcelain` is empty before and after, apart from the `.venv/` directory, which is ignored).
- The jobs' other steps (`npm ci`, `gen_kinds.py --check`, `npm run build`, `npm run test:unit`, the parity check, the pytest step, the ruff steps) are unchanged in this card.
- The vocabulary file `web/vm/signals/versions/current.json` is not modified.

## artifact contract

### Files created

- `process/signal_reports/sprint-600-report.md` — the Signal Report, per `../../../sdd-kit-3/templates/SIGNAL_REPORT.md`'s sections (scope_confirmation, work_performed, signal_trace, dual_contract_self_grade, rubber_duck_observations, status_and_blockers, and the diff of `ci.yml` in place of artifact_payloads).

### Files modified

- `.github/workflows/ci.yml` — edit the two install steps only (Edit tool, not a rewrite).

### Content assertions

- `grep -c 'uv sync --locked --extra dev' .github/workflows/ci.yml` prints `2`.
- `grep -c 'uv pip install' .github/workflows/ci.yml` prints `0`.
- The workflow still parses as YAML: `uvx --with pyyaml python -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` exits 0.
- Each edited step keeps its `working-directory: substrate` and the job keeps its Python 3.14 (by `--python 3.14` on the sync or by an equivalent the uv documentation names; say which in the report).

### Command exit codes

Run from this worktree (`worktrees/analysis-tooling/substrate-ui`). Write each command's full output to `runs/packaged/sprint-600-<stamp>/NN-<name>.log` and give its exit code and last 20 lines in the report.

- `(cd ../substrate && <the exact install command now in ci.yml>)` returns 0.
- `(cd ../substrate && uv run mypy --version)` returns 0 and prints the version `../substrate/uv.lock` gives for `mypy`.
- `(cd ../substrate && uv run python -c "import coverage; print(coverage.__version__)")` returns 0 and prints the version `uv.lock` gives for `coverage`.
- `uv run --project ../substrate mypy server.py` returns 0 (the command `npm run build` runs that fails in CI today).

## observation contract

### Input fixtures

- The kernel checkout at `../substrate` (a detached worktree at kernel commit `3bc357d6`, with no `.venv` before this card).

### Expected log substrings

- The sync log contains `mypy==<version from uv.lock>` (or uv's equivalent "Installed ... mypy" line naming that version).
- The `mypy --version` log contains that same version string.

### Expected runtime signals

- None (no runtime code).

### Expected screenshot / visual state

- None. The hosted run of this change is observed in plan card A3, after the push; this card does not push.

## done criteria

`ci.yml` installs the kernel with `uv sync --locked --extra dev` in both jobs, and the same command run locally in the kernel checkout installs the locked mypy and coverage and lets `mypy server.py` run and pass.

## notes

- Do not push, and do not commit; the Supervisor grades and commits.
- Do not change any file outside this worktree and the kernel's ignored `.venv/`.
- If `uv sync --locked` fails because `uv.lock` does not match `pyproject.toml`, stop and report the exact error; do not run `uv lock` (that would change a kernel file).
- If `mypy server.py` fails, report the errors; do not fix them in this card (the next card, 601, runs all of CI's steps and its failures become their own cards).

## self-review checklist

- [x] Scope is concrete and bounded (one file, two steps; one verifiable property).
- [x] `context_files` covers everything needed; no UI is touched.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: greps, a YAML parse, four commands with exit codes.
- [x] `pass_kind: functional`: observation contract present (local install observed; hosted run deferred to A3 by name).
- [x] Sprint sweet spot: one file modified, one concept.
