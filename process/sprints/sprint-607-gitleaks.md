# Sprint 607 — gitleaks on staged changes and on the pushed history

```yaml
---
id: 607
status: closed
phase: analysis-tooling wave B
pass_kind: functional
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card B4)
---
```

## scope

Add gitleaks to `.pre-commit-config.yaml` so a commit that stages a secret is refused, and add a CI step that scans the repository's history, so a commit made with `--no-verify` is still caught on GitHub. Use gitleaks's own pre-commit hook definition (its `.pre-commit-hooks.yaml`) at a pinned release tag. gitleaks 8.30.1 is installed on this Mac (`/opt/homebrew/bin/gitleaks`), but the hook must not depend on that: it must work on the CI runner too. Verifiable property: a staged file holding a test secret is refused by `git commit`, and the CI history scan passes on the repository's history (or its findings are recorded in a baseline with a reason each).

**Verify first:** gitleaks's repository (github.com/gitleaks/gitleaks): its `.pre-commit-hooks.yaml` at the pinned tag (hook ids, `language`, `entry`), its README for `gitleaks git` and `gitleaks dir`, `--staged`, `--redact`, `--baseline-path`, `--log-opts`, and the `.gitleaksignore` file; pre-commit's documentation for the hook's `language` (if `golang`, how pre-commit obtains Go). The plan's source document quoted the hook command from a practitioner write-up, not from gitleaks; take nothing from it. Cite the URLs in the Signal Report.

## prerequisites

- 603 and 604 (closed): the list exists and CI runs it.

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md` — Wave B.
- `.pre-commit-config.yaml`, `.github/workflows/ci.yml` — the files this card changes.
- `WORKING_AGREEMENT.md` — "External SDK bridge mappings" names the one real secret (the App Store Connect key file, kept outside the repository); "Dependency policy".

## signal contract

### Emits

None. Hook and CI configuration only.

### Consumes

- `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, the repository's history.

### Invariants

- No secret is written to any committed file, log or report: run every gitleaks command with `--redact`, and the planted test secret is a fake made for the test (a string in a known secret format, such as a GitHub token pattern, that grants nothing).
- If the history scan finds real-looking secrets, do not copy them into any file; report each by commit hash, file path and rule id only.

## artifact contract

### Files created

- `process/signal_reports/sprint-607-report.md`.
- A baseline file (gitleaks's JSON report of today's history findings, redacted) only if the history scan reports findings; each finding's reason given in the Signal Report.

### Files modified

- `.pre-commit-config.yaml` — the gitleaks hook at a pinned `rev`.
- `.github/workflows/ci.yml` — one step in the `web` job (or its own small job, whichever the documentation supports more simply; say why) that scans history with gitleaks at a pinned version, redacted, with the baseline if one exists. The checkout for that step fetches full history (`fetch-depth: 0`) if the scan needs it; check the `actions/checkout` documentation.

### Content assertions

- The gitleaks hook's `rev:` is a release tag.
- The CI step pins gitleaks's version.

### Command exit codes

Logs to `runs/packaged/sprint-607-<stamp>/NN-<name>.log`, each ending `exit=<n>`.

- `uvx pre-commit@4.7.0 run gitleaks --all-files` (or the hook id the definition gives) returns 0.
- The history scan command the CI step runs, run locally with the same flags, returns 0 (with the baseline if one was needed).
- Planted regression: create `zz_plant_secret.txt` holding one fake secret in a format gitleaks detects by default; `git add` it; `git commit -m plant` returns non-zero with gitleaks named as the failing hook; then `git reset HEAD zz_plant_secret.txt` and remove the file. `git log -1` is unchanged.
- `uvx pre-commit@4.7.0 run --all-files` returns 0.
- YAML parse of `ci.yml` returns 0.

## observation contract

### Input fixtures

- The repository's history at `HEAD`; the planted file, created and removed within the card.

### Expected log substrings

- Plant: the gitleaks hook `Failed` and a redacted finding naming the rule id.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None. The CI step is observed by the Supervisor on the next push.

## done criteria

A staged secret is refused at commit; CI scans the history with a pinned gitleaks; today's history passes or its findings sit in a baseline with reasons.

## notes

- Do not commit (except the planted commit, which must fail) or push.
- The plant file must not exist after the card.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the list, the workflow and where the real secret lives.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: hook run, history scan, a plant.
- [x] Observation contract present.
- [x] Sprint sweet spot: two files; one concept.
