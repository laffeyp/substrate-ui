# What the analysis-tooling work did

*2026-12-04. The work that carried out `PLAN-2026-12-03-analysis-tooling-r2.md` from 2026-12-03 19:30 to 2026-12-04 11:50 Pacific. Sources: the branch's commits, the sprint cards and Signal Reports (`process/sprints/sprint-600-*.md` to `sprint-640-*.md`, `process/signal_reports/sprint-600-report.md` to `sprint-640-report.md`), the `BLACKBOARD.md` entries of those two dates, and `gh run list`.*

## Where and how it ran

The work ran on branch `analysis-tooling` in a separate git worktree, `worktrees/analysis-tooling/substrate-ui`, because the substrate refactor was committing to `main` in the main checkout at the same time. A second worktree beside it, `worktrees/analysis-tooling/substrate`, held the kernel at a fixed commit, so `../substrate` did not change under a running check. That kernel worktree moved four times, each time to the kernel commit that substrate-ui's `main` then needed: `3bc357d6`, `6d3b2daa`, `4e097785`, `002ed799`, `6cb89663`.

One Supervisor session drafted every sprint card from the kit's template, gave each card or short chain of cards to a fresh Sonnet builder, graded the result, and committed it. Each builder was given `sdd-kit-3/AGENTS.md` and its full card, and no other part of the kit. Builders did not commit, push or write to `BLACKBOARD.md`. From 2026-12-04 each builder was stopped as soon as it reported; before that, thirteen finished builders had stayed idle until the Architect had them stopped. Grading read each diff and each builder's logs, and the Supervisor re-ran the checks a report rested on where the claim was the whole point of the card: for sprints 614–616, it compiled `HEAD`'s `electron/` beside the changed one and compared the six emitted files byte for byte.

Every gate a card added had to refuse a planted regression before the card closed, because a gate whose baseline is today's findings passes its first run whatever its settings. The plants were reverted in each card.

The Architect answered three questions in chat: yes to pushing the branch (2026-12-03), yes to turning on the GitHub-side scans (2026-12-04), and the merge and push of `main` (2026-12-04).

## What landed, by plan card

