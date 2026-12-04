# SIGNAL_REPORT — Sprint 606

Logs: `runs/packaged/sprint-606-20261203-212747/` (git-ignored), `01`–`05`, each ending `exit=<n>`.

## 1. Observed

### scope_confirmation

> Every ShellCheck finding in `scripts/fetch-python-runtime.sh`, `scripts/release.sh` and `.githooks/pre-commit` (the list 605 recorded) is cleared or suppressed with a reason on the directive line, and the three files leave the ShellCheck hook's `exclude`. No commit, no push, no BLACKBOARD edit, `release.sh` not run.

### work_performed

- Read the card, 605's findings, the three files and the runbook (chapters 5 step 8 and 6) in full.
- Fixed `fetch-python-runtime.sh` (two `ls | grep` loops replaced by globs) and `release.sh` (one `export` split, four suppressions); `.githooks/pre-commit` had no finding.
- Removed the three files from the hook's `exclude`; what remains is `'^(harness/fixtures/|runs/)'`, the permanent exclusion explained in report 605 ("Gap in the card").
- Ran the card's commands, then the hook directly with a staged README change.

### signal_trace

None. Shell scripts and hook configuration only.

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- https://www.shellcheck.net/wiki/SC2010 (ls | grep: "Use a glob or a for loop with a condition"; the correct-code section is `for f in ./*; do case $f in ... esac; done`).
- https://www.shellcheck.net/wiki/SC2115 (`"${var:?}"` guards `rm -rf "$var/..."`; the glob form below never builds a path from a variable that could be empty).
- https://www.shellcheck.net/wiki/SC2155 (`export foo="$(cmd)"` masks `cmd`'s exit status; correct code assigns, then exports).
- https://www.shellcheck.net/wiki/SC2001 (the bash replacement `${var//search/replace}`; its table shows `s/^foo/bar/` mapping to `${var/#foo/bar}`, which anchors at the start of the string, where sed's `^` anchors at the start of every line).
- https://www.shellcheck.net/wiki/Directive (reason at the end of the directive line).

### Fixes, line by line

`scripts/fetch-python-runtime.sh`

- Was lines 147–149, SC2010 + SC2115. `for d in $(ls -1 "$STDLIB" | grep -v "^site-packages$" | grep -v "^lib-dynload$"); do rm -rf "$STDLIB/$d"; done` becomes `for entry in "$STDLIB"/*; do case "${entry##*/}" in site-packages|lib-dynload) continue ;; esac; rm -rf "$entry"; done`. Same set of victims: every non-hidden entry of `$STDLIB` except the two names (`ls -1` hides dotfiles, and so does the glob). Names with spaces now work, which the `$(ls ...)` form did not.
- Was lines 189–191, SC2010 + SC2115. The same change for `$SP`, skipping `_bundle.zip`: `for entry in "$SP"/*; do [ "${entry##*/}" = "_bundle.zip" ] && continue; rm -rf "$entry"; done`. This loop's body does not end on the `&&` list, so `set -e` cannot see the skip as a failure.

`scripts/release.sh`

- Line 57, SC2155. `export SUBSTRATE_UI_COMMIT="$(git -C "$REPO" rev-parse HEAD)"` becomes an assignment on one line and `export SUBSTRATE_UI_COMMIT` on the next. One difference, and it is what the lint exists for: a failing `git rev-parse HEAD` now aborts under `set -e`, where `export` used to swallow it and carry an empty commit on to the Info.plist grep at lines 99–100. Line 49 already ran `git status` in the same repository, and line 58 already assigns `KERNEL_COMMIT` the unmasked way, so the same failure was already fatal one line earlier.
- Lines 53, 54, 76, 124, SC2001, suppressed, not rewritten. Each `echo "$X" | sed 's/^/    /'` indents every line of a multi-line variable; `${var//}` replaces within the whole string and `${var/#/}` anchors only at the start of the string, so a rewrite means a `$'\n'` substitution plus a first-line special case, in a script that signs and notarizes and cannot be run here. Line 76's sed also substitutes `$TEST_HOME` with `~`. Four directives, each with its reason on the directive line.

`.githooks/pre-commit`

- No finding. The comment above the `uvx` call said "seven hooks" and listed seven ids; it now says eight and names the shellcheck hook (605 added it). `set -euo pipefail` and `uvx pre-commit@4.7.0 run` are untouched.

