# Analysis tooling and a green CI for substrate-ui — plan

*2026-12-03, round 1. Source: `../2026-12-02-substrate-ui-refactor/RESEARCH-2026-12-03-standard-analysis-tooling.md` ("Standard analysis tooling: what substrate and substrate-ui run, and the ten they do not"), applied to substrate-ui only. Method: `../../../../sdd-kit-3/AGENTS.md`. Each card below becomes a sprint card in `process/sprints/` under the next free number when it is drafted, from `../../../../sdd-kit-3/templates/SPRINT_CARD.md` with every section kept (`WORKING_AGREEMENT.md` "Documents").*

## Goal

Every check in the source document that applies to substrate-ui runs automatically, from one list: the fast checks in the pre-commit hook and in GitHub Actions, the slower ones in Actions alone, mutation testing from one script run by hand. Hosted CI passes, so those checks run on every push.

## Scope

The plan installs, configures and wires tools in substrate-ui. It changes no file in `../substrate`. It does not read the code to judge it. Each measuring tool lands with a baseline file that records what the tool reports on the day it lands. The gate fails only on a change that makes the count worse. Fixing what a baseline lists is refactor work, carded later from the tool's own output, mostly by the stages of `../2026-12-02-substrate-ui-refactor/SEQUENCE-2026-12-02-substrate-ui-refactor.md`.

Every card opens with a **Verify first** line: the first-party documentation the worker reads for the pinned version before writing any configuration. A flag, a config key or a default that the card names is checked there, not taken from this plan.

## Done when

- `gh run list -L 1` in substrate-ui reads `completed success` for a push that includes every card below.
- `.githooks/pre-commit` and `.github/workflows/ci.yml` run their checks from one list, `.pre-commit-config.yaml`, so no check runs in one place and is missing from the other.
- The checks that run: tsc, the vocabulary parity check, the status-literal gate, `gen_kinds.py --check`, eslint, mypy on `server.py`, the pytest suite and the client specs (all present today); ruff and ruff format in the hook as well as CI; plus ShellCheck, gitleaks, a complexity limit for TypeScript and Python, type-aware TypeScript lint, the React hooks rules, `strict` for `electron/`, branch coverage with a floor for Python and for the client specs, coverage of changed lines, duplicate-code detection, dead-code detection for TypeScript and Python, import-graph rules for TypeScript, `npm audit`, Dependabot, CodeQL, GitHub secret scanning with push protection, and an Electron gate that asserts each window's security settings.
- `scripts/mutate_changed.sh` runs StrykerJS and mutmut over the files changed against `origin/main`.
- A new round of the runbook lists every check, where it runs, and the command to run it locally.

## Where substrate-ui starts

Read on 2026-12-03 from `.github/workflows/ci.yml`, `.githooks/pre-commit`, `package.json`, `eslint.config.mjs`, `tsconfig.json`, `electron/tsconfig.json`, `harness/tsconfig.json`, and `gh run list`.

