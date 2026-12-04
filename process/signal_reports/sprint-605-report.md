# SIGNAL_REPORT — Sprint 605

Logs: `runs/packaged/sprint-605-20261203-212519/` (git-ignored), `01`–`09`, each ending `exit=<n>`.

## 1. Observed

### scope_confirmation

> ShellCheck joins `.pre-commit-config.yaml` through the `shellcheck-py` hook at a pinned release tag, and every finding in `scripts/relaunch.sh` and `scripts/sync-kernel.sh` is cleared without changing either script's behaviour. Until card 606, the hook's `exclude` skips the three other shell files. No commit, no push, no BLACKBOARD edit.

### work_performed

- Read the card, `AGENTS.md`, the report template, plan r2 Wave B, the config, both scripts and the runbook in full.
- Checked the documentation the card names (sources below), then added a `repo: https://github.com/shellcheck-py/shellcheck-py`, `rev: v0.11.0.1-1`, `id: shellcheck` entry to `.pre-commit-config.yaml`, and corrected the header comment, which said every hook was `repo: local`.
- Ran the hook on the five shell files with no exclusion (`01`, `02`), recorded the findings, fixed `scripts/relaunch.sh` (one suppression, two renames), left `scripts/sync-kernel.sh` as is (no finding), then added the `exclude`.
- Ran the card's commands (table in Delta) and the planted regression (`09`).

### signal_trace

None. Configuration and shell scripts only; no tag in `web/vm/signals/versions/current.json` fires.

### signal_trace_tags

None.

## 2. Expected

> The card's `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- shellcheck-py README and `.pre-commit-hooks.yaml`: https://github.com/shellcheck-py/shellcheck-py (README sample: `rev: v0.11.0.1-1`, `id: shellcheck`; hook definition: `entry: shellcheck`, `language: python`, `types: [shell]`, `exclude_types: [zsh]`, `require_serial: true`). `gh api repos/shellcheck-py/shellcheck-py/tags` lists `v0.11.0.1-1` as the newest tag, so `rev` is a release tag, not a branch.
- pre-commit `types` and `exclude`: https://pre-commit.com/ ("Filtering files with types": types come from the `identify` library, https://github.com/pre-commit/identify; "tags by shebang" is `identify/interpreters.py`, where `bash` maps to `{'shell','bash'}`). `.githooks/pre-commit` has `#!/usr/bin/env bash`; `uvx --from identify identify-cli .githooks/pre-commit` prints `["bash", "executable", "file", "shell", "text"]` (log `10`, exit 0), so `types: [shell]` selects it. `--all-files` selected the four scripts, the hook, the two extra files below, and no `.md`.
- Finding pages: https://www.shellcheck.net/wiki/SC2086 (the exception section: split-on-purpose is not fixed by quoting), https://www.shellcheck.net/wiki/SC2034 (use `_` for a throwaway variable), https://www.shellcheck.net/wiki/Directive (a reason goes at the end of the directive line, `# shellcheck disable=SC1234 # this is intentional`).

### Findings before the fix

`01-before-fix-two.log` (exit 1), the two scripts:

- `scripts/relaunch.sh:31` SC2086 (info): `kill -9 $pids`.
- `scripts/relaunch.sh:69` SC2034 (warning): `for i in $(seq 1 100)`, `i` unused.
- ShellCheck reports one SC2034 per run; after line 69 was fixed, `03-mid-fix.log` showed `relaunch.sh:42` SC2034 (`for i in $(seq 1 30)`). Three findings in total.
- `scripts/sync-kernel.sh`: none.

### Findings for card 606

`02-before-fix-for-606.log` (exit 1), the three files, exclusion off. File, code, line:

- `scripts/fetch-python-runtime.sh:147` SC2010 (`for d in $(ls -1 "$STDLIB" | grep -v ... | grep -v ...)`)
- `scripts/fetch-python-runtime.sh:148` SC2115 (`rm -rf "$STDLIB/$d"`)
- `scripts/fetch-python-runtime.sh:189` SC2010 (`for entry in $(ls -1 "$SP" | grep -v "^_bundle.zip$")`)
- `scripts/fetch-python-runtime.sh:190` SC2115 (`rm -rf "$SP/$entry"`)
- `scripts/release.sh:53` SC2001 (style), `:54` SC2001 (style), `:57` SC2155 (`export SUBSTRATE_UI_COMMIT="$(git -C "$REPO" rev-parse HEAD)"`), `:76` SC2001 (style), `:124` SC2001 (style)
- `.githooks/pre-commit`: none.

One-per-run caveat: ShellCheck de-duplicates some repeated codes per variable (SC2034 above), so 606 re-runs after each fix.

### Gap in the card: two more tracked shell files

