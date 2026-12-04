# Sprint 608 — the working agreement names the nine hooks; gitleaks allows the issuer UUID

```yaml
---
id: 608
status: closed
phase: analysis-tooling wave B
pass_kind: docs
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (follow-up to B3 and B4)
---
```

## scope

Two gaps left by sprints 605–607 (BLACKBOARD, 2026-12-03 `built` entry for 605–607). First, `WORKING_AGREEMENT.md` says the commit hook runs seven hooks and its "Dependency policy" names only pre-commit; the list now has nine (`shellcheck` from `shellcheck-py` `v0.11.0.1-1`, `gitleaks` at `v8.30.1`), and `AGENTS.md` requires a new dependency to appear in the permitted list. Second, the staged gitleaks hook flags the App Store Connect issuer UUID (`APPLE_API_ISSUER=…`, rule `generic-api-key`), which `WORKING_AGREEMENT.md` "External SDK bridge mappings" records as "Not a secret"; every new archive copy of `WORKING_AGREEMENT.md` repeats that line, so the hook would refuse the next one. Add a `.gitleaks.toml` that extends gitleaks's default rules and allowlists that one UUID value, and only that value. Verifiable property: `WORKING_AGREEMENT.md` names nine hooks and both new tools; a staged new file holding the issuer line passes the hook, and a staged fake GitHub token still fails it.

**Verify first:** gitleaks's README at tag `v8.30.1` (github.com/gitleaks/gitleaks) for `.gitleaks.toml`, `[extend] useDefault = true`, `[allowlist]` / `[[allowlists]]` with `regexes` and `regexTarget`, and where gitleaks looks for the config by default (and whether the pre-commit hook and the CI `gitleaks git` command both find it). Cite the URLs and the wording relied on.

## prerequisites

- 605, 606, 607 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `WORKING_AGREEMENT.md` — "Dependency policy", "Build and verification commands" (the "Commit hook" line), "External SDK bridge mappings" (lines about the issuer UUID).
- `.pre-commit-config.yaml`, `.github/workflows/ci.yml` (job `secrets`), `gitleaks-baseline.json`.
- `process/signal_reports/sprint-607-report.md` — the open question and the tested allowlist shape.

## signal contract

### Emits

None. Docs and scanner configuration only.

### Consumes

- The files above.

### Invariants

- The allowlist matches the one issuer UUID value only (the exact string, anchored), not the rule, not a file path, not a pattern broad enough to cover other UUIDs.
- gitleaks's default rules stay on (`useDefault = true`).
- `gitleaks-baseline.json` is not changed.

## artifact contract

### Files created

- `.gitleaks.toml`.
- `process/signal_reports/sprint-608-report.md`.

### Files modified

- `WORKING_AGREEMENT.md` — the "Commit hook" line names the nine hooks; "Dependency policy" names `shellcheck-py` (pinned tag, run by pre-commit) and gitleaks (pinned tag in the hook, pinned tarball and sha256 in CI). Edit those lines only (Edit tool).

### Content assertions

- `grep -c 'useDefault = true' .gitleaks.toml` prints `1`.
- `WORKING_AGREEMENT.md` contains `shellcheck-py` and `gitleaks`, and its "Commit hook" line names nine hooks.

### Command exit codes

Logs to `runs/packaged/sprint-608-<stamp>/NN-<name>.log`, each ending `exit=<n>`. Run gitleaks with `--redact` always.

- Plant A: copy `WORKING_AGREEMENT.md` to `zz_plant_wa_copy.md`, `git add` it, and run `uvx pre-commit@4.7.0 run gitleaks` — returns 0. Unstage and remove the copy.
- Plant B: a file `zz_plant_secret.txt` holding a fake `ghp_` token (random, grants nothing), staged — `uvx pre-commit@4.7.0 run gitleaks` returns non-zero with `github-pat`. Unstage and remove it.
- The CI history scan command (from `ci.yml` job `secrets`, with the local gitleaks 8.30.1 binary at `/opt/homebrew/bin/gitleaks`) returns 0.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.

## observation contract

### Input fixtures

- The two plant files, created and removed within the card.

### Expected log substrings

- Plant A: `Detect hardcoded secrets....Passed`.
- Plant B: `Failed` and `RuleID: github-pat`.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

The working agreement describes the nine-hook list and both new tools; a copy of the working agreement no longer trips gitleaks, and a real-format token still does.

## notes

- Do not commit or push. No plant file may remain.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the working agreement, the scanner config and 607's report.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: two plants, the history scan, the full list.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files; one concept (the record of the new scanners).
