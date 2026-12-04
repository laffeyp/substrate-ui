# Analysis tooling and a green CI for substrate-ui — plan, round 2

*2026-12-03, round 2. Supersedes `superseded/PLAN-2026-12-03-analysis-tooling.md` and applies `REVIEW-2026-12-03-analysis-tooling-plan-r2.md`. Source: `../2026-12-02-substrate-ui-refactor/RESEARCH-2026-12-03-standard-analysis-tooling.md` ("Standard analysis tooling: what substrate and substrate-ui run, and the ten they do not"), applied to substrate-ui only. Method: `../../../../sdd-kit-3/AGENTS.md`. Each card below becomes a sprint card in `process/sprints/` under the next free number when it is drafted, from `../../../../sdd-kit-3/templates/SPRINT_CARD.md` with every section kept (`WORKING_AGREEMENT.md` "Documents"). These cards change configuration and emit no runtime signals, so each card's signal contract says that none fire, as the kit example's sprint 001 does.*

## Goal

Every check in the source document that applies to substrate-ui runs automatically, from one list: the fast checks in the pre-commit hook and in GitHub Actions, the slower ones in Actions alone, mutation testing from one script run by hand. Hosted CI passes, so those checks run on every push.

## Scope

The plan installs, configures and wires tools in substrate-ui. It changes no file in `../substrate`. It does not read the code to judge it. Each measuring tool lands with a baseline file that records what the tool reports on the day it lands. The gate fails only on a change that makes the count worse. Fixing what a baseline lists is refactor work, carded later from the tool's own output, mostly by the stages of `../2026-12-02-substrate-ui-refactor/SEQUENCE-2026-12-02-substrate-ui-refactor.md`.

Baselines follow the code they list. The suppressions file, the complexity baseline, the duplicate report, knip's ignores and dependency-cruiser's known violations name file paths, and the refactor moves code between files unchanged. A card that moves code carries the moved code's baseline entries to the new paths in the same commit, and its grade checks that no baseline's total rose. Re-running a tool's "suppress everything" command is not a way to carry entries, because it also baselines whatever new finding the card added.

Every card opens with a **Verify first** line: the first-party documentation the worker reads for the pinned version before writing any configuration. A flag, a config key or a default that the card names is checked there, not taken from this plan.

Every card that lands a gate proves the gate can fail: the worker plants the regression the card names, runs the gate, records the refusal in the Signal Report, and reverts the plant. A gate that baselines today's findings passes its first run whatever its configuration; only the plant shows it works (kit Addendum B4, "verify the verifier").

## Done when

- `gh run list -L 1` in substrate-ui reads `completed success` for a push that includes every card below.
- `.githooks/pre-commit` and `.github/workflows/ci.yml` run the hook's checks from one list, `.pre-commit-config.yaml`, so every check in the hook also runs in CI. The slower checks run in CI alone.
- The checks that run: tsc, the vocabulary parity check, the status-literal gate, `gen_kinds.py --check`, eslint, mypy on `server.py`, the pytest suite and the client specs (all present today); ruff and ruff format in the hook as well as CI; eslint in the hook as well as CI; plus ShellCheck, gitleaks, a complexity limit for TypeScript and Python, type-aware TypeScript lint, the React hooks rules, a reason on every ESLint suppression comment, `strict` for `electron/`, branch coverage with a floor for Python and for the client specs, coverage of changed lines, duplicate-code detection, dead-code detection for TypeScript and Python, import-graph rules for TypeScript, `npm audit`, Dependabot, CodeQL, GitHub secret scanning with push protection, and an Electron gate that asserts each window's security settings.
- `scripts/mutate_changed.sh` runs StrykerJS and mutmut over the files changed against `origin/main`.
- A new round of the runbook lists every check, where it runs, and the command to run it locally.

## Where substrate-ui starts

Read on 2026-12-03 from `.github/workflows/ci.yml`, `.githooks/pre-commit`, `package.json`, `eslint.config.mjs`, `tsconfig.json`, `electron/tsconfig.json`, `harness/tsconfig.json`, `gh run list`, `git rev-list` in both repositories, and `tsc -p electron --strict --noEmit`.