- Hosted CI has failed on every push since 2026-11-08. The last run, `46554805219` of 2026-12-01, failed. The `web` job installs the kernel with `uv pip install -e .`, without the `dev` extras, and `npm run build` then fails at `uv run --project ../substrate mypy server.py` with `Failed to spawn: mypy`. The `lint` job failed on ruff `E402` in `scripts/read_trace.py`, which commit `b78bc87` fixes locally.
- `main` is 20 commits ahead of `origin/main`. The `server-tests` and `web` jobs check out `laffeyp/substrate` from GitHub, so CI tests substrate-ui against the kernel's pushed `main`, which is 62 commits behind the kernel's local `main`.
- The hook runs `npm run typecheck`, `npm run signals` and `../substrate/scripts/check_status_literals.sh`. CI runs ruff and ruff format (`uvx ruff@0.15.17`), the pytest suite, `gen_kinds.py --check`, `npm run build` (tsc for `web/`, `harness/` and `electron/`, mypy on `server.py`, eslint, vite), `npm run test:unit` and the parity check. Ruff runs only in CI; tsc and the status-literal gate run only in the hook and the build.
- ESLint lints `web/**/*.ts` and `web/**/*.tsx` with two rules, `id-length` and the envelope-kind literal ban. It ignores `harness/` and loads neither `typescript-eslint`'s shared configs nor the React hooks plugin.
- `tsconfig.json` sets `strict` for `web/` and `tools/`; `harness/tsconfig.json` extends it. `electron/tsconfig.json` does not set `strict`.
- No `.pre-commit-config.yaml`, no `.github/dependabot.yml`, no coverage run, no duplicate, dead-code or audit step.
- Four shell scripts: `scripts/fetch-python-runtime.sh`, `scripts/relaunch.sh`, `scripts/release.sh`, `scripts/sync-kernel.sh`; and the shell hook `.githooks/pre-commit`.
- Python runs through the kernel's environment (`uv run --project ../substrate`). The Python tools substrate-ui uses today come from the kernel's `dev` extras, pinned by the kernel's `uv.lock`. A Python tool this plan adds runs at a pinned version through `uvx <tool>@<version>`, or through `uv run --project ../substrate --with <tool>==<version>` where it must import the code, so no kernel file changes. CI already runs ruff this way (`uvx ruff@0.15.17`). Node tools are `devDependencies`, pinned by `package-lock.json`.

## Wave A — CI green

**A1. The web job installs the kernel's dev extras.** File: `.github/workflows/ci.yml`.
- Verify first: the kernel's `pyproject.toml` `dev` extras list `mypy`.
- The `web` job's install step becomes `uv pip install -e ".[dev]"`, as the `server-tests` job already does.
- Done: the step reads `.[dev]`; the hosted `web` job passes its build step after A3.

**A2. The local run of every CI step on a clean tree.** Run the runbook's "Build and install — no Apple" steps 1–7 to conclusion. Hosted CI has stopped at the build since 2026-11-08, so failures may sit behind the mypy step. Each one becomes its own card, fixed at its cause.
- Done: all seven exit 0.

**A3. Push and the hosted run.** CI checks out `laffeyp/substrate` from GitHub, so the run tests substrate-ui's 20 commits against the kernel's pushed `main`; a failure that comes from a kernel commit not yet pushed is named as such in the card's Signal Report. Pushing is on the kit's closed list of user-only acts (`AGENTS.md` "Questions only the user can answer"), so the card asks in chat once and continues with Wave B meanwhile. Watch the three jobs to conclusion; a failure seen only on GitHub becomes its own card.
- Done: `gh run list -L 1` reads `completed success`.

## Wave B — one list of checks

**B1. `.pre-commit-config.yaml`.** Files: `.pre-commit-config.yaml`, `.githooks/pre-commit`.
- Verify first: pre-commit's documentation for `repo: local` hooks, `language: system`, `pass_filenames` and `types_or`; its current release, which the card pins.
- Today's hook steps become `repo: local` hooks: `npm run typecheck`, `npm run signals`, the status-literal gate. They are joined by `uv run --project ../substrate ruff check`, `ruff format --check` and `python scripts/gen_kinds.py --check`. Each tool keeps the version its lockfile pins.
- `.githooks/pre-commit` keeps `core.hooksPath` and calls `uvx pre-commit@<version> run`.
- Done: a staged file with an `E402` is refused by the hook; `uvx pre-commit@<version> run --all-files` exits 0.

**B2. CI calls the list.** File: `.github/workflows/ci.yml`. The `lint` job's two ruff steps and the `web` job's `gen_kinds.py --check` and parity steps become one `pre-commit run --all-files` step in a job that checks out both repositories, since the status-literal gate lives in `../substrate/scripts/`. `npm run build`, `npm run test:unit` and the pytest suite stay as they are.
- Done: the hook and CI run the same hook ids; hosted run green.

**B3. ShellCheck.** Files: `.pre-commit-config.yaml`, then the scripts it flags, one card per two scripts.
- Verify first: the `shellcheck-py` pre-commit hook and its pinned release tag.
- Covers the four scripts in `scripts/` and `.githooks/pre-commit`.
- Done: the hook passes on `--all-files`.