| Plan card | Sprints | Commit | What it does |
|---|---|---|---|
| A1 | 600 | `9c00757` | CI installs the kernel with `uv sync --locked --extra dev --python 3.14`, so the `web` job has mypy and both jobs run the locked mypy 2.1.0 and coverage 7.14.1 |
| A2 | 601 | `92bcee9` | The runbook's steps 1–7, run on a fresh checkout: all exit 0; no fault was hiding behind the old mypy failure |
| A3 | — | — | Done by the Supervisor: the branch pushed with the Architect's yes; the hosted runs that followed are below |
| B1 | 603 | `a37c8ce` | `.pre-commit-config.yaml`: one list of checks; `.githooks/pre-commit` runs it through `uvx pre-commit@4.7.0`; ruff and ESLint now block a commit |
| B2 | 604 | `43c462a` | CI's `web` job runs the same list (`pre-commit run --all-files`) in place of its separate ruff, kinds and parity steps |
| B3, B4 | 605–607 | `cc71184` | ShellCheck (`shellcheck-py` `v0.11.0.1-1`) over every shell file; gitleaks `v8.30.1` on staged changes and a CI job, `secrets`, over the whole history with a redacted baseline of 42 false positives |
| — | 608 | `60b8bbd` | `.gitleaks.toml` allowlists the App Store Connect issuer UUID only, which `WORKING_AGREEMENT.md` records as not a secret |
| C1 | 609, 610 | `60b8bbd` | Complexity at most 10: ESLint's `complexity` with 125 functions baselined; `scripts/check_complexity.py` over ruff `C901` with 27 Python functions baselined |
| C2, C3 | 611–613 | `9570b73` | typescript-eslint `recommended-type-checked` and the React hooks rules (694 reports baselined); ESLint over `harness/` (1,345 baselined); every `eslint-disable` comment must state its reason |
| C4 | 614–616 | `07225d8` | `strict` for `electron/`: 70 errors fixed with type annotations only; the compiled JavaScript is byte-identical |
| C5 | — | — | A rule for the refactor's stage 4 (mypy `--strict` on each new server module); the plan states it; no file here |
| D1 | 617, 620 | `8b801b0`, `4517c74` | Python branch coverage with a floor of 74 (76% today) and diff-cover at 90% of changed lines; 17 tests for `check_complexity.py` |
| D2 | 618, 621, 622 | `8b801b0`, `4517c74`, `660a42f` | Client-spec coverage through c8 with `--all` (lines 42, branches 80, functions 78); identical covered sets over 40 runs; the measuring steps run before the build |
| D3 | 619 | `8b801b0` | jscpd over TypeScript and Python, threshold 8.95% of lines; a copied block of 6 lines or more fails it |
| D4, D5 | 623, 624, 626 | `660a42f`, `31b91a3` | knip and vulture (at 60) compared per finding against `scripts/dead_code_baseline.json` by `scripts/check_dead_code.py` (19 tests) |
| D6 | 625 | `31b91a3` | dependency-cruiser 17.4.3 refuses a new import cycle; today's 4, all in `web/app/editor/`, are known |
| D7 | 627–632, 634 | `31b91a3`, `0de075b`, `25469e8`, `4720337` | Dependabot for npm and Actions; the audit in its own job; cross-spawn, source-map-js and undici bumped; Electron 44.4.5 → 44.9.1; vite 5.4.21 → 8.4.1; audit-ci allowlists tar's 18 high advisories by id |
| D8 | 635, 636 | `4720337` | `scripts/mutate_changed.sh`, by hand: StrykerJS 10.1.1 for TypeScript, mutmut 3.10.0 for Python |
| D9 | — | `62331db` (record) | Done by the Supervisor through `gh api`: CodeQL default setup, secret scanning, push protection, Dependabot alerts and security updates |
| E1 | 637 | `62331db` | `harness/shakeout/electron_security.ts` asserts each window's `contextIsolation`, `sandbox`, `nodeIntegration` and `webSecurity` |
| E2 | 638 | `62331db` | `REVIEW-2026-12-04-electron-security-checklist.md`: 20 checklist items, 13 met, 2 not applicable, 5 gaps |
| — | 633 | `25469e8` | `git_workspace_label` searched the workspace path for "worktree" and failed from any worktree; it now reads the label only |
| — | 639 | `b6cee99` | `ci.yml` sets `permissions: contents: read` |
| F1 | 640 | `b6cee99` | `RUNBOOK-2026-12-04-project-r11.md`, with chapter 8A listing every check, where it runs, its baseline, its local command and its pin; round 10 moved to `process/archive/` |

Card number 602 was not used: the push it would have carried was the Architect's to approve and the Supervisor's to do.

## Where the work departed from the plan, and why

- **The kernel in CI tracks `main`, unpinned.** The workflow's own comment and the refactor's sequence keep substrate-ui's `main` working with the kernel's `main`; the cost is that the branch had to take substrate-ui's `main` whenever the kernel moved (three merges, below).
- **vulture runs at 60, not 80.** At 80 vulture reports no unused function: its README gives functions 60%.
- **Client-spec coverage runs through c8, not Node's own coverage.** Node merges each spec process's coverage in directory order and its merge depends on that order (Node 22.23.5 `coverage.js`); 45 identical runs gave lines 81.73–82.09%. c8's totals and covered sets were identical across 40 runs; only hit counts varied, from `batch_fold.spec.ts`, and no gate reads hit counts.
- **Dead code is baselined per finding.** knip could hold exports only per file, which exempted nine files, `web/app/App.tsx` among them; vulture's first config left `gen_demo_records.py` out whole. The per-finding script surfaced 26 findings those holds had hidden.
- **vite went up three majors.** Its only fixed release was 8.4.1; the advisories are in its dev server, but the toolchain was held to no high advisory. All 137 stages of `gates:electron` passed on vite 8.
- **tar is allowlisted, not fixed.** An `overrides` entry for tar 8.1.2 packaged and smoke-tested green, but tar 8 removed the stream `extract` that `node-gyp` 12.4.0 calls at `lib/install.js:233`; packaging never reaches that call, so its green proved nothing. The 18 ids are revisited when `node-gyp` or `app-builder-lib` admits tar 8.
- **dependency-cruiser is 17.4.3, not 18.x.** 18.x declares a Node range that excludes this machine's 25.9.0 and would block every commit.
- **Card numbers start at 600.** The refactor was using 496 and 497 twice on `main`.

