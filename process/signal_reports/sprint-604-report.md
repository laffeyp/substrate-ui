# SIGNAL_REPORT — Sprint 604

Logs: `runs/packaged/sprint-604-20261203T211820/` (git-ignored, as for 600, 601 and 603), each ending `exit=<n>`.

## 1. Observed

### scope_confirmation

> `.github/workflows/ci.yml` runs `.pre-commit-config.yaml`, the seven-hook list from sprint 603, as one step of the `web` job, `uvx pre-commit@4.7.0 run --all-files`, placed after `npm ci`. The `lint` job and the `web` job's `gen_kinds.py --check` and vocabulary-parity steps are removed, because the list runs all four checks. `npm run build`, `npm run test:unit` and the `server-tests` job are untouched. `.pre-commit-config.yaml` is untouched. No commit, no BLACKBOARD edit.

### work_performed

- Read the card, its context files in full (the workflow, the list, `.githooks/pre-commit`, `WORKING_AGREEMENT.md`, plan r2) and the kit's `AGENTS.md` and `SIGNAL_REPORT.md` template.
- Fetched pre-commit's and GitHub's documentation and read the claims the card names (sources below).
- Edited `.github/workflows/ci.yml` four ways: removed the `lint` job; replaced the `web` job's `gen_kinds.py --check` step with the list step, placed after `npm ci`; removed the trailing parity step; renamed the `web` job and rewrote the header comment's job list (see Delta for the rewording of a history line).
- Ran every command the card lists, with logs; ran actionlint 1.7.12 from its official Docker image.

### signal_trace

None. The card changes CI configuration and fires no tag from `web/vm/signals/versions/current.json`. The vocabulary parity check ran inside the list as hook `signals` (Passed).

### signal_trace_tags

None.

### Sources verified (Verify first)

- `https://pre-commit.com/`, "pre-commit run" options: "`--show-diff-on-failure`: when hooks fail, run git diff directly afterward"; "`pre-commit run --all-files`: run all the hooks against all the files. This is a useful invocation if you are using pre-commit in CI." The step uses the second form alone. `--show-diff-on-failure` is not added: none of the seven hooks rewrites a file (`ruff format --check`, `tsc --noEmit`, `gen_kinds.py --check`), so the diff it prints would be empty.
- `https://pre-commit.com/`, section "unsupported": "new in 4.4.0: previously language: system ... This hook type will not be given a virtual environment to work with – if it needs additional dependencies the consumer must install them manually." So the runner must supply every tool a hook calls: `npm`/`npx` and `node` (setup-node, `npm ci`), `uv` (setup-uv), `bash` (ubuntu-latest), `git` (the checkout). The hook cwd is the repository root, `substrate-ui/`, so `../substrate` resolves to the sibling checkout. All of these exist in the `web` job before the list step; the `lint` job had none of them but uv, which is why it could not host the list.
- `https://pre-commit.com/`, the hooks' `minimum_pre_commit_version: '4.7.0'` matches the pin on the step.
- `https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax`, `jobs.<job_id>.steps[*].working-directory`: "you can specify the working directory of where to run the command"; the list step sets `working-directory: substrate-ui`.
- Same page, `defaults.run.shell` table: Linux/macOS with `shell` unspecified runs `bash -e {0}`; `bash -eo pipefail` applies only when `shell: bash` is named ("When `shell: bash` is specified, `-o pipefail` is also applied"). The card says the default carries `pipefail`; the documentation says it does not. The list step is a single command with no pipe, so exit status is not affected; no step in the file was changed to depend on `pipefail`.
- actionlint: `https://github.com/rhysd/actionlint/blob/main/docs/install.md` lists brew, Go, Nix, asdf, mise, Scoop, Chocolatey and the Docker image; no `uvx` or `npx` route. `https://raw.githubusercontent.com/rhysd/actionlint/main/docs/usage.md` gives `docker run --rm -v $(pwd):/repo --workdir /repo rhysd/actionlint:latest -color` and names `actionlint:{version}` tags. Latest release read from `https://api.github.com/repos/rhysd/actionlint/releases/latest`: `v1.7.12`. Nothing added as a dependency.