**B4. gitleaks.** File: `.pre-commit-config.yaml`.
- Verify first: gitleaks's own `.pre-commit-hooks.yaml` at the pinned tag (the source document quotes `gitleaks git --pre-commit --redact --staged` from a practitioner write-up, not from the project).
- Staged changes in the hook; the pushed commits in CI.
- Done: a staged test secret is refused; the CI step passes on the history.

## Wave C — tighter settings on the checks that already run

No new tool in this wave: each card changes the configuration of ESLint, tsc or ruff.

**C1. A complexity limit.** Files: `eslint.config.mjs`, the suppressions file ESLint writes; for Python, `scripts/check_complexity.py` and `scripts/complexity_baseline.json`.
- Verify first: ESLint's `complexity` rule and its bulk-suppressions feature (`eslint-suppressions.json`) for the pinned ESLint 10; ruff's `C901` rule, `lint.mccabe.max-complexity` and its JSON output format for ruff 0.15.17.
- TypeScript: `complexity` at 10, McCabe's limit as the source document gives it. Today's functions over 10 go into the suppressions file, which is the baseline; a new function over 10 fails lint.
- Python: `scripts/check_complexity.py` runs `ruff check --select C901 --output-format json` with `max-complexity` 10 over `server.py`, `session_errors.py`, `demo_topologies.py`, `substrate_boundary.py`, `signals_gen.py`, `gen_demo_records.py` and `scripts/*.py`. It fails on a function over 10 that is not in the baseline, and on a baselined function whose complexity rose; a baselined function that drops to 10 or below leaves the baseline.
- Runs in: the hook and CI.

**C2. Type-aware TypeScript lint and the React hooks rules.** Files: `eslint.config.mjs`, `package.json` and `package-lock.json` (`typescript-eslint`, `eslint-plugin-react-hooks`), the suppressions file.
- Verify first: typescript-eslint's `recommended-type-checked` config and its `parserOptions.projectService`; react.dev's page for `eslint-plugin-react-hooks` and the flat-config export of its pinned version.
- `recommended-type-checked` and the hooks plugin's `rules-of-hooks` and `exhaustive-deps` turn on for `web/`. Existing reports go into the suppressions file. A suppression added later carries a reason at the site, as the kernel's `BLE001` gate requires.
- Runs in: the existing `npm run lint` step.

**C3. ESLint over `harness/`.** File: `eslint.config.mjs`. `harness/` leaves `ignores` and takes the rules C1 and C2 set, with its reports in the suppressions file. The gates are code that grades the app; the kit's Addendum A4 holds them to the same bar.

**C4. `strict` for `electron/`.** File: `electron/tsconfig.json`, then the files tsc reports, one card per file.
- The card first runs `tsc -p electron --strict --noEmit` and records the error count per file in its Signal Report. `electron/` holds three files, so the fix is carded by file rather than baselined.
- Done: `electron/tsconfig.json` sets `strict: true`; `npm run build` exits 0.

**C5. mypy `--strict` on the new server modules.** File: the mypy configuration the build reads.
- Verify first: where mypy's configuration for `server.py` lives, given that it runs as `uv run --project ../substrate mypy server.py`; mypy's per-module `strict` overrides.
- Each module the refactor's stage 4 (the server split) creates is checked with `--strict` from the day it exists. `server.py` keeps today's flags until the split empties it. Stage 4's cards carry this rule.

## Wave D — new measuring tools

**D1. Python coverage and coverage of changed lines.** Files: `.github/workflows/ci.yml`, `.coveragerc`.
- Verify first: coverage.py's `--branch`, `--rcfile`, `[run] source` and `fail_under`; diff-cover's `--compare-branch` and `--fail-under`.
- The `server-tests` job runs `coverage run --rcfile=../substrate-ui/.coveragerc --branch -m pytest ../substrate-ui/tests`, then `coverage report` and `coverage xml`. `coverage` is already in the kernel's `dev` extras. `fail_under` is the measured total, rounded down. `uvx diff-cover@<version>` gates changed lines; the card sets the figure and cites the published source it takes it from.
- Runs in: CI.