## Mistakes the Supervisor made, and what fixed them

- Review round 1 said the TypeScript complexity limit could not run in the hook and that `signals_gen.ts` needed a fix; both were wrong, and review round 2 replaced it.
- Card 627 put the audit step before the build in the `web` job, where its failure would have skipped the build and specs; sprint 628 moved it to its own job.
- A hook comment edited to begin `# shellcheck` was read by ShellCheck as a directive and refused a commit; the line was reworded.
- The hook count in `WORKING_AGREEMENT.md` and `.githooks/pre-commit` went stale three times as hooks were added, and was corrected each time.
- Card 621's test for a deterministic gate (identical LCOV files) was stricter than the gates need; the test became identical totals and covered sets.
- A message to the refactor session about `server.py`'s mypy errors was started and stopped at the Architect's word; the errors were the refactor's, and the refactor fixed them on its own (`aaf25b2`).
- Merging the refactor's unpushed `main` was first run as a trial to be undone; the Architect called that overkill, and the merge was committed.

## Merges with `main`

| Commit | Took | Why |
|---|---|---|
| `a3918cf` | `origin/main` at `e5eac32` | kernel sprint 500 moved `substrate.constants`; hosted CI failed on the old import |
| `ee47187` | `origin/main` at `aaf25b2` | kernel sprint 503 moved the task and run tables; `aaf25b2` also fixed `server.py`'s mypy errors, so the build passed end to end; its two unformatted signatures got the formatter's 8 lines |
| `c19e30e` | local `main` at `dab9eca` | the follow-ons of kernel sprints 504–507; the merge exposed that ESLint and dependency-cruiser read the gates' scratch folder, which the commit fixed |
| `1b2f968` | local `main` at `6483dfd` | the follow-on of kernel sprint 513 |

Each merged tree passed the hook list, the build, the specs and pytest before it was committed; `c19e30e` also passed packaging and `gates:electron` (134 gates).

`main` was then moved forward to `1b2f968` with a fast-forward in the main checkout and pushed (`aaf25b2..1b2f968`).

## State on 2026-12-04

- Hosted CI on the branch passed all four jobs (`server-tests`, `web`, `secrets`, `audit`) on runs `47303705606`, `47306479695` and `47307508207`. The first runs after the push, `47412179706` (`main`) and `47412183744` (branch), failed in `server-tests` and `web` on `ModuleNotFoundError: No module named 'substrate.topologies.session.run'`, a module in the kernel's unpushed commits; `audit` and `secrets` passed.
- The kernel's local `main` is 24 commits ahead of GitHub; CI checks out the kernel from GitHub, so a substrate-ui commit that needs those 24 fails there until the kernel is pushed.
- The main checkout's `node_modules` predates the new dev dependencies (`typescript-eslint`, knip, dependency-cruiser and others missing; vite 5.4.21). Its next commit fails the hook's `eslint` and `dead-code` checks until `npm ci` runs there. A dev Electron app ran from that `node_modules` (pid 30597) when `main` moved, so `npm ci` was not run.
- Baselines on the day they landed: ESLint suppressions 2,164 (125 complexity, 694 type-aware and hooks in `web/`, 1,345 in `harness/`); 27 complex Python functions; 26 dead-code findings plus knip's held files and dependencies; 4 import cycles; 42 gitleaks false positives; 18 tar advisories.

## Findings handed on

These are about the app's code or tests, not the tooling, and are on `BLACKBOARD.md` for the security and refactor work:

- CodeQL's first analysis: 74 open alerts, 48 high and 26 medium; 71 are in the app's code (45 `py/path-injection` in `server.py`'s file endpoints, 23 `js/bad-code-sanitization`); the 3 on `ci.yml` close when CodeQL analyses `main`.
- The Electron review's 5 gaps: no permission handler; `will-navigate` lets `file:` and `data:` through; five IPC handlers do not check `senderFrame`; no Electron fuses; Electron 44.9.1 behind 44.12.1.
- The packaged-app smoke test fails some runs on the same bundle, on vite 5 and vite 8 alike.
- `batch_fold.spec.ts` takes a slightly different path on identical runs.
- mutmut cannot mutate `server.py` (7,376 lines become a 50 MB file) and gets no result from `scripts/*.py`; the server split in refactor stage 4 changes the first.
