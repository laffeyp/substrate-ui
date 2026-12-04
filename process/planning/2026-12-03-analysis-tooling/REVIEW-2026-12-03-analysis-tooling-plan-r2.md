# Review of the analysis-tooling plan, round 1 — review round 2

*2026-12-03. Supersedes `superseded/REVIEW-2026-12-03-analysis-tooling-plan.md`, which stated two points wrongly: that the TypeScript complexity limit could not run in the pre-commit hook, and that `electron/signals.gen.ts` needed a `strict` fix through its generator. Subject: `superseded/PLAN-2026-12-03-analysis-tooling.md` (plan round 1). Read against `../../../../sdd-kit-3/` (every file except `_prior-2026-10-29/` and compiled `.pyc`), `RUNBOOK-2026-11-12-project-r10.md`, `WORKING_AGREEMENT.md` "Documents", the plan's source `../2026-12-02-substrate-ui-refactor/RESEARCH-2026-12-03-standard-analysis-tooling.md`, and `SEQUENCE-2026-12-02-substrate-ui-refactor.md`. Every repository fact below was re-read from the file, `git`, `gh` or `tsc` on 2026-12-03 between 18:50 and 19:45 Pacific. Its findings are applied in `PLAN-2026-12-03-analysis-tooling-r2.md`.*

## Outcome

The plan's direction holds: fix CI first, one list of checks for the hook and CI, ratchet baselines for the measuring tools, mutation testing by hand. Most of its facts check out. Eight points need a change. Two are factual errors: the kernel's push state and the size of `electron/`. One is a setting that would not do what its card says: vulture at 80. Two are design gaps: the baselines are keyed by file path while the next work moves code between files, and most measuring cards have no test that the gate can fail.

## Facts confirmed

| Plan claim | Evidence |
|---|---|
| Last green hosted run 2026-11-08 | `gh run list -L 400`: run `42445509673`, 2026-11-08T04:07Z, is the newest `success` |
| Run `46554805219` failed in `web` on `Failed to spawn: mypy` and in `lint` on `E402` | `gh run view 46554805219 --log-failed`; `server-tests` passed in that run |
| `web` installs the kernel without `dev`; `server-tests` with `.[dev]` | `.github/workflows/ci.yml` |
| `mypy` and `coverage` are in the kernel's `dev` extras; ruff is pinned `0.15.17` there and in `uv.lock` | `../substrate/pyproject.toml`, `../substrate/uv.lock` |
| `b78bc87` fixes the `E402` | `git log -1 b78bc87`: "read_trace: noqa E402 on the post-sys.path substrate_boundary import" |
| Hook runs typecheck, parity, the status-literal gate | `.githooks/pre-commit` |
| ESLint: `web/**/*.ts(x)`, two rules, `harness/` ignored, no shared configs | `eslint.config.mjs` (it also ignores `app/**`) |
| `strict` in `tsconfig.json`, absent in `electron/tsconfig.json` | both files |
| No `.pre-commit-config.yaml`, no `.github/dependabot.yml`; four shell scripts | `ls` |
| Six top-level Python modules named in C1 | `ls *.py` |
| `csp_holds` is in `gates:electron`; `web/vm/tools/check-vocabulary-parity.ts` exists | `package.json`, `ls` |
| Windows set `contextIsolation`, `sandbox`, `webSecurity` on, `nodeIntegration` off | `electron/main.ts` lines 738–744; E1's gate will pass on today's tree |
| Electron 44, ESLint 10, Node 22 in CI | `package.json` (`^44.4.5`, `^10.11.0`); `ci.yml` |
| Both repositories public, so CodeQL default setup, secret scanning and push protection are free | `gh repo view`: `PUBLIC` for both |
| Electronegativity unmaintained | Its README: "This project has been archived. Use ElectroNG instead" |
| Refactor stage 0 adds the gate runner; stage 4 splits the server | `SEQUENCE-2026-12-02-substrate-ui-refactor.md`, sections "0. Safety net" and "4. The server split" |
| ESLint bulk suppressions exist as described | eslint.org "Bulk Suppressions" |