**D2. Coverage of the client specs.** Files: `package.json` (`test:unit`), `.github/workflows/ci.yml`.
- Verify first: Node's test-runner coverage flags and threshold flags in Node 22, which CI runs (`setup-node` `node-version: "22"`; this machine runs v25.9.0), and whether coverage maps back to the `.ts` sources when the specs run through `tsx`. diff-cover's support for LCOV reports.
- The specs run with coverage on, thresholds at today's measured levels, and an LCOV report fed to diff-cover beside D1's.
- Coverage of the Electron gates (Chromium coverage through Playwright) is a separate, larger job and is not in this card.

**D3. Duplicate code.** Files: `.jscpd.json`, `package.json` and `package-lock.json` (`jscpd`).
- Verify first: jscpd's npm page for the pinned major version: its formats, `threshold`, `ignore` and report options.
- jscpd covers `web/`, `electron/`, `harness/`, the top-level Python modules and `scripts/`. One tool reads both languages here, where the kernel, which has no Node, uses pylint. The threshold is today's duplicated-lines percentage, from the first run.
- Runs in: CI.

**D4. Dead TypeScript: knip.** Files: `knip.json`, `package.json` and `package-lock.json`.
- Verify first: knip's documentation for entry files, `project` globs, and how it treats `npx tsx` scripts in `package.json`.
- Entry files: `web/reveal.ts`, `electron/main.ts`, `electron/preload.ts`, the `harness/` scripts that `package.json` runs, `web/vm/tools/check-vocabulary-parity.ts`, and the spec globs. What knip reports on the first run is the baseline, held in its ignore configuration with a reason per entry.
- Runs in: CI.

**D5. Dead Python: vulture.** Files: `vulture_whitelist.py`, `.pre-commit-config.yaml`.
- Verify first: vulture's README for `--min-confidence`, whitelists and its current release, which the card pins.
- `uvx vulture@<version>` over the top-level Python modules and `scripts/` at `--min-confidence 80`. The whitelist names what is reached only by string, such as the HTTP route handlers in `server.py`, each entry with a comment saying why.
- Runs in: the hook and CI.

**D6. Import-graph rules for TypeScript.** Files: `.dependency-cruiser.cjs`, `package.json` and `package-lock.json`, the known-violations file.
- Verify first: dependency-cruiser's `--init`, the `no-circular` rule, and its known-violations baseline (`--ignore-known`) for the pinned version; the open issue on type-only imports and `no-circular` that the source document names.
- The card lands `no-circular` over `web/`, `electron/` and `harness/` with today's cycles as known violations. Forbidden-edge rules ("`web/app/derive` imports nothing from `web/app/editor`") are added by the refactor card that fixes each boundary, not here.
- Runs in: the hook and CI.

**D7. Dependency audit and Dependabot.** Files: `.github/workflows/ci.yml`, `.github/dependabot.yml`.
- Verify first: `npm audit`'s `--audit-level` and `--omit`; GitHub's Dependabot documentation for the `npm` and `github-actions` ecosystems.
- CI runs `npm audit` over `package-lock.json`. substrate-ui's Python dependencies are the kernel's `uv.lock`, which lives in `../substrate` and is outside this plan.
- `dependabot.yml` covers `npm` and `github-actions`, weekly. Electron is a `devDependency`, so its updates arrive here.
- The bundled CPython (3.14.4, from `scripts/fetch-python-runtime.sh`) is outside every scanner here; the card records that in the runbook round of Wave F.
- A finding is fixed by a lock bump in its own card.

**D8. Mutation testing by hand.** Files: `stryker.config.json`, `scripts/mutate_changed.sh`; `package.json` and `package-lock.json` (StrykerJS and its TypeScript checker plugin).
- Verify first: which StrykerJS test runner fits `npx tsx --test` with `node:test` (its documentation lists the runners, including a command runner); the TypeScript checker plugin; mutmut's configuration keys and command line for the version the card pins.
- The script lists the files changed against `origin/main`, runs StrykerJS on the TypeScript ones with the specs, and mutmut on the Python ones with `tests/`, through `uv run --project ../substrate --with mutmut==<version>`.
- Runs in: by hand. It is too slow for each commit (Petrović and Ivanković, ICSE-SEIP 2018).

