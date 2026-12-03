# Standard analysis tooling: what substrate and substrate-ui run, and the ten they do not

2026-12-03. The question: which automated analysis tools do many repositories run in CI, in a pre-commit hook or by hand, that substrate and substrate-ui do not run? Cyclomatic complexity and code duplication were the examples given. This document answers from the two repositories' configuration files and each tool's own documentation. It does not run the tools on either codebase. Sources are listed at the end, labelled by kind.

## CI is broken in both repositories

Every GitHub Actions run in the last 40 pushes failed, in both repositories (`gh run list`, 2026-12-03). The last passing run of substrate was on 2026-10-08 (card 249). The last passing run of substrate-ui was on 2026-11-08 (sprints 362–363). Hosted CI has checked nothing on either repository since those dates. Any tool added below runs nowhere until CI works again.

The causes, from the failed runs' logs of 2026-12-01:

- **substrate, test collection.** `tests/test_language_measures_304.py` reads `tests/fixtures/language/substrate-text-1.json`. The `.gitignore` pattern `substrate-*.json` (line 39) matches the file, so it exists on this machine and in no commit. On GitHub the suite stops at collection with `FileNotFoundError`, on every Python version in the matrix. `scripts/ci_local.sh` passes on this machine because the file is here.
- **substrate-ui, the web job.** `npm run build` runs `uv run --project ../substrate mypy server.py`. The job installs substrate without its `dev` extras, so `mypy` is not installed and the step fails with `Failed to spawn: mypy`.
- **substrate-ui, the lint job.** The run of 2026-12-01 failed on ruff `E402` in `scripts/read_trace.py`. Commit `b78bc87` of 2026-12-02 fixes it locally, but it is not pushed.

Neither repository is pushed: substrate's `main` is 49 commits ahead of `origin/main`, and substrate-ui's is 18 ahead. So the remote has not seen a month of the kernel's refactor.

The local hooks and CI also run different checks:

- **substrate-ui.** The pre-commit hook runs `tsc`, the vocabulary parity check and the status-literal check. CI runs ruff, the pytest suite, the build, the unit specs and the parity check. Ruff therefore runs only in CI, and only CI could have caught the `E402`.
- **substrate.** The hook runs ruff, mypy strict, import-linter and two grep gates. The tests run only in `scripts/ci_local.sh` and CI. The missing fixture is invisible to the first and fatal to the second.

## What the two repositories run today

From `pyproject.toml`, `ruff.toml`, `eslint.config.mjs`, `tsconfig.json`, `package.json`, both `.githooks/pre-commit` files, both `.github/workflows/ci.yml` files, `scripts/ci_local.sh` and `scripts/release.sh`, read on 2026-12-03.

| Practice | substrate | substrate-ui |
|---|---|---|
| Linter | ruff 0.15.17, pinned: defaults (`E4`, `E7`, `E9`, `F`) plus `BLE` (blind except) and `S` (the bandit security rules) | The same ruff rules for Python. ESLint with two rules for TypeScript: `id-length` and a ban on raw envelope-kind literals |
| Formatter | `ruff format --check` in the hook and CI | `ruff format --check` in CI only. No formatter for TypeScript |
| Type checker | mypy `--strict` on `src/substrate`, in the hook and CI | `tsc` with `strict` for `web/`, in the hook and build; `electron/` without `strict`; mypy without `--strict` on `server.py`, in the build |
| Architecture rules | import-linter contracts (layers; the CLI imports only the public API), in the hook and CI | An AST test that only `substrate_boundary.py` imports the kernel. No rule for the TypeScript import graph |
| Tests | pytest with a 30 s per-test timeout, run under an empty `HOME` with a leak check; Hypothesis installed; a conformance suite | pytest, node:test unit specs, 144 Electron gates, pixel diff at zero tolerance, and the release script's hermetic run, leak check and signature check |
| Coverage | `coverage` is in the `dev` extras, and nothing runs it | None |
| Project-specific gates | `noqa: BLE001` must give a reason; status values may not be compared to string literals; files under `_deprecated/` may not be deleted | Generated files must not be stale (`gen_kinds.py --check`, `test_signals_generated.py`); vocabulary parity; the kernel's status-literal gate |
| Dependency pinning | `uv.lock` | `package-lock.json` (`npm ci`), with the kernel's `uv.lock` for Python |

The project-specific gates are the strongest part of this setup. Each was written after a defect it now prevents, and none is a stock tool. The stock layer under them is thin. Nothing measures complexity, duplication, coverage, dead code or known vulnerabilities, and no secret scanner runs.

## The ten, ranked

Ranked by what each would catch in these two codebases for what it costs to run. Each entry gives what the tool measures, the tool for Python and for TypeScript, where it runs, and what its own documentation or the literature says it cannot do.

