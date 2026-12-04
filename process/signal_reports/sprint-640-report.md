# Sprint 640 report: the runbook's round 11

status: complete-partial; `uvx pre-commit@4.7.0 run --all-files` not run (the permission classifier denied a command holding it during sprint 639; it was not retried).

## What changed from round 10, section by section

`RUNBOOK-2026-12-04-project-r11.md` is round 10 carried forward (the archived copy is byte-identical to `git show HEAD:RUNBOOK-2026-11-12-project-r10.md`; `cmp` exit 0) with these edits.

| Section | Change |
| --- | --- |
| Header | Round 11, dated 2026-12-04; names round 10's archive path. "Last updated" 2026-12-04. |
| "Last run end to end" | Round 10's value kept. No full chapter 5 run happened on branch `analysis-tooling`; the row now says so and names the partial runs (steps 1 - 7, `runs/packaged/sprint-601-20261203T193459/`). |
| 1.5 The build system | Adds `.pre-commit-config.yaml` and `.github/workflows/ci.yml`. |
| 2 Inventory | Adds rows for the check list, CI, and the five baseline files. |
| 3 Prerequisites | Node line: no `engines` key in `package.json` (round 10 said "names no minimum", unchanged), CI runs Node 22, the coverage gate differs under 25.9.0. New line: `uvx` on `PATH`. |
| 4 Pick a chapter | Two rows: what a commit or CI runs; moving code a baseline lists. |
| 5 Build and install | Steps 1, 2, 3 name the hooks `ruff-check`, `ruff-format`, `gen-kinds`; step 4 says `eslint web/ harness/` against `eslint-suppressions.json` (round 10 said "eslint"); step 5 names the `signals` hook and CI's `test:unit:coverage`. One sentence says the hook list is a superset of steps 1 - 3 and the parity check. Step numbers are unchanged, so 5A's "steps 1 - 8 unchanged" holds. |
| 6 Release | Source of the stage list read as header lines 14 - 27 plus body lines 65 - 88; round 10 cited the header alone, which omits ruff and `vm_smoke`. The `CFBundleVersion` pointer moved from `electron-builder.config.js` line 101 (now `],`) to the `buildVersion` entry, lines 132 - 138. |
| 8 Tests only | Adds `test:unit:coverage`; `gates:electron` now names `csp_holds` and `electron_security`. |
| 8A Checks (new) | 8A.1 the thirteen hooks; 8A.2 the four CI jobs and every step; 8A.3 by-hand commands; 8A.4 the six rules; 8A.5 the five GitHub-side scans and where each is read. Each row carries where it runs, baseline, local command, pinned version. |
| 9 Working with the Architect | `WORKING_AGREEMENT.md` pointer moved from line 135 (now a Track 2 line) to line 162, the line that says each ask is written into the roadmap and `OPEN-ITEMS-2026-10-10.md`. |
| 10.1 Known failures | "None" replaced by two entries: the packaged-app smoke test's intermittent failures (`BLACKBOARD.md` 2026-12-04 `surfaced`), and `test:unit:coverage` reading 76.13% against 78 under Node 25.9.0. |
| 13 Conventions | Adds the baselines-follow-moved-code rule. |
| 14 References, 15 Session startup | Add the check configs and `ci.yml`. |
| 5A, 5B, 7, 11, 12 | Unchanged. |

## Files

- Created: `RUNBOOK-2026-12-04-project-r11.md`, `process/signal_reports/sprint-640-report.md`.
- Moved (`git mv`, staged): `RUNBOOK-2026-11-12-project-r10.md` to `process/archive/RUNBOOK-2026-11-12-project-r10.md`.
- Modified: `README.md` (line 45, the runbook's name), `WORKING_AGREEMENT.md` (line 177, the runbook's name), `harness/shakeout/editor_markdown_links.ts` (line 52, the path only).

## Command results

Logs in the folder named in `runs/packaged/sprint-640-*/` (one folder).

- Coverage script (hook ids, job ids, job names, every step name each found in chapter 8A): exit 0; missing list empty (`01-coverage-script.log`).
- `cmp process/archive/RUNBOOK-2026-11-12-project-r10.md <(git show HEAD:RUNBOOK-2026-11-12-project-r10.md)`: exit 0.
- `npm run build`: exit 0 (`02-build.log`).
- `npx tsx harness/shakeout/editor_markdown_links.ts`: exit 0; line `editor_markdown_links: ok` (`03-editor_markdown_links.log`).
- `uvx pre-commit@4.7.0 run --all-files`: not run.

## Cards that did not hold as written

- Two of the card's six chapter statements are not in `BLACKBOARD.md`. The baselines-follow-moved-code rule is in the plan's Scope and its decisions list (`PLAN-2026-12-03-analysis-tooling-r2.md`); the CPython 3.14.4 and kernel `uv.lock` scanner gap is in plan card D7. No `agent-resolved` entry records either. The runbook cites the plan.
- Plan card F1 says `WORKING_AGREEMENT.md` "gains the rule that baselines follow moved code". It has not: `grep -n -i 'baselines follow\|moved code' WORKING_AGREEMENT.md` returns nothing. Card 640 allows a file-name edit only there, so the rule is in the runbook (8A.4, 13) and not in the working agreement.
- Round 10 named the runbook by file in other places the card does not list: `process/sprints/sprint-508`, `-601`, `-605`, `-606` and five planning documents. These are closed records and were left as written.
- The kernel's `uv.lock` pins ruff 0.15.17 per `ci.yml`'s comment; this was not re-read in `../substrate/uv.lock`.

## Dual contract

Signal contract: no emits; pass. Artifact contract: files exist; coverage script exit 0; `cmp` exit 0; gate exit 0; pre-commit not run.

## Rubber Duck Pass

No signals fire from the documents. `editor_markdown_links` read the archived round 10 as its fixture and reported 11 `EDITOR_LINK_FOLLOWED`, `EDITOR_MARKDOWN_SHOWN` `["rendered","source"]`, `FILE_OPENED how link` 2, `NAVIGATION_BLOCKED external` 2, matching the gate's own expectations. No anomaly.