- Hosted CI has failed on every push since 2026-11-08; the last green run is `42445509673`. The last run, `46554805219` of 2026-12-01, failed in two jobs. The `web` job installs the kernel with `uv pip install -e .`, without the `dev` extras, and `npm run build` then fails at `uv run --project ../substrate mypy server.py` with `Failed to spawn: mypy`. The `lint` job failed on ruff `E402` in `scripts/read_trace.py`, which commit `b78bc87` fixes locally. `server-tests` passed.
- substrate-ui's `main` is 22 commits ahead of `origin/main`, two of them this plan's first round. The kernel's `main` is pushed: it went to GitHub three times between 18:29 and 18:46 on 2026-12-03, and `origin/main..main` reads 0. All three of those kernel runs failed on GitHub.
- The `server-tests` and `web` jobs check out `laffeyp/substrate` at its `main`, unpinned. That is the intended model: the workflow's header comment says CI "mirrors the documented local run model", and the refactor sequence keeps "substrate-ui's `main` working with the kernel's `main`".
- Both jobs install the kernel with `uv pip install`, which resolves from the requirements it is given rather than from `uv.lock`; uv's documentation names `uv sync` and `uv run` as the commands that use the lockfile. The kernel pins ruff (`ruff==0.15.17`) and leaves `mypy` and `coverage` unpinned, so CI runs the newest mypy while a local `uv run --project ../substrate` runs the locked one.
- The hook runs `npm run typecheck`, `npm run signals` and `../substrate/scripts/check_status_literals.sh`. CI runs ruff and ruff format (`uvx ruff@0.15.17`), the pytest suite, `gen_kinds.py --check`, `npm run build` (tsc for `web/`, `harness/` and `electron/`, mypy on `server.py`, eslint, vite), `npm run test:unit` and the parity check. Ruff runs only in CI; eslint runs only inside `npm run build`; tsc and the status-literal gate run in the hook and the build.
- ESLint lints `web/**/*.ts` and `web/**/*.tsx` with two rules, `id-length` and the envelope-kind literal ban. It ignores `harness/`, and `npm run lint` is `eslint web/`. It loads neither `typescript-eslint`'s shared configs nor the React hooks plugin.
- `tsconfig.json` sets `strict` for `web/`; `harness/tsconfig.json` extends it. `electron/tsconfig.json` does not set `strict`. Its `include` of `*.ts` covers six files. Under `--strict`, tsc reports 70 errors in four of them: `main.ts` 52, `menu.ts` 8, `preload.ts` 7, `build_commits.ts` 3. `invariants.ts` and `signals.gen.ts` report none.
- No `.pre-commit-config.yaml`, no `.github/dependabot.yml`, no `setup.cfg` or `pyproject.toml`, no coverage run, no duplicate, dead-code or audit step.
- Four shell scripts: `scripts/fetch-python-runtime.sh`, `scripts/relaunch.sh`, `scripts/release.sh`, `scripts/sync-kernel.sh`; and the shell hook `.githooks/pre-commit`.
- Python runs through the kernel's environment (`uv run --project ../substrate`). The Python tools substrate-ui uses today come from the kernel's `dev` extras, pinned locally by the kernel's `uv.lock`. A Python tool this plan adds runs at a pinned version through `uvx <tool>@<version>`, or through `uv run --project ../substrate --with <tool>==<version>` where it must import the code, so no kernel file changes. CI already runs ruff this way (`uvx ruff@0.15.17`). Node tools are `devDependencies`, pinned by `package-lock.json`.

## Wave A — CI green

**A1. CI installs the kernel's locked environment with its dev extras.** File: `.github/workflows/ci.yml`.
- Verify first: uv's documentation for `uv sync --locked` and `--extra`, the Python version it selects for the kernel (the jobs use 3.14 today), and whether a later `uv run` in the same directory keeps the extras installed.
- The install step of the `server-tests` and `web` jobs becomes `uv sync --locked --extra dev` in the kernel's checkout.
- Done: both steps read it; each job's log shows the mypy version that `../substrate/uv.lock` names; the hosted `web` job passes its build step after A3.