## Changes needed

### 1. The kernel is pushed; A3's framing is stale

The plan says the kernel's pushed `main` is 62 commits behind its local `main`. Today `git rev-list --count origin/main..main` in `../substrate` reads 0: the kernel was pushed three times, at 18:29, 18:37 and 18:46 on 2026-12-03. All three hosted kernel runs failed (`47251985676`, `47253012791`, `47254205209`). The source document gave 58 and 19 for the same day; the plan gives 62 and 20; substrate-ui now reads 22, the two extra commits being the plan.

The risk for A3 is no longer an unpushed kernel commit. substrate-ui's CI checks out `laffeyp/substrate` at whatever `main` holds when the run starts, so a red or moving kernel can turn substrate-ui red with no substrate-ui change. The plan should state which it intends: track the kernel's `main`, as the workflow's header comment and the refactor sequence ("Every stage of this sequence keeps substrate-ui's `main` working with the kernel's `main`") describe, or pin the checkout's `ref:`.

### 2. `electron/` holds six files, not three

C4 and the decision "fixed per file rather than baselined. Grounds: three files" rest on a wrong count. `electron/tsconfig.json` includes `*.ts`, which matches `build_commits.ts`, `invariants.ts`, `main.ts`, `menu.ts`, `preload.ts` and `signals.gen.ts`. `tsc -p electron --strict --noEmit` reports 70 errors in four of them: `main.ts` 52, `menu.ts` 8, `preload.ts` 7, `build_commits.ts` 3. `invariants.ts` and `signals.gen.ts` report none. One card per file with errors is four cards. The conclusion survives, since tsc has no per-error baseline; the stated ground and the card count change.

### 3. vulture at 80 cannot see dead functions