**D9. GitHub-side scanning.** No files.
- Turn on, for `laffeyp/substrate-ui` through `gh api`: CodeQL default setup (JavaScript/TypeScript and Python), secret scanning with push protection, Dependabot alerts and Dependabot security updates.
- Done: `gh api` reads each setting back as enabled; the first CodeQL analysis completes.

## Wave E — the Electron security settings

Electronegativity automated Electron's security checklist and is no longer maintained (its README). The checks that can be read from a running app become a gate.

**E1. The window-settings gate.** File: `harness/shakeout/electron_security.ts`; `package.json` (`gates:electron`).
- Verify first: Electron's security checklist (electronjs.org, "Security") for Electron 44, and the `webContents` method that returns a window's effective `webPreferences` in that version.
- The gate opens the app, enumerates its windows and asserts, per window: `contextIsolation` on, `sandbox` on, `nodeIntegration` off, `webSecurity` on. The existing `csp_holds` gate already covers the Content Security Policy item.
- Runs in: `gates:electron`, and in the gate runner from refactor stage 0 once it exists.

**E2. The rest of the checklist, recorded.** File: `REVIEW-YYYY-MM-DD-electron-security-checklist.md` in this folder. The checklist's items that no gate can read (permission handlers, navigation and new-window limits, IPC sender validation) are checked once against `electron/main.ts` and `electron/preload.ts`, and the review is recorded. It is redone when either file changes; the runbook round of Wave F names that trigger.

## Wave F — the record

**F1.** The runbook's next round, `RUNBOOK-YYYY-MM-DD-project-r11.md` (r10 moves to `process/archive/`, per `WORKING_AGREEMENT.md` "Documents"), lists every check, where it runs (hook, CI, by hand), its baseline file, and the command to run it locally. Each card that adds a dependency updates `WORKING_AGREEMENT.md`'s permitted list in the same card (`AGENTS.md`, "What you should never do").

## Decisions settled on the grounds

The card that applies each one appends it to `BLACKBOARD.md` as an `agent-resolved` entry.

- Baselines and suppressions files instead of inline disables for complexity, lint, duplication, dead code and cycles. Grounds: the refactor's stages edit the same files (`SEQUENCE-2026-12-02-substrate-ui-refactor.md`); the source document's ratchet recommendation.
- `pre-commit` with `repo: local` hooks. Grounds: one list for hook and CI (the source document's finding that ruff ran only in CI); the kernel's `uv.lock`, this repository's `package-lock.json` and the pinned `uvx` versions keep the versions.
- New Python tools run through `uvx` or `uv run --with` at a pinned version. Grounds: the plan changes no file in `../substrate`; CI already runs `uvx ruff@0.15.17`.
- jscpd for duplicates. Grounds: substrate-ui is mostly TypeScript and has Node; jscpd reads both languages (its npm page, checked in D3).
- `strict` for `electron/` fixed per file rather than baselined. Grounds: three files; tsc has no per-error baseline.
- mypy `--strict` arrives with the server split rather than on `server.py` now. Grounds: refactor stage 4 splits `server.py`; the ratchet rule applies new code from its first day.
- The Electron checklist is a gate where the setting is readable at runtime and a recorded review only where it is not. Grounds: Electronegativity is unmaintained (its README); kit Addendum A7 (structural assertions live in the gated harness).

## Order

A1 → A2 → A3, then B1 → B2 → B3 → B4. Wave C and Wave D cards follow in any order once B2 lands. Then D9, E1, E2 and F1.

Cards that edit `package.json` sequence after the refactor's stage-0 card that adds the gate runner, or rebase on it, because both edit `gates:electron` and the `scripts` block.

Each card is drafted to the sprint-card template, built by a fresh worker that reads the whole kit, and graded by reading its configuration and running the gate it names.
