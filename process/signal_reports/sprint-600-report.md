# SIGNAL_REPORT — Sprint 600

Card: `process/sprints/sprint-600-ci-locked-kernel-env.md`. Logs: `runs/packaged/sprint-600-20261203T193419/`.

## 1. Observed

### scope_confirmation

> The `server-tests` and `web` jobs in `.github/workflows/ci.yml` install the kernel with `uv sync --locked --extra dev --python 3.14` in place of `uv venv` plus `uv pip install`, so `web` gains `mypy` and both jobs run the mypy and coverage versions named in `../substrate/uv.lock`.

### verify_first (uv documentation, read 2026-12-03)

- `https://docs.astral.sh/uv/concepts/projects/sync/`, "Automatic lock and sync": "To disable automatic locking, use the --locked option ... If the lockfile is not up-to-date, uv will raise an error instead of updating the lockfile." Same page, "Checking the lockfile": `uv lock --check` "is equivalent to the --locked flag for other commands"; the lockfile is outdated when it no longer matches the project metadata, not when new package versions are released.
- Same page, "Syncing optional dependencies": "uv does not sync extras by default. Use the --extra option to include an extra. `$ uv sync --extra foo`".
- Same page, "Handling of extraneous packages": "uv sync performs 'exact' syncing by default ... In contrast, uv run uses 'inexact' syncing by default, ensuring that all required packages are installed but not removing extraneous packages." So a later `uv run` in the kernel directory keeps the `dev` extras that `uv sync --extra dev` installed. Observed: `uv run mypy --version` ran after the sync (log 02).
- `https://docs.astral.sh/uv/concepts/python-versions/`, "Project Python versions": uv respects `requires-python`, "The first Python version that is compatible with the requirement will be used, unless a version is otherwise requested, e.g., via a .python-version file or the --python flag." Kernel `requires-python = ">=3.12"` and no `.python-version` file, so without a flag the job would take whatever interpreter uv finds first. `--python 3.14` pins the job to 3.14; `uv sync --help` (uv 0.11.8) lists `-p, --python <PYTHON>` "The Python interpreter to use for the project environment", `--locked`, and `--extra <EXTRA>`.
- Pages were fetched with `curl` and read as text; the web-fetch subagent returned no report, so its output is not used.

### work_performed

- Replaced the `server-tests` install step (`uv venv --python 3.14` + `uv pip install -e ".[dev]"`) with `uv sync --locked --extra dev --python 3.14`, keeping `working-directory: substrate`. Renamed the step "Install substrate (locked environment, with dev extras)".
- Replaced the `web` install step (`uv venv --python 3.14` + `uv pip install -e .`) with the same command and name. Python 3.14 is kept by `--python 3.14` on the sync.
- Ran the new command in `../substrate` and the three further commands; each log is in the run directory.
- No other line of `ci.yml` changed; no file under `../substrate` changed.

### signal_trace

Empty. The card changes CI configuration, runs no code of substrate-ui, and emits no tag in `web/vm/signals/versions/current.json`.

### signal_trace_tags

None.

## 2. Expected

The card declares `Emits: None`; none fired.

## 3. Delta

### dual_contract_self_grade

**signal contract:** no tags declared, none fired. Pass.

**artifact contract:**

| Assertion | Result |
|---|---|
| `grep -c 'uv sync --locked --extra dev' .github/workflows/ci.yml` prints 2 | printed `2` [pass] |
| `grep -c 'uv pip install' .github/workflows/ci.yml` prints 0 | printed `0` (grep exit 1, as it does on a zero count) [pass] |
| `uvx --with pyyaml python -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` exits 0 | exit 0 [pass] |
| each edited step keeps `working-directory: substrate`; Python 3.14 kept | kept; by `--python 3.14` on the sync; log 01 reads `Using CPython 3.14.4 interpreter at: /opt/homebrew/opt/python@3.14/bin/python3.14` [pass] |
| `(cd ../substrate && uv sync --locked --extra dev --python 3.14)` returns 0 | exit 0; log 01 holds `+ mypy==2.1.0`, `+ coverage==7.14.1`, `+ ruff==0.15.17` [pass] |
| `(cd ../substrate && uv run mypy --version)` returns 0 and prints the uv.lock mypy version | exit 0; `mypy 2.1.0 (compiled: yes)`; `uv.lock` line 1628 `version = "2.1.0"` [pass] |
| `(cd ../substrate && uv run python -c "import coverage; print(coverage.__version__)")` returns 0 and prints the uv.lock coverage version | exit 0; `7.14.1`; `uv.lock` line 497 `version = "7.14.1"` [pass] |
| `uv run --project ../substrate mypy server.py` returns 0 | exit 0; `Success: no issues found in 1 source file` [pass] |

Invariants: `git -C ../substrate status --porcelain` printed zero lines before and after (the `.venv/` is ignored). `git status --porcelain` in this worktree shows only `.github/workflows/ci.yml` modified and the two untracked sprint cards (600, 601) plus this report. `web/vm/signals/versions/current.json` untouched.

Last lines of each log (all short or already shown above):

- 01-sync.log: tail is the package list ending `+ zipp==4.1.1`; exit 0.
- 02-mypy-version.log: `mypy 2.1.0 (compiled: yes)`.
- 03-coverage-version.log: `7.14.1`.
- 04-mypy-server.log: `Success: no issues found in 1 source file`.

**overall:** pass

### blackboard_append

Not written; the instruction for this build is that the Supervisor edits `BLACKBOARD.md` after grading. Suggested decision text is in plan "Decisions settled on the grounds": CI installs the kernel with `uv sync --locked --extra dev`.

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals fired; the narration is of the commands. The workflow edit was made first. The sync resolved 128 packages against `uv.lock` without changing it and created `../substrate/.venv` on CPython 3.14.4. `mypy --version` and the coverage import ran from that environment. `mypy server.py` ran through `--project ../substrate`.

**Observations:**

- **Observation 1 (vocabulary gap / none):** none; no tags.
- **Observation 2 (timing surprise):** `uv sync` on the kernel built `substrate-kernel` from the local path, a one-time build; later `uv run` calls re-used the environment.
- **Observation 3 (scope note):** the `ci.yml` header comment still says "install substrate editable into a venv". The card limits the edit to the two install steps, so the comment is unchanged. `uv sync` still installs the kernel editable (uv docs, "Editable installation"), so the comment stays true in effect.

**Dispositions:** 1 N/A. 2 recorded, no action. 3 recorded; no later card depends on it.

### status_and_blockers

`status: complete`

### artifact_payloads

```diff
# path: .github/workflows/ci.yml
@@ server-tests
-      - name: Install substrate (editable, with dev extras)
+      - name: Install substrate (locked environment, with dev extras)
         working-directory: substrate
-        run: |
-          uv venv --python 3.14
-          uv pip install -e ".[dev]"
+        run: uv sync --locked --extra dev --python 3.14
@@ web
-      - name: Install substrate (editable)
+      - name: Install substrate (locked environment, with dev extras)
         working-directory: substrate
-        run: |
-          uv venv --python 3.14
-          uv pip install -e .
+        run: uv sync --locked --extra dev --python 3.14
```