### 1. A complexity limit in each linter

Cyclomatic complexity (McCabe, 1976) counts the independent paths through a function. That count is also the number of tests basis-path testing needs to cover it. NIST SP 500-235 (Watson and McCabe, 1996) describes the method. As quoted by secondary sources, it gives McCabe's limit of 10 as the starting point and reports limits up to 15 used where the staff and the test plan are strong.

- **Python.** Ruff's `C901` rule, derived from the `mccabe` checker, flags a function whose complexity exceeds `lint.mccabe.max-complexity`. The default is 10, according to the documentation that `ruff config` prints. Neither repository selects `C901`. Ruff also has rules adapted from pylint for too many branches, statements and arguments.
- **TypeScript.** ESLint's core `complexity` rule is off by default; when on, its default maximum is 20. Its own page advises leaving it off if no limit can be justified. substrate-ui's ESLint config does not enable it.
- **A cross-language report.** Lizard reports complexity, lines and parameter count per function for Python, TypeScript and TSX, among others. It is a report to run by hand rather than a gate.

**Runs in:** the existing ruff and ESLint steps, so it adds no new tool to CI or the hook. Existing functions over the limit are listed as per-file exceptions, and the limit is lowered as the refactor splits them. That makes the limit a ratchet: new code meets it from the first day.

**Limits.** Cyclomatic complexity correlates strongly with function length, so it adds little to a length limit for straight-line code. It scores a flat dispatch table (a `switch` over 40 kinds) as highly as tangled logic. A limit is a prompt to look, not a verdict.

### 2. Coverage with branch measurement, and coverage of changed lines

coverage.py measures which lines and branches a test run executed. Branch measurement is opt-in (`--branch`), and `fail_under` makes `coverage report` exit with status 2 below a floor. substrate already installs it, and nothing runs it. diff-cover reads coverage.py's XML report with the git diff and reports the share of changed lines that tests ran. Its `--fail-under` gates a change rather than the whole codebase, so it suits a codebase with no baseline. For the TypeScript unit specs, Node's built-in test runner measures coverage (`--experimental-test-coverage`), with line, branch and function thresholds.

**Runs in:** CI. The kernel's suite already runs there, and coverage wraps it.

**Limits.** Coverage says what ran, not what was checked: a test that calls a function and asserts nothing covers it. This is why mutation testing (5) exists. Coverage of the Electron gates needs Chromium's coverage through Playwright, and is a separate, larger job.

### 3. A copy-paste detector

jscpd finds duplicated blocks across many formats, TypeScript and Python included. Version 4 runs on Node and version 5 is a Rust rewrite, also published as a Python wheel. It reports clones and a duplicated-lines percentage, and a threshold makes it fail. Pylint's `duplicate-code` check and PMD's CPD are the common alternatives.

**Runs in:** CI, with a threshold set at today's level and lowered over time.

**Limits.** It finds textual copies, not repeated concepts. The retyped tool-name tables of the design review differ in membership, so a copy detector would not flag them. Test and gate files that share setup code show as clones; those clones are real, and shared helpers fix them.

### 4. Known-vulnerability and dependency-update scanning

- **Dependabot.** Its security alerts and security updates are free on GitHub for all repositories. They open a pull request when a pinned dependency has a published advisory. Neither repository has a `dependabot.yml`.
- **pip-audit** (from the Python Packaging Authority) checks a Python environment or requirements file against the PyPI advisory database or OSV.
- **npm audit** checks `package-lock.json`.
- **OSV-Scanner** (Google) reads lockfiles across ecosystems, `uv.lock` and `package-lock.json` included, against the OSV database.

**Runs in:** CI on a schedule and on change, plus Dependabot on GitHub.

**Limits.** pip-audit's documentation says it reports known, published vulnerabilities only, does not defend against malicious packages, and may miss vulnerable shared libraries. The bundled Python runtime, the Electron version and the kernel wheel built into the app are each a further surface these scanners see only partly. Electron's security guide lists keeping Electron current as its own item.

### 5. Mutation testing

A mutation tester changes the code in small ways, such as flipping a comparison or deleting a statement, and checks that some test fails. A mutant that survives marks code the tests run but do not check. mutmut does this for Python with pytest. StrykerJS does it for TypeScript, with a TypeScript checker plugin that discards mutants that do not compile. Google runs it on changed code during review (Petrović and Ivanković, ICSE-SEIP 2018). Running it on whole codebases was too costly for them, so they mutate only a diff's covered lines. The paper reports 1.1 million mutants over 70,000 diffs and developers rating 80% of surfaced results useful after tuning.

**Runs in:** by hand or nightly, scoped to changed files. It is too slow per commit.