**A2. The local run of every CI step on a fresh checkout.** Run the runbook's "Build and install — no Apple" steps 1–7 to conclusion in a `git worktree` of substrate-ui's `HEAD` placed beside `../substrate`, after `npm ci` there. A worktree holds only committed files, so a file that exists on this machine and in no commit fails here as it would on GitHub (the kernel's CI fails for that reason today). Hosted CI has stopped at the build since 2026-11-08, so failures may sit behind the mypy step. Each one becomes its own card, fixed at its cause.
- Done: all seven exit 0 in the worktree.

**A3. Push and the hosted run.** CI tracks the kernel's `main`, so a hosted failure can come from either repository. A failure that comes from the kernel is named as such in the card's Signal Report and carded in the kernel, outside this plan. Pushing is on the kit's closed list of user-only acts (`AGENTS.md` "Questions only the user can answer"), so the card asks in chat once and continues with Wave B meanwhile. Watch the three jobs to conclusion; a failure seen only on GitHub becomes its own card.
- Done: `gh run list -L 1` reads `completed success`.

## Wave B — one list of checks

**B1. `.pre-commit-config.yaml`.** Files: `.pre-commit-config.yaml`, `.githooks/pre-commit`.
- Verify first: pre-commit's documentation for `repo: local` hooks, `language: system`, `pass_filenames` and `types_or`; its current release, which the card pins.
- Today's hook steps become `repo: local` hooks: `npm run typecheck`, `npm run signals`, the status-literal gate. They are joined by `npm run lint`, `uv run --project ../substrate ruff check`, `ruff format --check` and `python scripts/gen_kinds.py --check`. Each tool keeps the version its lockfile pins. The card measures the hook's run time before and after and records both in its Signal Report.
- `.githooks/pre-commit` keeps `core.hooksPath` and calls `uvx pre-commit@<version> run`.
- Done: a staged file with an `E402` is refused; a staged `const z = 1;` in `web/` is refused by `id-length`; `uvx pre-commit@<version> run --all-files` exits 0.

**B2. CI calls the list.** File: `.github/workflows/ci.yml`. The `lint` job's two ruff steps and the `web` job's `gen_kinds.py --check` and parity steps become one `pre-commit run --all-files` step in the `web` job, after its install steps: that job already has both checkouts, the kernel with `dev`, Node and `npm ci`, which the list's hooks need. `npm run build`, `npm run test:unit` and the pytest suite stay as they are.
- Done: the hook and CI run the same hook ids; hosted run green.

**B3. ShellCheck.** Files: `.pre-commit-config.yaml`, then the scripts it flags, one card per two scripts.
- Verify first: the `shellcheck-py` pre-commit hook and its pinned release tag.
- Covers the four scripts in `scripts/` and `.githooks/pre-commit`.
- Done: a staged script with an unquoted `$1` in a command argument is refused; the hook passes on `--all-files`.

**B4. gitleaks.** File: `.pre-commit-config.yaml`.
- Verify first: gitleaks's own `.pre-commit-hooks.yaml` at the pinned tag (the source document quotes `gitleaks git --pre-commit --redact --staged` from a practitioner write-up, not from the project).
- Staged changes in the hook; the pushed commits in CI.
- Done: a staged test secret is refused; the CI step passes on the history.

## Wave C — tighter settings on the checks that already run

No new tool in this wave except the hooks plugin: each card changes the configuration of ESLint, tsc or ruff.

**C1a. A complexity limit for TypeScript.** Files: `eslint.config.mjs`, `eslint-suppressions.json`.
- Verify first: ESLint's `complexity` rule and its bulk-suppressions feature (`--suppress-rule`, `--prune-suppressions`) for the pinned ESLint 10.
- `complexity` at 10, McCabe's limit as the source document gives it. Today's functions over 10 go into the suppressions file, which is the baseline; a new function over 10 fails lint.
- Runs in: the hook (B1's `npm run lint`) and CI.
- Done: a planted function in `web/` at complexity 11 is refused; `npm run lint` exits 0 on the tree.

**C1b. A complexity limit for Python.** Files: `scripts/check_complexity.py`, `scripts/complexity_baseline.json`; one entry in `.pre-commit-config.yaml`.
- Verify first: ruff's `C901` rule, `lint.mccabe.max-complexity` and its JSON output format for ruff 0.15.17.
- `scripts/check_complexity.py` runs `ruff check --select C901 --output-format json` with `max-complexity` 10 over `server.py`, `session_errors.py`, `demo_topologies.py`, `substrate_boundary.py`, `signals_gen.py`, `gen_demo_records.py` and `scripts/*.py`. The baseline is keyed by file path and qualified function name. The script fails on a function over 10 that is not in the baseline, and on a baselined function whose complexity rose; a baselined function that drops to 10 or below leaves the baseline.
- Runs in: the hook and CI.
- Done: a planted function at complexity 11 is refused; a baselined function raised by one branch is refused; the script exits 0 on the tree.

**C2. Type-aware TypeScript lint and the React hooks rules.** Files: `eslint.config.mjs`, `package.json` and `package-lock.json` (`typescript-eslint`, `eslint-plugin-react-hooks`), the suppressions file.
- Verify first: typescript-eslint's `recommended-type-checked` config and its `parserOptions.projectService`; react.dev's page for `eslint-plugin-react-hooks` and the flat-config export of its pinned version.
- `recommended-type-checked` and the hooks plugin's `rules-of-hooks` and `exhaustive-deps` turn on for `web/`. Existing reports go into the suppressions file.
- Runs in: the hook and CI, through `npm run lint`. The card records the hook's run time, since type-aware rules read the whole program.
- Done: a planted unhandled promise and a planted `useEffect` with a missing dependency are each refused; `npm run lint` exits 0 on the tree.

**C2b. A reason on every ESLint suppression comment.** File: `.pre-commit-config.yaml`.
- Verify first: ESLint's documentation for descriptions on directive comments (the text after `--`) in ESLint 10.
- A local hook greps `web/`, `harness/` and `electron/` for an `eslint-disable` comment with no `--` reason and fails on one, as the kernel's hook refuses a `noqa: BLE001` with no rationale (`../substrate/.githooks/pre-commit` line 22). A suppression added after C2 lives at its site with its reason; the bulk suppressions file holds only the baseline.
- Runs in: the hook and CI.
- Done: a planted `// eslint-disable-next-line id-length` with no reason is refused; the same line with `-- <reason>` passes.

**C3. ESLint over `harness/`.** Files: `eslint.config.mjs`, `package.json` (`lint` becomes `eslint web/ harness/`). `harness/` leaves `ignores` and takes the rules C1a and C2 set, with its reports in the suppressions file. The gates are code that grades the app; the kit's Addendum A4 holds them to the same bar.
- Done: a planted `const z = 1;` in a `harness/` file is refused; `npm run lint` exits 0 on the tree.

**C4. `strict` for `electron/`.** Files: one card per file that tsc reports under `--strict`, then `electron/tsconfig.json`.
- On 2026-12-03 `tsc -p electron --strict --noEmit` reports 70 errors: `main.ts` 52, `menu.ts` 8, `preload.ts` 7, `build_commits.ts` 3. Each of the four files gets a card that fixes its errors; the card re-runs the command first and records the count in its Signal Report.
- The last card sets `strict: true` in `electron/tsconfig.json`.
- Done: `electron/tsconfig.json` sets `strict: true`; `npm run build` exits 0; a planted untyped parameter in `electron/menu.ts` is refused by `tsc -p electron`, the step `npm run build` runs for `electron/`.

**C5. mypy `--strict` on the new server modules.** File: the mypy configuration the build reads.
- Verify first: where mypy's configuration for `server.py` lives, given that it runs as `uv run --project ../substrate mypy server.py`; mypy's per-module `strict` overrides.
- Each module the refactor's stage 4 (the server split) creates is checked with `--strict` from the day it exists. `server.py` keeps today's flags until the split empties it. Stage 4's cards carry this rule.

## Wave D — new measuring tools

**D1. Python coverage and coverage of changed lines.** Files: `.github/workflows/ci.yml`, `.coveragerc`.
- Verify first: coverage.py's `--branch`, `--rcfile`, `[run] source` and `fail_under`; diff-cover's `--compare-branch` and `--fail-under`.
- The `server-tests` job runs `coverage run --rcfile=../substrate-ui/.coveragerc --branch -m pytest ../substrate-ui/tests`, then `coverage report` and `coverage xml`. `coverage` is in the kernel's `dev` extras and, after A1, at the locked version. `fail_under` is the measured total, rounded down. `uvx diff-cover@<version>` gates changed lines; the card sets the figure and cites the published source it takes it from.
- Runs in: CI.
- Done: a planted function with no test, on a branch, fails diff-cover; the job passes on `main`.

**D2. Coverage of the client specs.** Files: `package.json` (`test:unit`), `.github/workflows/ci.yml`.
- Verify first: Node's test-runner coverage flags and threshold flags in Node 22, which CI runs (`setup-node` `node-version: "22"`; this machine runs v25.9.0), and whether coverage maps back to the `.ts` sources when the specs run through `tsx`. diff-cover's support for LCOV reports.
- The specs run with coverage on, thresholds at today's measured levels, and an LCOV report fed to diff-cover beside D1's.
- Coverage of the Electron gates (Chromium coverage through Playwright) is a separate, larger job and is not in this card.
- Done: a planted untested exported function in `web/app/derive/`, on a branch, fails diff-cover; `npm run test:unit` exits 0 on `main`.

**D3. Duplicate code.** Files: `.jscpd.json`, `package.json` and `package-lock.json` (`jscpd`).
- Verify first: jscpd's npm page for the pinned major version: its formats, `threshold`, `ignore` and report options.
- jscpd covers `web/`, `electron/`, `harness/`, the top-level Python modules and `scripts/`. One tool reads both languages here, where the kernel, which has no Node, uses pylint. The threshold is today's duplicated-lines percentage, from the first run.
- Runs in: CI.
- Done: a planted copy of an existing function fails the threshold; the card records the smallest copy, in lines, that fails, so the next reader knows the gate's resolution.

**D4. Dead TypeScript: knip.** Files: `knip.json`, `package.json` and `package-lock.json`.
- Verify first: knip's documentation for entry files, `project` globs, and how it treats `npx tsx` scripts in `package.json`.
- Entry files: `web/reveal.ts`, `electron/main.ts`, `electron/preload.ts`, the `harness/` scripts that `package.json` runs, `web/vm/tools/check-vocabulary-parity.ts`, and the spec globs. What knip reports on the first run is the baseline, held in its ignore configuration with a reason per entry.
- Runs in: CI.
- Done: a planted exported function that nothing imports is reported and fails the step; the step passes on the tree.

**D5. Dead Python: vulture.** Files: `vulture_whitelist.py`, `.pre-commit-config.yaml`.
- Verify first: vulture's README for `--min-confidence`, its confidence table, whitelists and its current release, which the card pins.
- `uvx vulture@<version>` over the top-level Python modules and `scripts/` at `--min-confidence 60`, the level at which vulture reports unused functions, classes, methods and variables (its README gives them 60%; imports 90%, unused arguments and unreachable code 100%). The whitelist has two parts: names reached only by string, such as the HTTP route handlers in `server.py`, each with a comment saying why; and the first run's remaining findings as the dated baseline.
- Runs in: the hook and CI.
- Done: a planted unused function is refused; the hook passes on `--all-files`.

**D6. Import-graph rules for TypeScript.** Files: `.dependency-cruiser.cjs`, `package.json` and `package-lock.json`, the known-violations file.
- Verify first: dependency-cruiser's `--init`, the `no-circular` rule, and its known-violations baseline (`--ignore-known`) for the pinned version; the open issue on type-only imports and `no-circular` that the source document names.
- The card lands `no-circular` over `web/`, `electron/` and `harness/` with today's cycles as known violations. Forbidden-edge rules ("`web/app/derive` imports nothing from `web/app/editor`") are added by the refactor card that fixes each boundary, not here.
- Runs in: the hook and CI.
- Done: a planted two-module cycle is refused; the check passes on the tree.

**D7. Dependency audit and Dependabot.** Files: `.github/workflows/ci.yml`, `.github/dependabot.yml`.
- Verify first: `npm audit`'s `--audit-level` and `--omit`; GitHub's Dependabot documentation for the `npm` and `github-actions` ecosystems.
- CI runs `npm audit` over `package-lock.json`. substrate-ui's Python dependencies are the kernel's `uv.lock`, which lives in `../substrate` and is outside this plan.
- `dependabot.yml` covers `npm` and `github-actions`, weekly. Electron is a `devDependency`, so its updates arrive here.
- The bundled CPython (3.14.4, from `scripts/fetch-python-runtime.sh`) is outside every scanner here; the card records that in the runbook round of Wave F.
- A finding is fixed by a lock bump in its own card.
- Done: the audit step runs in the hosted job and its findings, if any, are each carded; Dependabot's first run appears for both ecosystems.

**D8a. Mutation testing for TypeScript, by hand.** Files: `stryker.config.json`, `scripts/mutate_changed.sh`; `package.json` and `package-lock.json` (StrykerJS and its TypeScript checker plugin).
- Verify first: which StrykerJS test runner fits `npx tsx --test` with `node:test` (its documentation lists the runners, including a command runner); the TypeScript checker plugin.
- The script lists the TypeScript files changed against `origin/main` and runs StrykerJS on them with the specs.
- Runs in: by hand. It is too slow for each commit (Petrović and Ivanković, ICSE-SEIP 2018).
- Done: on a branch that changes one file under `web/app/derive/`, the script prints a mutation score for that file.

**D8b. Mutation testing for Python, by hand.** Files: `setup.cfg` (`[mutmut]`), `scripts/mutate_changed.sh`.
- Verify first: mutmut's configuration keys (`source_paths`, `also_copy`, `pytest_add_cli_args_test_selection`) and command line for the version the card pins (3.10.0 on PyPI on 2026-12-03); whether it runs under `uv run --project ../substrate --with mutmut==<version>`.
- `setup.cfg` is the configuration file, because substrate-ui has no `pyproject.toml` and adding one would make the directory look like a Python project to tools that reach it only through `--project ../substrate`. `source_paths` names the top-level modules, which sit at the repository root rather than under `src/`; `also_copy` carries the root modules the tests import without mutating them, such as `gen_demo_records.py` (`tests/conftest.py` line 126).
- The script's Python half runs mutmut on the changed Python files with `tests/`.
- Done: on a branch that changes one function in `session_errors.py`, the script prints a mutation score for it.

**D9. GitHub-side scanning.** No files.
- Turn on, for `laffeyp/substrate-ui` through `gh api`: CodeQL default setup (JavaScript/TypeScript and Python), secret scanning with push protection, Dependabot alerts and Dependabot security updates. The repository is public, so each is free (GitHub's documentation, cited in the source document).
- Done: `gh api` reads each setting back as enabled; the first CodeQL analysis completes.

## Wave E — the Electron security settings

Electronegativity automated Electron's security checklist and is archived; its README names ElectroNG as the successor. ElectroNG's terms were not checked, and this plan does not adopt it. The checks that can be read from a running app become a gate.

**E1. The window-settings gate.** File: `harness/shakeout/electron_security.ts`; `package.json` (`gates:electron`).
- Verify first: Electron's security checklist (electronjs.org, "Security") for Electron 44, and the `webContents` method that returns a window's effective `webPreferences` in that version.
- The gate opens the app, enumerates its windows and asserts, per window: `contextIsolation` on, `sandbox` on, `nodeIntegration` off, `webSecurity` on. `electron/main.ts` lines 738–744 set all four today. The existing `csp_holds` gate already covers the Content Security Policy item.
- Runs in: `gates:electron`, and in the gate runner from refactor stage 0 once it exists.
- Done: the gate passes on today's build; a build with `sandbox: false` planted in `electron/main.ts` fails it; the plant is reverted.

**E2. The rest of the checklist, recorded.** File: `REVIEW-YYYY-MM-DD-electron-security-checklist.md` in this folder. The checklist's items that no gate can read (permission handlers, navigation and new-window limits, IPC sender validation) are checked once against `electron/main.ts` and `electron/preload.ts`, and the review is recorded. It is redone when either file changes; the runbook round of Wave F names that trigger.

## Wave F — the record

**F1.** The runbook's next round, `RUNBOOK-YYYY-MM-DD-project-r11.md` (r10 moves to `process/archive/`, per `WORKING_AGREEMENT.md` "Documents"), lists every check, where it runs (hook, CI, by hand), its baseline file, and the command to run it locally. `WORKING_AGREEMENT.md` gains the rule that baselines follow moved code (this plan's Scope), so refactor cards read it. Each card that adds a dependency updates `WORKING_AGREEMENT.md`'s permitted list in the same card (`AGENTS.md`, "What you should never do").

## Decisions settled on the grounds

The card that applies each one appends it to `BLACKBOARD.md` as an `agent-resolved` entry.

- Baselines and suppressions files instead of inline disables for complexity, lint, duplication, dead code and cycles. Grounds: the refactor's stages edit the same files (`SEQUENCE-2026-12-02-substrate-ui-refactor.md`); the source document's ratchet recommendation.
- A card that moves code carries the moved code's baseline entries in the same commit. Grounds: ESLint matches suppressions by file path and fails on unused ones (eslint.org, "Bulk Suppressions"); the refactor's port rule moves code unchanged (`SEQUENCE-2026-12-02-substrate-ui-refactor.md`, "The port rule").
- Each gate is shown to refuse a planted regression before its card closes. Grounds: kit Addendum B4 and A4; a baseline makes the first run pass by construction.
- `pre-commit` with `repo: local` hooks. Grounds: one list for hook and CI (the source document's finding that ruff ran only in CI); the kernel's `uv.lock`, this repository's `package-lock.json` and the pinned `uvx` versions keep the versions.
- CI installs the kernel with `uv sync --locked --extra dev`. Grounds: uv's documentation names `uv sync` and `uv run` as the commands that use the lockfile; the kernel leaves mypy and coverage unpinned in `pyproject.toml`.
- CI tracks the kernel's `main` rather than a pinned commit. Grounds: `ci.yml`'s header comment ("mirrors the documented local run model"); the refactor sequence keeps substrate-ui's `main` working with the kernel's `main`.
- New Python tools run through `uvx` or `uv run --with` at a pinned version. Grounds: the plan changes no file in `../substrate`; CI already runs `uvx ruff@0.15.17`.
- jscpd for duplicates. Grounds: substrate-ui is mostly TypeScript and has Node; jscpd reads both languages (its npm page, checked in D3).
- vulture at `--min-confidence 60` with a whitelist and a baseline. Grounds: vulture's README gives unused functions 60%, so a higher level never reports them; ruff's `F401` already reports unused imports.
- `strict` for `electron/` fixed per file rather than baselined. Grounds: tsc has no per-error baseline; four files carry the 70 errors.
- mutmut configured in `setup.cfg`. Grounds: mutmut reads `setup.cfg` or `pyproject.toml` (its README); substrate-ui has neither, and a `pyproject.toml` would change how tools see the directory.
- mypy `--strict` arrives with the server split rather than on `server.py` now. Grounds: refactor stage 4 splits `server.py`; the ratchet rule applies new code from its first day.
- The Electron checklist is a gate where the setting is readable at runtime and a recorded review only where it is not. Grounds: Electronegativity is archived (its README); kit Addendum A7 (structural assertions live in the gated harness).

## Order

A1 → A2 → A3, then B1 → B2 → B3 → B4. Wave C and Wave D cards follow in any order once B2 lands, except that C2b and C3 follow C2, and C4's last card follows its four file cards. Then D9, E1, E2 and F1.

Cards that edit `package.json` sequence after the refactor's stage-0 card that adds the gate runner, or rebase on it, because both edit `gates:electron` and the `scripts` block.

Each card is drafted to the sprint-card template, built by a fresh worker that reads the whole kit, and graded by reading its configuration, running the gate it names, and confirming the planted regression was refused.