`uvx pre-commit@4.7.0 run shellcheck --all-files -v` (before the exclusion) also selected two tracked files that are not repository scripts:

- `harness/fixtures/code/fetch-python-runtime.sh` (SC2010 and SC2115 at lines 147, 148, 175, 176). It is an older copy of the script, listed in `harness/fixtures/code/README.md` as "copied unchanged from its source", and `harness/shakeout/editor_colours_seen.ts` opens it as an editor-highlighting input. Fixing it would change the fixture.
- `runs/packaged/next-rebuild-20261128-224329/17-20.sh` (SC2034 and others at lines 26, 29, 40, 92, 95). It is a recorded run script, committed as a record.

Decision (agent-resolved, for the Supervisor to record): the hook's `exclude` also carries `harness/fixtures/` and `runs/`, permanently, with a comment saying why. Without it `--all-files` cannot return 0 and the card's done criterion fails. The consequence for card 606: its "no `exclude` on the ShellCheck hook" assertion cannot hold in the letter; 606 removes the three script entries and keeps `^(harness/fixtures/|runs/)`. Grounds: project, `harness/fixtures/code/README.md` ("copied unchanged"); `AGENTS.md` ("The audit trail is the work").

### Fixes, line by line (`git diff scripts/relaunch.sh`)

- Line 31 `kill -9 $pids`: suppressed, not quoted. `pids` is `pgrep` output, one pid per line, and `kill` must receive each as its own argument; quoting would pass one argument `123\n456` and break the kill. Line added above it: `# shellcheck disable=SC2086 # pgrep prints one pid per line; kill needs each as its own argument`.
- Lines 42 and 69 `for i in` becomes `for _ in`. `i` is never read in either loop body; `scripts/sync-kernel.sh:37` already uses `_`. Behaviour identical.

Every `shellcheck disable` in the two scripts: the one above (reason on the same line). No baseline file.

### dual_contract_self_grade

**signal contract:** `Emits` empty; pass.

**artifact contract:**

| Command | Result | Log |
| --- | --- | --- |
| `uvx pre-commit@4.7.0 run shellcheck --files scripts/relaunch.sh scripts/sync-kernel.sh`, before | exit 1, SC2086 and SC2034 | `01` |
| same, on the three other files, exclusion off | exit 1, findings above | `02` |
| same as the first, after the fix | exit 0, `shellcheck....Passed` | `04` |
| `bash -n scripts/relaunch.sh` | exit 0 | `05` |
| `bash -n scripts/sync-kernel.sh` | exit 0 | `06` |
| `uvx pre-commit@4.7.0 run shellcheck --all-files -v` | exit 0, `Passed` | `07` |
| `uvx pre-commit@4.7.0 run --all-files` | exit 0; typecheck, signals, status-literals, eslint, ruff-check, ruff-format, gen-kinds, shellcheck all `Passed` (eight ids) | `08` |
| Plant: `echo $1` appended to `scripts/sync-kernel.sh`, shellcheck hook run on it | exit 1 | `09` |

Plant refusal line: `In scripts/sync-kernel.sh line 44: echo $1 ... ^-- SC2086 (info): Double quote to prevent globbing and word splitting.` After restoring the saved copy, `git diff --stat scripts/sync-kernel.sh` is empty, and `git status` lists only `.pre-commit-config.yaml` and `scripts/relaunch.sh` as modified.

Content assertions: `rev: v0.11.0.1-1` is a release tag; the one `# shellcheck disable=` line carries its reason on the same line. Scripts were not run (`relaunch.sh`, `sync-kernel.sh`).

**overall:** pass.

### blackboard_append

Not written (the brief forbids a BLACKBOARD edit). Entry for the Supervisor:

```
- **2026-12-03 agent-resolved** — ShellCheck hook scope: harness/fixtures/ and runs/ hold shell files that are not repository scripts. Decision: the hook excludes both permanently. Grounds: project — harness/fixtures/code/README.md ("copied unchanged"), the editor gate that opens the fixture; SDD — AGENTS.md ("The audit trail is the work"); practice — pre-commit `exclude` (https://pre-commit.com/). Revisit if: a script is added under either folder that should be linted.
```

## 4. Hypothesis

### rubber_duck_observations

No signals fired, so the narration is the command record: the hook ran red on five files, went green on two after three edits, and went red again on a planted `echo $1` with the code the card named. Observations: (1) vocabulary gap, none; (2) payload anomaly, none; (3) a gap in the card (the two extra tracked shell files), disposition `recorded` above.

### status_and_blockers

`status: complete`

### artifact_payloads

Files changed: `.pre-commit-config.yaml` (new `repo:` entry with `exclude`; header comment), `scripts/relaunch.sh` (diff above). `scripts/sync-kernel.sh` unchanged.