**Fit.** The project's own rule is to verify the verifier (kit Addendum B4). The design review found a gate whose assertion had been true by construction since sprint 537, and specs that re-implement the code they test. Mutation testing is the stock tool for that class of fault.

### 6. Type-aware TypeScript linting and the React hooks rules

typescript-eslint's `recommended-type-checked` config adds rules that use the type checker, such as unhandled promises and unsafe `any` flowing into typed code. Its documentation recommends `strict-type-checked` only where most of the team is proficient in TypeScript. `eslint-plugin-react-hooks` is React's official linter for the Rules of Hooks. `rules-of-hooks` checks that hooks run in the same order every render, and `exhaustive-deps` checks the dependency lists of `useEffect`, `useMemo` and `useCallback`. substrate-ui's `eslint.config.mjs` names `@typescript-eslint/recommended` as "not yet" and does not load the hooks plugin. ESLint excludes `harness/`.

Two type-checker settings belong with these:
- `strict` for `electron/tsconfig.json`, which today allows implicit `any`;
- `--strict` for mypy on `server.py`, as the kernel already runs for `src/substrate`.

**Runs in:** the existing ESLint, `tsc` and mypy steps, so no new tool.

**Limits.** Type-aware linting needs the full program and is slower than syntax rules. The hooks rules will report the effects whose partial dependency lists are deliberate. Each such report needs a reason written at the site, as the kernel's `BLE001` gate already requires for broad `except` clauses.

### 7. Dead-code detection

vulture finds unused functions, classes, variables, imports and unreachable code in Python. It gives each finding a confidence (100% for unreachable code and unused arguments, 60% for most names), takes `--min-confidence`, and keeps false positives in a whitelist file. knip finds unused files, exports and dependencies in JavaScript and TypeScript projects, starting from the entry files, and also finds dependencies used but not declared in `package.json`.

**Runs in:** CI at a high confidence (vulture at 80 to 100), and by hand at lower settings.

**Limits.** vulture's documentation says Python's dynamism makes it miss some dead code and flag code that is called only indirectly. Names reached by string, such as HTTP route handlers, `getattr`, the gates' `window.__vm` calls and the kernel's public API, go in the whitelist.

### 8. Secret scanning

GitHub's secret scanning runs free on public repositories, and its push protection, which blocks a push containing a known secret format, has been free for public repositories since 2023. Both repositories are public. gitleaks scans commits and staged changes. Its official pre-commit hook runs `gitleaks git --pre-commit --redact --staged`, and gitleaks is already installed on this machine.

**Runs in:** the pre-commit hook (gitleaks), with GitHub's scanning as the backstop for a commit made with `--no-verify`.

**Fit.** The project pastes model output, CLI transcripts and session records into documents and fixtures, and a rule already forbids copying machine data into the repository. A scanner checks that rule mechanically for the one class of data that cannot be taken back.

### 9. Static security analysis for TypeScript, and an Electron review

CodeQL code scanning is free for public repositories. It covers JavaScript, TypeScript and Python, and GitHub's default setup enables it from the repository's settings. Ruff's `S` rules already give the Python side the bandit checks. Nothing gives the TypeScript side, where `main.ts` builds window URLs and `preload.ts` exposes IPC. Electron's security guide has a numbered checklist: context isolation, sandboxing, no Node integration for remote content, a Content Security Policy, `webSecurity` on, permission handlers, a current Electron. Doyensec's Electronegativity scanner automated those checks, but its README says it is no longer maintained. So the checklist is applied by review, with CodeQL for the code-level part.

**Runs in:** CodeQL on GitHub; the checklist once, recorded, and again when `main.ts` or `preload.ts` changes.

**Limits.** CodeQL's queries look for known vulnerability patterns. They do not know this app's own invariants, which its runtime checker and gates already cover.

### 10. Import-graph rules for TypeScript

The kernel enforces its layers with import-linter, in the hook and CI. substrate-ui's TypeScript has no equivalent, and the design review found components importing commands from other components and `web/vm` reached by ten modules through a global. dependency-cruiser validates the import graph against rules: a `no-circular` rule (`to: { circular: true }`), and forbidden edges such as "`web/app/derive` imports nothing from `web/app/editor`" or "only `client.ts` calls `fetch`". `npx depcruise --init` writes a starting config. madge reports circular imports alone.

**Runs in:** CI and the hook. It is fast.

**Limits.** An issue on its tracker reports that exempting type-only imports from `no-circular` does not work as documented. Rules are worth writing as each refactor stage fixes a boundary, not all at once.

## How the ten would run

