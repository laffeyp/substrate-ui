# SIGNAL_REPORT — Sprint 608

Logs: `runs/packaged/sprint-608-20261203-213844/` (git-ignored), `00`-`05`, each ending `exit=<n>` where it runs a command. No real secret in any log or file; gitleaks ran with `--redact`; the plant token was random and is not recorded.

## 1. Observed

### scope_confirmation

> `WORKING_AGREEMENT.md` now names nine hooks and both new tools, and a new `.gitleaks.toml` extends gitleaks's default rules and allowlists the App Store Connect issuer UUID, one anchored value, so the next archive copy of the working agreement passes the hook. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read gitleaks's README at `v8.30.1` for config loading, `[extend] useDefault`, `[[allowlists]]`, `regexes`, `regexTarget`.
- Created `.gitleaks.toml`: `[extend] useDefault = true`; one `[[allowlists]]` with `regexes = ['''^ce7e5b05-566f-4024-bdfc-e7de968b3218$''']` (default `regexTarget`, `secret`).
- Edited two places in `WORKING_AGREEMENT.md`: the "Commit hook" line (seven to nine hooks, adding `shellcheck` and `gitleaks`) and the "Commit-hook tooling" bullet of "Dependency policy" (names `shellcheck-py` `v0.11.0.1-1`, gitleaks `v8.30.1`, the CI tarball with sha256, and `.gitleaks.toml`).
- Ran both plants, three controls, the history scan and the full hook list.

### signal_trace

None. Docs and scanner configuration only.

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- gitleaks README at the tag: https://github.com/gitleaks/gitleaks/blob/v8.30.1/README.md, "Load Configuration": order of precedence is `--config/-c`, env `GITLEAKS_CONFIG`, env `GITLEAKS_CONFIG_TOML`, then "A `.gitleaks.toml` file within the target path". The hook and the CI command both run from the repository root with target `.`, and neither passes `--config`, so both find the file.
- Same README, "Configuration": `[extend] useDefault = true` ("will extend the default gitleaks config built in to the binary"); "In v8.25.0 `[allowlist]` was replaced with `[[allowlists]]`"; "(global) regexTarget defaults to check the _Secret_ in the finding. Acceptable values for regexTarget are 'match' and 'line'"; "Allowlist arrays are appended".
- The README gives `regexTarget` values `match` and `line` for the global allowlist and says the default checks the secret. Choice made: the default (the extracted secret), with a `^...$` anchored regex. The control below shows the secret field of the finding is the bare UUID, so the anchored form matches.

### Results

| Command | Exit | Log |
| --- | --- | --- |
| `grep -c 'useDefault = true' .gitleaks.toml` | prints 1 | 00 |
| Plant A: `cp WORKING_AGREEMENT.md zz_plant_wa_copy.md`, `git add`, `uvx pre-commit@4.7.0 run gitleaks` | 0, `Detect hardcoded secrets....Passed` | 01 |
| Plant B: `zz_plant_secret.txt` with random `GITHUB_TOKEN=ghp_`+36 chars, staged, same command | 1, `Failed`, `RuleID: github-pat`, `File: zz_plant_secret.txt`, `Line: 1` | 02 |
| Control a: `gitleaks dir` on a copy of the working agreement, no config | 1, `leaks found: 1` | 03 |
| Control b: same copy with `.gitleaks.toml` beside it | 0, `no leaks found` | 03 |
| Control c: a different UUID on an `APPLE_API_ISSUER=` line, with `.gitleaks.toml` | 1, `leaks found: 1` | 03 |
| History scan, CI command, `/opt/homebrew/bin/gitleaks` 8.30.1, 1410 commits | 0, `no leaks found` | 04 |
| `uvx pre-commit@4.7.0 run --all-files` | 0, nine ids Passed | 05 |

Plant A alone cannot show the allowlist is what passed it, so control a (fails without the config) and control c (a different UUID still fails with it) carry that. Both plants were unstaged with `git reset -q HEAD <file>` and removed; `git status` afterwards lists no `zz_plant*`, `git diff --cached` is empty, `gitleaks-baseline.json` has no diff. `.pre-commit-config.yaml` is unmodified in this card, so it needed no staging.

Note on plant A: pre-commit stashes unstaged tracked changes during the run; `.gitleaks.toml` is untracked, so it stayed in the tree and was read. Once committed it is tracked and read the same way.

### dual_contract_self_grade

**signal contract:** `Emits` empty; pass.

**artifact contract:** `.gitleaks.toml` exists (non-zero, `useDefault = true` count 1) [pass]; `WORKING_AGREEMENT.md` contains `shellcheck-py` and `gitleaks` and its "Commit hook" line says nine hooks [pass]; every command in the card returned the expected code [pass]; this report exists [pass].

**overall:** pass.

### blackboard_append

Not written (forbidden by the brief). Entry for the Supervisor:

```
- **2026-12-03 agent-resolved** — Allowlist for the App Store Connect issuer UUID in gitleaks. Decision: .gitleaks.toml extends the default rules and allowlists the one UUID, anchored (^value$, default regexTarget secret); the hook and the CI scan both read it from the repository root. Grounds: project — WORKING_AGREEMENT.md ("Not a secret"), sprint 607 report; SDD — plan r2 B3/B4; practice — gitleaks README v8.30.1 (Load Configuration, Configuration). Revisit if: the issuer UUID changes, or a second non-secret identifier needs listing.
```

## 4. Hypothesis

### rubber_duck_observations

No signals; the narration is the command record: plant A passed, plant B refused by `github-pat`, the control without the config failed, the control with a different UUID failed, history clean. Observations: (1) the pre-commit gitleaks pass on `--all-files` scans only the staged diff and says nothing by itself, so the plants and controls carry the evidence (recorded in 607's report too); (2) the allowlist value appears in `.gitleaks.toml` and `WORKING_AGREEMENT.md` in plain text, which the allowlist covers by design.

### status_and_blockers

`status: complete`

### artifact_payloads

Created: `.gitleaks.toml`, this report. Modified: `WORKING_AGREEMENT.md` (two lines, "Commit hook" and the "Commit-hook tooling" bullet). Contents are in the working tree.