---

## 2. Expected

> The card declares `Emits: None`. No tag was expected to fire, and none did. The list was expected to print seven lines ending `Passed`, one per hook id in `.pre-commit-config.yaml`.

---

## 3. Delta

### dual_contract_self_grade

**signal contract:** no tags declared, none fired. Pass.

**artifact contract:**

- `process/signal_reports/sprint-604-report.md` — this file; exists. [pass]
- `.github/workflows/ci.yml` modified: `git diff --stat` reads `1 file changed, 14 insertions(+), 23 deletions(-)` before the final comment reword; diff in `05-ci-diff.log`. `git status --short` shows no other tracked file modified; `git diff --stat -- .pre-commit-config.yaml` prints nothing. [pass]
- `grep -c 'pre-commit@4.7.0 run --all-files' .github/workflows/ci.yml` prints `1`. [pass]
- `grep -c 'uvx ruff' .github/workflows/ci.yml` prints `0`. [pass; see note below]
- `grep -c 'check-vocabulary-parity' ...` prints `0`; `grep -c 'gen_kinds.py --check' ...` prints `0`. [pass]
- The list step's `working-directory` is `substrate-ui` and it follows the `npm ci` step (step order from the YAML: Check out substrate-ui, Check out substrate, Install uv, Install substrate, Set up Node, Install web deps, The pre-commit list, Build, Client unit specs). [pass]
- `uvx --with pyyaml python -c "import yaml; yaml.safe_load(open('.github/workflows/ci.yml'))"` — exit 0; jobs `['server-tests', 'web']` (`02-yaml.log`). [pass]

**commands:**

| command | exit | evidence |
|---|---|---|
| YAML parse (above) | 0 | `02-yaml.log` |
| `uvx pre-commit@4.7.0 run --all-files -v` | 0 | `03-precommit.log`: `typecheck`, `signals`, `status-literals`, `eslint`, `ruff-check`, `ruff-format`, `gen-kinds` each `Passed` |
| `docker run --rm rhysd/actionlint:1.7.12 -version` | 0 | `04-actionlint.log`: `1.7.12`, go1.26.1 |
| `docker run --rm -v <repo>:/repo --workdir /repo rhysd/actionlint:1.7.12 -color=false .github/workflows/ci.yml` | 0 | `04-actionlint.log`: no findings printed |

The local list run used `-v` to print hook ids on a passing run; the CI step runs without it, and pre-commit prints the seven `Passed` lines either way.

`04a-actionlint-first-attempt.log`: the first `docker run` failed with exit 125, `request returned 500 Internal Server Error ... /containers/create`, from the Docker daemon before the image was local. The next call pulled `rhysd/actionlint:1.7.12` and ran exit 0. The cause is the daemon's create call on a not-yet-pulled image, not the workflow; both commands were then re-run for the clean log above.

**Ruff version CI runs.** `../substrate/uv.lock` line 2492-2493: `name = "ruff"` / `version = "0.15.17"`. The list runs ruff through `uv run --project ../substrate`, so CI's ruff is 0.15.17, the version the removed `uvx ruff@0.15.17` steps pinned.

**Notes on the content assertions.**

- The first draft of the new header comment repeated `uvx ruff`, `gen_kinds.py --check` and the `run --all-files` command, which made the card's greps read 1, 1 and 2. The comment was reworded to name hooks by id, and one history line from sprint 106 that said "an unpinned `uvx ruff`" was reworded to "ruff fetched through uvx with no version" so the `uvx ruff` count reads 0 as the card asks. That line is now over 100 columns; it was not reflowed.
- The `web` job's `name:` changed from `web (generated kinds, build, client specs, vocabulary)` to `web (the pre-commit list, build, client specs)`, because two of the four things in the old name moved into the list. A branch-protection rule that requires the old check name would stop matching; none is recorded in the repository.
- The `lint` job's name `lint (ruff, pinned)` no longer exists as a check on GitHub for the same reason.

**invariants:**