The two repositories wire their checks by hand in two shell hooks and two workflows. That is how ruff came to run only in substrate-ui's CI, and the kernel's tests only in its CI. The pre-commit framework is the common shared mechanism. One `.pre-commit-config.yaml` lists each hook with a pinned version. `pre-commit run --all-files` runs the same list in CI that the hook runs locally, and the existing project gates fit in it as local hooks. ShellCheck, which GitHub's Ubuntu runners have installed, belongs in that list for `release.sh`, `relaunch.sh`, `sync-kernel.sh` and `fetch-python-runtime.sh`.

The rest splits by speed:
- **In the hook and in CI:** linters, formatters, type checkers and secret scanning.
- **In CI on each push:** coverage, duplication and the dependency audits.
- **Nightly or by hand:** mutation testing and the lower-confidence dead-code runs.

None of it matters while CI fails on every push. Its two causes come first: commit the language fixture, or narrow the ignore pattern, and install the kernel's `dev` extras in the web job.

## Sources

Standards and papers:
- NIST SP 500-235, Watson and McCabe, *Structured Testing: A Testing Methodology Using the Cyclomatic Complexity Metric* (1996), [nvlpubs.nist.gov](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication500-235.pdf). The limit of 10, and up to 15, is taken from [Microsoft's code-metrics documentation](https://learn.microsoft.com/en-us/visualstudio/code-quality/code-metrics-cyclomatic-complexity), which quotes the report. The PDF's own wording was not checked.
- Petrović and Ivanković, "State of Mutation Testing at Google", ICSE-SEIP 2018, [research.google](https://research.google/pubs/state-of-mutation-testing-at-google/).

Tool documentation, first-party:
- Ruff `C901`: [docs.astral.sh](https://docs.astral.sh/ruff/rules/complex-structure/); the default of 10 from `ruff config lint.mccabe.max-complexity` (ruff 0.15.17).
- ESLint `complexity`: [eslint.org](https://eslint.org/docs/rules/complexity).
- Lizard: [github.com/terryyin/lizard](https://github.com/terryyin/lizard).
- coverage.py branch measurement: [coverage.readthedocs.io](https://coverage.readthedocs.io/en/7.13.5/branch.html).
- diff-cover: [pypi.org](https://pypi.org/project/diff-cover/).
- Node.js test coverage: [nodejs.org](https://nodejs.org/en/learn/test-runner/collecting-code-coverage).
- jscpd: [npmjs.com](https://npmjs.com/package/jscpd).
- pip-audit: [pypi.org](https://pypi.org/project/pip-audit).
- OSV-Scanner: [github.com/google/osv-scanner](https://github.com/google/osv-scanner) and its [v2 announcement](https://blog.google/security/announcing-osv-scanner-v2-vulnerability/).
- mutmut: [mutmut.readthedocs.io](https://mutmut.readthedocs.io).
- StrykerJS: [stryker-mutator.io](https://stryker-mutator.io/docs/stryker-js/guides/nodejs/).
- typescript-eslint shared configs: [typescript-eslint.io](https://typescript-eslint.io/users/configs).
- React hooks lint rules: [react.dev](https://react.dev/reference/eslint-plugin-react-hooks/lints/rules-of-hooks).
- vulture: [github.com/jendrikseipp/vulture](https://github.com/jendrikseipp/vulture).
- knip: [npmjs.com](https://www.npmjs.com/package/knip).
- dependency-cruiser: [github.com/sverweij/dependency-cruiser](https://github.com/sverweij/dependency-cruiser).
- pre-commit: [pre-commit.com](https://pre-commit.com/).
- ShellCheck in GitHub Actions: [shellcheck.net](https://shellcheck.net/wiki/GitHub-Actions).
- Electron security checklist: [electronjs.org](https://electronjs.org/docs/latest/tutorial/security).

Vendor documentation and announcements (reliable for what the product does and what it costs, not for whether to use it):
- GitHub CodeQL code scanning: [docs.github.com](https://docs.github.com/en/code-security/concepts/code-scanning/codeql/codeql-code-scanning).
- Secret scanning push protection, free for public repositories: [github.blog](https://github.blog/changelog/2023-05-09-secret-scannings-push-protection-is-available-on-public-repositories-for-free).
- Dependabot security updates: [docs.github.com](https://docs.github.com/en/enterprise-cloud@latest/code-security/concepts/supply-chain-security/dependabot-security-updates).
- gitleaks pre-commit usage: [flaviocopes.com](https://flaviocopes.com/gitleaks/) (a practitioner write-up; the hook command matches the project's `.pre-commit-hooks.yaml` as quoted there).
- Electronegativity's maintenance status: its README, [github.com/doyensec/electronegativity](https://www.github.com/doyensec/electronegativity).

Repository facts: `gh run list` and `gh run view --log-failed` on both repositories, `git rev-list --count origin/main..main` in both, and the configuration files named above, all read on 2026-12-03.