D5 runs vulture at `--min-confidence 80` and whitelists the HTTP route handlers. vulture's README assigns 100% to unused arguments and unreachable code, 90% to imports, and 60% to attributes, classes, functions, methods, properties and variables. At 80 it never reports an unused function, so the route handlers never appear and the whitelist does nothing. Unused imports are already ruff's `F401` (ruff's default `F` set). D5 as written adds only unused arguments and unreachable code.

The plan's own pattern fits better: run at 60, whitelist the names reached by string with a reason each, and baseline the rest like the other measuring tools. The source document's "CI at 80 to 100" is where the error came from.

### 4. Baselines keyed by file path meet a refactor that moves code

ESLint matches suppressions by file path (its "Bulk Suppressions" page), and a resolved violation leaves an unused suppression that makes ESLint exit non-zero until `--prune-suppressions` runs. dependency-cruiser's known violations name paths. knip's ignores name files. C1's Python baseline is keyed by function, and the plan does not say whether the key includes the path. The next work is the refactor, and its port rule carries code unchanged into new files. A moved function at complexity 14 then fails lint in its new file, and its old entry fails as unused, on every structural card.

The easy exit is to re-run `--suppress-all`, which also baselines anything new the card added. The plan needs one rule: a card that moves code carries the moved code's baseline entries to the new paths in the same commit, and its grade checks that each baseline's total did not rise.

### 5. Most measuring cards have no test that the gate can fail

A ratchet that baselines today's findings passes on its first run by construction, whatever its configuration. B1 (a staged `E402` refused) and B4 (a staged test secret refused) carry the check that proves the gate works. C1, C2, C3, D3, D4, D5 and D6 have no "Done" line at all; D1 and D2 have none either. The plan's grading line, "running the gate it names", runs a gate that is green by construction, which is the case kit Addendum B4 ("verify the verifier") and A4 warn about.

Each measuring card needs a planted regression that the gate refuses, run and then reverted: a new function at complexity 11 (C1), an unhandled promise and a hook with a missing dependency (C2), a violation in `harness/` (C3), a copied block (D3), an unused export (D4), an unused function (D5, at 60), a new import cycle (D6), an uncovered changed line (D1, D2).

### 6. "One list" contradicts the plan's own goal

"Done when" says no check "runs in one place and is missing from the other". The goal and B2 put the slow checks in Actions alone: the build, the client specs, pytest, coverage, jscpd, knip and the audit stay out of the hook by design. The criterion should read: every check in the hook also runs in CI, from the same list.

### 7. CI does not install the locked versions

The plan says the kernel's `uv.lock` pins the Python tools. In CI, both jobs install with `uv pip install -e ".[dev]"`. uv's documentation ("The lockfile", projects concepts) names `uv sync` and `uv run` as the commands that create and use the lockfile; `uv pip` is the pip-compatible interface, which resolves from the requirements it is given. The kernel's `pyproject.toml` leaves `mypy` and `coverage` unpinned on purpose ("mypy/pytest are behaviour-stable enough to float"). Local runs therefore type-check with the locked mypy and CI with the newest release, and C5's `--strict` modules and D1's coverage figures can differ between the two. A1 is the place to install the lock in CI.

### 8. Card size and missing files

Hard rule 6 caps a card at two files and one concept. C1 is two tools in two languages across at least five files (ESLint config, suppressions file, Python script, Python baseline, `.pre-commit-config.yaml`); it splits into a TypeScript card and a Python card. D8 is StrykerJS and mutmut; it splits the same way.

D8 also lacks mutmut's configuration file. mutmut 3 (3.10.0 on PyPI today) reads `[mutmut]` from `setup.cfg` or `[tool.mutmut]` from `pyproject.toml`; substrate-ui has neither. Its modules sit at the repository root, not under `src/`, so `source_paths` must name them, and `also_copy` must carry the root modules the tests import without mutating them, such as `gen_demo_records.py` (`tests/conftest.py` line 126). `setup.cfg` is the smaller addition: a `pyproject.toml` in substrate-ui would make the directory look like a Python project to tools that today treat it as one only through `--project ../substrate`.

## Smaller points

- Where the checks run. C1 says the TypeScript complexity limit runs in the hook and CI. Either is possible; ESLint runs wherever the list puts it. B1's list for the hook names typecheck, parity, the status-literal gate, ruff, ruff format and `gen_kinds.py --check`, and no ESLint, so C1's "hook" needs an ESLint entry in B1's list to be true. In the same way, `npm run lint` is `eslint web/`, so C3, which brings `harness/` under ESLint, also changes that script and lists `package.json` among its files.
- B2's single `pre-commit run --all-files` step needs Node with `npm ci` (typecheck, parity), the kernel installed with `dev` (ruff through `uv run --project`, `gen_kinds.py`), and both checkouts. That is the `web` job's setup; the card should say the step runs in that job.
- C2: "a suppression added later carries a reason at the site, as the kernel's `BLE001` gate requires." The kernel enforces its rule with a grep in its hook (`../substrate/.githooks/pre-commit` line 22). The plan names no enforcement for ESLint, so the rule would rest on discipline alone. ESLint's directive comments take a reason after `--`; a grep gate of the same kind can refuse a directive without one.
- A2 runs steps 1–7 in the working tree. The kernel's red CI came from a file present on this machine and absent from every commit (`.gitignore` matching `tests/fixtures/language/substrate-text-1.json`). A run in the working tree cannot see that class of failure; a run in a fresh checkout of the committed tree can.
- E2: the archived Electronegativity's README names ElectroNG (get-electrong.com) as its successor. The plan does not mention it. Its terms were not checked here; if it costs money, adopting it is the Architect's question. The plan's gate-plus-recorded-review approach stands without it.

## Kit conformance

The plan cites `AGENTS.md`, the sprint-card template and Addendum A4/A7 correctly. It treats the push as a user-only act and keeps working on Wave B meanwhile, as `AGENTS.md` "Questions only the user can answer" requires. It routes each new dependency through `WORKING_AGREEMENT.md`'s permitted list ("What you should never do"). It lists its decisions with grounds for the cards to record as `agent-resolved` entries. Two gaps against the kit remain: hard rule 6 (point 8) and the discipline that a check be shown to fail (point 5). Each card's signal contract will be empty, as in the kit example's sprint 001, because tooling cards emit no runtime signals; the cards should say so rather than leave the section blank.
