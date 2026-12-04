# Sprint 603 — one list of checks: `.pre-commit-config.yaml`

```yaml
---
id: 603
status: closed
phase: analysis-tooling wave B
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card B1)
---
```

## scope

Create `.pre-commit-config.yaml` holding every check the commit hook runs, as `repo: local` hooks, and make `.githooks/pre-commit` run that list through the pre-commit framework. Today the hook is a hand-written shell script that runs three checks (`npm run typecheck`, `npm run signals`, the kernel's status-literal gate); ruff, ruff format, `gen_kinds.py --check` and ESLint run only in CI or the build, which is how a ruff `E402` reached CI unseen (run `46554805219`). After this card the list holds seven hooks: `npm run typecheck`, `npm run signals`, the status-literal gate, `npm run lint` (ESLint), `ruff check`, `ruff format --check`, and `python scripts/gen_kinds.py --check`, the Python ones through `uv run --project ../substrate`. The next card (B2) makes CI run the same list. Verifiable property: a staged file with ruff `E402` and a staged `const z = 1;` in `web/` are each refused by `git commit`, and `uvx pre-commit@<version> run --all-files` exits 0 on the tree.

**Verify first** (before writing configuration): pre-commit's own documentation (pre-commit.com) for `repo: local` hooks, `language: system`, `entry`, `pass_filenames`, `types` / `types_or` / `files`, `always_run`, and how `pre-commit run` chooses files with and without `--all-files`; pre-commit's current release on PyPI (pypi.org/project/pre-commit), which this card pins in the hook's `uvx pre-commit@<version>` call and in `minimum_pre_commit_version`. Cite each page's URL and the wording you relied on in the Signal Report.

## prerequisites

- 600 (closed): the kernel checkout at `../substrate` has its locked environment with `dev` extras, so `uv run --project ../substrate ruff` resolves the pinned ruff 0.15.17.
- 601: every check passes on the tree today (`runs/packaged/sprint-601-20261203T193459/`), so a failure after this card comes from the list, not the code.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Scope, "Where substrate-ui starts", Wave B.
- `.githooks/pre-commit` — the hook this card rewires; keep its header's intent (what it blocks, the `--no-verify` warning).
- `.githooks/README.md` — describes what the hook runs; update its "What runs" list.
- `../substrate/scripts/check_status_literals.sh` — the status-literal gate; it takes paths as arguments (today: `"$REPO_ROOT"/*.py "$REPO_ROOT/scripts" "$REPO_ROOT/web"`).
- `package.json` — the `typecheck`, `signals`, `lint` scripts.
- `ruff.toml` — ruff's configuration for this repository (excludes `_deprecated/`).
- `scripts/gen_kinds.py` — its `--check` mode.
- `WORKING_AGREEMENT.md` — "Dependency policy", "Build and verification commands" (its "Commit hook" line), "Documents".
- `.github/workflows/ci.yml` — read only; B2 changes it, not this card.

## signal contract

### Emits

None. The card changes hook configuration; no runtime code changes and no tag in `web/vm/signals/versions/current.json` fires. (`npm run signals` runs inside the list and checks every emit site, as it does today.)

### Consumes

- The seven commands above; `.githooks/pre-commit`.

### Invariants

- Every check the old hook ran still runs, with the same arguments: `npm run typecheck`; `npm run signals`; the status-literal gate over the top-level `*.py`, `scripts/` and `web/`. The gate keeps its "only when `../substrate/scripts/check_status_literals.sh` exists" behaviour or fails with a message naming the missing file; say which in the report.
- Each tool keeps the version its lockfile pins: ruff from `../substrate/uv.lock` through `uv run --project ../substrate`, Node tools from `package-lock.json`. No tool is fetched at a floating version.
- `core.hooksPath` stays `.githooks`; nothing is written to `.git/hooks/` (do not run `pre-commit install`).
- No source file changes. `.github/workflows/ci.yml` is not modified.

## artifact contract

### Files created

- `.pre-commit-config.yaml` — seven `repo: local` hooks, ids `typecheck`, `signals`, `status-literals`, `eslint`, `ruff-check`, `ruff-format`, `gen-kinds`; `minimum_pre_commit_version` set to the pinned release.
- `process/signal_reports/sprint-603-report.md` — the Signal Report per the kit template's sections.

### Files modified

- `.githooks/pre-commit` — runs `uvx pre-commit@<pinned version> run` (staged files) and exits with its status; keeps the header comment's intent and the `--no-verify` warning. Use the Edit tool, keep what still applies.
- `.githooks/README.md` — its "What runs" section lists the seven hooks and says the list lives in `.pre-commit-config.yaml`.
- `WORKING_AGREEMENT.md` — the "Commit hook" line under "Build and verification commands" names `.pre-commit-config.yaml` and the seven hooks; "Dependency policy" gains one sentence: pre-commit, run through `uvx` at the pinned version, not a project dependency. Edit those two lines only.

### Content assertions

- `.pre-commit-config.yaml` parses as YAML and has exactly one `repos` entry with `repo: local` and seven hooks with the ids above.
- `grep -c 'uvx pre-commit@' .githooks/pre-commit` prints at least `1`, and the version matches `minimum_pre_commit_version`.
- `grep -n 'ruff' .pre-commit-config.yaml` shows ruff run as `uv run --project ../substrate ruff`, never `uvx ruff` without a version.

### Command exit codes

Run from this worktree. Write each command's output to `runs/packaged/sprint-603-<stamp>/NN-<name>.log` ending in `exit=<n>`; give exit code and the key lines in the report.

- `uvx pre-commit@<version> validate-config .pre-commit-config.yaml` returns 0.
- `uvx pre-commit@<version> run --all-files` returns 0, and its output lists all seven hook ids as `Passed`.
- Planted regression 1: create `scripts/zz_plant_e402.py` containing `import os` on line 1, `x = 1` on line 2, `import sys` on line 3; `git add` it; `git commit -m plant` returns non-zero, and the log shows the `ruff-check` hook failing on `E402`. Then `git reset HEAD scripts/zz_plant_e402.py` and remove the plant file.
- Planted regression 2: append `const z = 1;` to the end of `web/vm/kinds.ts`; `git add` it; `git commit -m plant` returns non-zero, and the log shows the `eslint` hook failing on `id-length`. Then `git checkout -- web/vm/kinds.ts` (after `git reset HEAD web/vm/kinds.ts`).
- Hook time: time one `git commit` attempt of a one-line comment change to `README.md` with the old hook (from `git show HEAD:.githooks/pre-commit`, run directly) and with the new one; record both times; revert the change without committing it.

After the plants: `git status --porcelain` shows only this card's intended changes, and no commit was made by the plants (`git log -1` is unchanged).

## observation contract

### Input fixtures

- The tree at this worktree's `HEAD`; the two planted files above, created and removed within the card.

### Expected log substrings

- `run --all-files` log: seven lines ending `Passed`, one per hook id.
- Plant 1 log: the hook id `ruff-check` with `Failed`, and `E402`.
- Plant 2 log: the hook id `eslint` with `Failed`, and `id-length`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

The commit hook runs seven checks from `.pre-commit-config.yaml`; a staged `E402` and a staged `id-length` violation are each refused; the whole list passes on today's tree.

## notes

- Do not commit (except the planted commits, which must fail), and do not push. The Supervisor grades and commits.
- Do not run `pre-commit install`: the repository uses `core.hooksPath`.
- `pass_filenames: false` suits whole-project commands (`npm run typecheck`, `npm run signals`, `npm run lint`, `gen_kinds.py --check`, the status-literal gate with its own fixed paths); ruff can take the staged Python file names. Confirm each choice in pre-commit's documentation and say why in the report.
- The plant file name `zz_plant_e402.py` must not exist after the card. Remove it with `rm` only for that file you created; it was never committed.
- If the full-list run fails on today's tree, stop and report the hook, the file and the error; do not change source code in this card.

## self-review checklist

- [x] Scope is concrete and bounded (one config file, the hook wired to it; one verifiable property).
- [x] `context_files` covers the hook, the gate script, the scripts it calls, and the docs that describe the hook.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: a config validation, a full run, two planted regressions, a timing.
- [x] `pass_kind: functional`: observation contract present.
- [x] Sprint sweet spot: two code-path files (`.pre-commit-config.yaml`, `.githooks/pre-commit`) plus two description lines in docs; one concept.
