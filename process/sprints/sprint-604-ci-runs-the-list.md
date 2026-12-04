# Sprint 604 — CI runs the same list of checks as the commit hook

```yaml
---
id: 604
status: closed
phase: analysis-tooling wave B
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card B2)
---
```

## scope

Make GitHub Actions run `.pre-commit-config.yaml`, the list sprint 603 made for the commit hook, so every check in the hook also runs in CI from the same file. In `.github/workflows/ci.yml`: the `lint` job's two steps (`uvx ruff@0.15.17 check .` and `uvx ruff@0.15.17 format --check .`) and the `web` job's `gen_kinds.py --check` step and vocabulary-parity step are replaced by one step in the `web` job, `uvx pre-commit@4.7.0 run --all-files`, placed after the `web` job's `npm ci` step. That job already has what the list's hooks need: both repositories checked out side by side, uv, the kernel installed with `dev` (sprint 600), Node 22 and `npm ci`. `npm run build`, `npm run test:unit` and the `server-tests` job stay as they are. The `lint` job is removed, since its two steps move into the list. Verifiable property: the hook ids CI runs (`pre-commit` prints one line per id) are exactly the seven in `.pre-commit-config.yaml`, and the job's steps run in an order where every hook's tools exist.

**Verify first:** pre-commit's documentation (pre-commit.com) for running in CI (`pre-commit run --all-files`, `--show-diff-on-failure`, and what it needs on the runner for `language: unsupported` hooks); GitHub's documentation for `jobs.<job_id>.steps[*].working-directory` and for the default shell (`bash -e` with `pipefail` on `ubuntu-latest`). Cite the URLs in the Signal Report.

## prerequisites

- 600 (closed): the `web` job installs the kernel with `uv sync --locked --extra dev --python 3.14`.
- 603 (closed): `.pre-commit-config.yaml` exists with seven hooks.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Wave B.
- `.github/workflows/ci.yml` — the file this card changes; read in full, including its header comment, which records why earlier jobs failed (update the comment's job list to match).
- `.pre-commit-config.yaml` — the list; read only, do not change it.
- `.githooks/pre-commit` — how the hook calls the list (`uvx pre-commit@4.7.0 run`).
- `WORKING_AGREEMENT.md` — "Build and verification commands".

## signal contract

### Emits

None. CI configuration only; no tag in `web/vm/signals/versions/current.json` fires from this card's change. The parity check that verifies emit sites now runs as the list's `signals` hook.

### Consumes

- `.github/workflows/ci.yml`, `.pre-commit-config.yaml`.

### Invariants

- Every check CI ran before still runs: ruff check, ruff format check, `gen_kinds.py --check`, the vocabulary parity check (all four now through the list), plus `npm run build`, `npm run test:unit`, and the `server-tests` pytest run (unchanged).
- The ruff version CI runs stays 0.15.17: the list runs ruff through `uv run --project ../substrate`, and `../substrate/uv.lock` pins 0.15.17. State this in the report with the line from `uv.lock`.
- `.pre-commit-config.yaml` is not changed by this card.

## artifact contract

### Files created

- `process/signal_reports/sprint-604-report.md` — the Signal Report.

### Files modified

- `.github/workflows/ci.yml` — Edit tool; the `lint` job removed, the two `web` steps replaced by the one list step, the header comment brought up to date.

### Content assertions

- `grep -c 'pre-commit@4.7.0 run --all-files' .github/workflows/ci.yml` prints `1`.
- `grep -c 'uvx ruff' .github/workflows/ci.yml` prints `0`.
- `grep -c 'check-vocabulary-parity' .github/workflows/ci.yml` prints `0` and `grep -c 'gen_kinds.py --check' .github/workflows/ci.yml` prints `0` (both run inside the list now).
- The list step's `working-directory` is `substrate-ui`, and it comes after `npm ci` in the `web` job.
- The workflow parses as YAML: `uvx --with pyyaml python -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` exits 0.

### Command exit codes

Run from this worktree; logs to `runs/packaged/sprint-604-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- The YAML parse above returns 0.
- `uvx pre-commit@4.7.0 run --all-files` returns 0 locally, all seven ids `Passed` (the same command the CI step runs).
- If `actionlint` is available through `uvx` or `npx` at a pinned version (check its official README for a supported install), run it on `ci.yml` and report the result; if not, say so. Do not add it as a dependency.

## observation contract

### Input fixtures

- The tree at this worktree's `HEAD`.

### Expected log substrings

- Local list run: seven lines ending `Passed`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. The hosted run of this change is observed by the Supervisor after the push: the `web` job's list step prints the seven ids, each `Passed`.

## done criteria

CI's ruff, format, generated-kinds and parity checks run as one `pre-commit run --all-files` step in the `web` job, reading the same `.pre-commit-config.yaml` the commit hook reads; nothing CI checked before is lost.

## notes

- Do not commit or push; the Supervisor grades, commits and pushes.
- Removing the `lint` job also removes CI's only check that runs without the kernel installed. That is intended: ruff now runs at the kernel's locked version through the list.
- If a hook in the list cannot run on the runner as configured (for example a tool missing from `PATH` in that step), report the hook and the reason; do not change `.pre-commit-config.yaml` in this card.

## self-review checklist

- [x] Scope is concrete and bounded (one file; one verifiable property).
- [x] `context_files` covers the workflow, the list and the hook.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: greps, a YAML parse, a local list run.
- [x] `pass_kind: functional`: observation contract present (hosted run observed after push by name).
- [x] Sprint sweet spot: one file modified; one concept.