- Every check CI ran before still runs: ruff check, ruff format check, `gen_kinds.py --check`, the vocabulary parity check (four, through the list), plus `npm run build`, `npm run test:unit` (which also runs `npm run signals`) and the `server-tests` pytest run, unchanged. [pass]
- Ruff stays 0.15.17 (above). [pass]
- `.pre-commit-config.yaml` not changed. [pass]

**Not observed here (named in the card).** The hosted run: whether `uvx pre-commit@4.7.0` resolves a Python on the runner, whether `uv run --project ../substrate ruff` keeps the `dev` extras that the preceding `uv sync --locked --extra dev` installed (the build step's `uv run ... mypy` relies on the same behaviour), and whether the kernel's `origin/main` carries `scripts/check_status_literals.sh` (it does: commit `0758514f` is contained in `origin/main`). The Supervisor reads the hosted `web` job after the push; the list step should print the seven ids, each `Passed`.

No planted regression was run: this card lands no new gate; the list's refusals were planted in sprint 603.

**overall:** pass

### blackboard_append

Not written; the Supervisor commits and appends. Suggested `built` entry:

```
- **2026-12-03 built** — Sprint 604 (ci-runs-the-list) closed. Files: .github/workflows/ci.yml (lint job removed; the web job runs `uvx pre-commit@4.7.0 run --all-files` after npm ci; gen_kinds and parity steps removed), process/signal_reports/sprint-604-report.md. Dual contract: pass. Local list run: seven hooks Passed. actionlint 1.7.12 (official Docker image): exit 0. Hosted run pending the push.
```

---

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:**

> No signals fired; the card emits none. The list's own run printed seven hook ids in file order, `typecheck`, `signals`, `status-literals`, `eslint`, `ruff-check`, `ruff-format`, `gen-kinds`, each `Passed`, exit 0.

**Observations:**

- **Payload anomaly (documentation vs card):** the card says the default shell is `bash -e` with `pipefail`; GitHub's table says the unspecified default is `bash -e {0}` and only an explicit `shell: bash` adds `-o pipefail`. Disposition: recorded here; no step in the job pipes, so nothing depends on it.
- **Timing surprise:** none measured; the card asks for no timing.
- **Vocabulary gap, missing pair, order violation, tone trace:** none.

### status_and_blockers

> status: complete

### artifact_payloads

```diff
# path: .github/workflows/ci.yml  (git diff, 05-ci-diff.log; ci.yml is 91 lines after the edit)
```

The full diff is in `runs/packaged/sprint-604-20261203T211820/05-ci-diff.log`; the final text of the changed regions is:

```yaml
# path: .github/workflows/ci.yml (header comment, appended after the sprint 106 paragraph)
# Sprint 604: the commit hook and CI read one list of checks, .pre-commit-config.yaml. The `web` job
# runs it as one step over the whole tree: typecheck, signals, status-literals, eslint, ruff-check,
# ruff-format and gen-kinds. That replaced the `lint` job (a pinned ruff check and a format check,
# run without the kernel) and the `web` job's separate generated-kinds and vocabulary-parity steps.
# Ruff now runs through `uv run --project ../substrate`, so CI runs the ruff that ../substrate/uv.lock
# pins (0.15.17), the same as the hook does. Jobs: `server-tests` (pytest against the real kernel)
# and `web` (the list, the build, the client specs).

# path: .github/workflows/ci.yml (web job, changed part)
  web:
    name: web (the pre-commit list, build, client specs)
    ...
      - name: Install web deps (pinned by package-lock)
        working-directory: substrate-ui
        run: npm ci
      # The list the commit hook runs (.pre-commit-config.yaml), over the whole tree. Its hooks call
      # npm and uv, which the steps above installed, and read ../substrate, the checkout beside this one.
      - name: The pre-commit list (every hook, whole tree)
        working-directory: substrate-ui
        run: uvx pre-commit@4.7.0 run --all-files
      - name: Build (tsc, eslint, vite)
        working-directory: substrate-ui
        run: npm run build
      - name: Client unit specs
        working-directory: substrate-ui
        run: npm run test:unit
```
