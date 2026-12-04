# Sprint 605 — ShellCheck in the list, and the first two scripts clean

```yaml
---
id: 605
status: closed
phase: analysis-tooling wave B
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card B3, part 1)
---
```

## scope

Add ShellCheck to `.pre-commit-config.yaml`, run through the `shellcheck-py` pre-commit hook (a PyPI wheel that carries the ShellCheck binary, so no system install is needed on this Mac or the CI runner), at a pinned release tag. ShellCheck covers the four scripts in `scripts/` (`fetch-python-runtime.sh` 287 lines, `relaunch.sh` 79, `release.sh` 149, `sync-kernel.sh` 43) and the hook `.githooks/pre-commit` (37 lines, no `.sh` suffix, so the hook must select it by shebang or name). This card adds the hook and fixes every finding in `scripts/relaunch.sh` and `scripts/sync-kernel.sh`. Card 606 fixes the other three files. Until 606 closes, the hook's `exclude` lists those three files, so the list stays green; 606 removes the exclusion. Verifiable property: the hook reports no finding on the two fixed scripts, and a planted finding in one of them is refused.

**Verify first:** the `shellcheck-py` project's README (github.com/shellcheck-py/shellcheck-py) for its pre-commit hook id and how to pin a release tag; ShellCheck's wiki page for each finding code you fix (shellcheck.net/wiki/SCxxxx), and pre-commit's documentation for `types: [shell]` (how pre-commit's `identify` library classifies a file by shebang). Cite the URLs in the Signal Report.

## prerequisites

- 603 (closed): `.pre-commit-config.yaml` exists.
- 604 (closed): CI runs the list, so this hook runs there too.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Wave B.
- `.pre-commit-config.yaml` — the list; this card adds one `repo:` entry.
- `scripts/relaunch.sh`, `scripts/sync-kernel.sh` — the scripts this card fixes; read each in full.
- `RUNBOOK-2026-11-12-project-r10.md` — where the scripts are used (`release.sh` in chapter 6; read to know what each script does before changing it).

## signal contract

### Emits

None. Shell-script and hook configuration only; no tag in `web/vm/signals/versions/current.json` fires.

### Consumes

- The two scripts; `.pre-commit-config.yaml`.

### Invariants

- Each fix preserves the script's behaviour: quoting, `local` declarations, `$(...)` over backticks, and the like. A finding whose fix would change behaviour (for example, word splitting the script relies on) is suppressed at its line with `# shellcheck disable=SCxxxx` and a reason after it on the same comment, not "fixed". Report each such case.
- No other file than the three named below changes.

## artifact contract

### Files created

- `process/signal_reports/sprint-605-report.md`.

### Files modified

- `.pre-commit-config.yaml` — one new `repo:` entry for `shellcheck-py` at a pinned `rev`, its hook covering shell files, with `exclude` naming `scripts/fetch-python-runtime.sh`, `scripts/release.sh` and `.githooks/pre-commit` (removed by card 606).
- `scripts/relaunch.sh`, `scripts/sync-kernel.sh` — the fixes. (Three files; the two scripts are one concept, the config one line-group.)

### Content assertions

- `.pre-commit-config.yaml` has a `shellcheck-py` repo with a `rev:` that is a release tag, not a branch.
- Each `# shellcheck disable=` line in the two scripts carries a reason on the same line.

### Command exit codes

Logs to `runs/packaged/sprint-605-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- Before fixing: `uvx pre-commit@4.7.0 run shellcheck --files scripts/relaunch.sh scripts/sync-kernel.sh` (with the exclusion not yet affecting these two) — record the findings, by code and line.
- Before fixing, for card 606's use: the same hook run on `scripts/fetch-python-runtime.sh scripts/release.sh .githooks/pre-commit` with the exclusion temporarily off — record the findings by file, code and line in the report under a heading "Findings for card 606". Restore the exclusion after.
- After fixing: `uvx pre-commit@4.7.0 run shellcheck --files scripts/relaunch.sh scripts/sync-kernel.sh` returns 0.
- `bash -n scripts/relaunch.sh` and `bash -n scripts/sync-kernel.sh` return 0 (syntax).
- `uvx pre-commit@4.7.0 run --all-files` returns 0 (all hooks, eight ids now).
- Planted regression: add the line `echo $1` to the end of `scripts/sync-kernel.sh`; `uvx pre-commit@4.7.0 run shellcheck --files scripts/sync-kernel.sh` returns non-zero naming `SC2086`; remove the line (`git diff scripts/sync-kernel.sh` then shows only the card's fixes).

## observation contract

### Input fixtures

- The two scripts at `HEAD`.

### Expected log substrings

- After-fix run: `shellcheck....Passed`.
- Plant: `SC2086`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. The scripts' runtime behaviour is not exercised here (`relaunch.sh` quits and relaunches the installed app; `sync-kernel.sh` changes the kernel checkout); the fixes are limited to changes that do not alter behaviour, which the report lists line by line.

## done criteria

ShellCheck runs in the list at a pinned tag; `relaunch.sh` and `sync-kernel.sh` pass it; a planted `SC2086` is refused; the findings in the other three files are recorded for card 606.

## notes

- Do not run `relaunch.sh` or `sync-kernel.sh`. Do not commit or push.
- `shellcheck` is not installed on this Mac; the pre-commit hook brings its own. Do not install anything system-wide.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the scripts and the list.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: hook runs before and after, a syntax check, a plant.
- [x] Observation contract present; runtime behaviour bounded by the no-behaviour-change invariant.
- [x] Sprint sweet spot: two scripts and one config entry; one concept.