`.pre-commit-config.yaml`: `exclude` went from `'^(harness/fixtures/|runs/|scripts/fetch-python-runtime\.sh$|scripts/release\.sh$|\.githooks/pre-commit$)'` to `'^(harness/fixtures/|runs/)'`, and its comment dropped the sentence about the three scripts. `grep -n exclude .pre-commit-config.yaml` shows that line (77) as the only `exclude` on the ShellCheck hook; the other matches are the words in header and ruff-entry comments. The card's "no `exclude`" assertion does not hold in the letter, for the reason in report 605.

Every `shellcheck disable` added in this card (all in `scripts/release.sh`, reason on the same line): lines 53 and 55 (above the two `[ -n ... ] && { ... sed ...; }` commands), 79 and 128 (above the two `echo | sed` lines), each `# shellcheck disable=SC2001 # sed anchors the indent at the start of every line; ${var//} cannot`. No baseline file.

### dual_contract_self_grade

**signal contract:** `Emits` empty; pass.

**artifact contract:**

| Command | Result | Log |
| --- | --- | --- |
| `bash -n scripts/fetch-python-runtime.sh` | exit 0 | `01-bash-n-fetch-python-runtime.sh.log` |
| `bash -n scripts/release.sh` | exit 0 | `01-bash-n-release.sh.log` |
| `bash -n .githooks/pre-commit` | exit 0 | `01-bash-n-pre-commit.log` |
| `uvx pre-commit@4.7.0 run shellcheck --all-files` | exit 0, `shellcheck....Passed` | `02` |
| `uvx pre-commit@4.7.0 run --all-files` | exit 0, eight ids `Passed` | `03` |
| `npm run pack:runtime` | exit 0; `ready — 76M, 1319 files`, `imports ok`, `token count ok: hello world = 2`, `adapters import gate ok (4 modules)`, `moved 7 Mach-O files`; `kernel 1.1.2 at 6d3b2daacd92 (releasable: true)`; no `VERIFICATION_BUILD` file | `04` |
| `.githooks/pre-commit` run directly, with `README.md` and `.pre-commit-config.yaml` staged | exit 0; typecheck, signals, status-literals, eslint, gen-kinds `Passed`; ruff-check, ruff-format, shellcheck `Skipped (no files to check)` | `05` |

Before the loops were trusted, the tree they left was read back: `build/python/lib/python3.14` holds `lib-dynload` and `site-packages`; `site-packages` holds `_bundle.pth`, `_bundle.zip`, `hf_xet`, `msgspec`, `substrate`, `substrate_kernel-1.1.2.dist-info`, `tokenizers`, `yaml`, which is the layout the script's step-6 comment describes. `release.sh` was not run; it was checked by `bash -n`, ShellCheck and the line-by-line reading above.

The hook check needed one correction to the card's recipe. A first run with only `README.md` staged exited 1 with pre-commit's own `[ERROR] Your pre-commit configuration is unstaged. git add .pre-commit-config.yaml to fix this.` (`05` holds the successful run; the failed one was overwritten, and its text is quoted here). pre-commit refuses to run while its config is modified and unstaged, so the second run staged `.pre-commit-config.yaml` as well. After it, both files were unstaged again, `README.md` was restored byte-for-byte from a copy, and `git diff` of the working tree equals the diff taken before the run; `git log -1` still reads `43c462a`.

**overall:** pass, with the `exclude` assertion unmet in the letter (above).

### blackboard_append

Not written. The `agent-resolved` entry proposed in report 605 covers the permanent `harness/fixtures/` and `runs/` exclusion; nothing new here.

## 4. Hypothesis

### rubber_duck_observations

No signals fired; the narration is the command record. The hook was red on the three files at the start (605's findings) and is green on them now. Observations: (1) timing, the first `.githooks/pre-commit` run failed before any hook ran because of the unstaged config, a property of pre-commit and of this recipe, `resolved-here`; (2) a comment edit I made in `.githooks/pre-commit` put `# shellcheck)` at the start of a line and ShellCheck read it as a directive (SC1072/SC1073, twice, before it was rewrapped), which also means any future comment line starting `# shellcheck` in a script is parsed as a directive, `recorded`.

### status_and_blockers

`status: complete-partial; deferred: none; the "no exclude" content assertion cannot hold in the letter (see report 605, Gap in the card)`

### artifact_payloads

Files changed: `scripts/fetch-python-runtime.sh`, `scripts/release.sh`, `.githooks/pre-commit`, `.pre-commit-config.yaml`; diffs as listed under "Fixes, line by line".
