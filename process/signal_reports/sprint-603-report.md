# SIGNAL_REPORT — Sprint 603

Logs: `runs/packaged/sprint-603-20261203T211018/` (git-ignored, as for 600 and 601), each ending `exit=<n>`.

## 1. Observed

### scope_confirmation

> One `.pre-commit-config.yaml` holds the seven checks of the commit hook as `repo: local` hooks (`typecheck`, `signals`, `status-literals`, `eslint`, `ruff-check`, `ruff-format`, `gen-kinds`); `.githooks/pre-commit` runs it through `uvx pre-commit@4.7.0 run`. A staged ruff `E402` and a staged `const z = 1;` in `web/` are each refused, and the list passes on the tree. No source file, no `ci.yml`, no BLACKBOARD edit; nothing committed.

### work_performed

- Read pre-commit's documentation (pre-commit.com) and PyPI's JSON for the current release before writing configuration (sources below).
- Created `.pre-commit-config.yaml`: `minimum_pre_commit_version: '4.7.0'`, one `repo: local` entry, seven hooks with the card's ids.
- Rewrote `.githooks/pre-commit` by Edit: header intent and `--no-verify` warning kept and updated; the three inline checks replaced by `uvx pre-commit@4.7.0 run`.
- Edited `.githooks/README.md` ("What runs", "Bypass") and two places in `WORKING_AGREEMENT.md` (the "Commit hook" line; one new bullet under "Dependency policy").
- Ran validate-config, `run --all-files`, both planted commits and the timings; removed the one plant file; restored `web/vm/kinds.ts` and `README.md` byte-identical.

### signal_trace

None; the card changes hook configuration and fires no tag from `web/vm/signals/versions/current.json`. `npm run signals` ran inside the list (hook `signals`, Passed).

### signal_trace_tags

None.

### Sources verified (Verify first)

- Latest release: `https://pypi.org/pypi/pre-commit/json` returned `info.version` = `4.7.0`, wheel and sdist uploaded 2026-10-12. Pinned in `.githooks/pre-commit` (`uvx pre-commit@4.7.0`) and `minimum_pre_commit_version`. Not a floating version.
- `https://pre-commit.com/`, section "unsupported": "new in 4.4.0: previously language: system. the alias will be removed in a future version". Consequence: the card's `language: system` is renamed; the config uses `language: unsupported`, which needs 4.4.0 or later (4.7.0 pinned). The same section: "This hook type will not be given a virtual environment to work with", which is what the lockfile-pinned tools need.
- Same page, hook fields: "entry: the entry point - the executable to run. entry can also contain arguments that will not be overridden"; "pass_filenames (optional: default true) if false no filenames will be passed to the hook"; "types (optional: default [file])"; "always_run (optional: default false) if true this hook will run even if there are no matching files"; "minimum_pre_commit_version (optional: default '0')". Also: "types, types_or, and files are evaluated together with AND when filtering".
- Same page, `pre-commit run`: "pre-commit run: this is what pre-commit runs by default when committing. This will run all hooks against currently staged files. pre-commit run --all-files: run all the hooks against all the files." And git pre-commit: "pre-commit only runs on the staged contents of files by temporarily stashing the unstaged changes while running hooks" (seen in the logs: "Stashing unstaged files to ~/.cache/pre-commit/patch...", restored afterwards; the shared git stash stack is not used).
- `pass_filenames` choices: false for `typecheck`, `signals`, `eslint`, `gen-kinds` and `status-literals` (whole-project commands or fixed paths of their own). True (default) with `types: [python]` for `ruff-check` and `ruff-format`, so ruff gets the staged Python files. `--force-exclude` is added there so `ruff.toml`'s `extend-exclude` (`_deprecated`, `process`) still applies to named files; this is from ruff's CLI behaviour, not from pre-commit's page, and was not separately exercised on an excluded file (all-files run passed on the tree, which has `_deprecated/` Python files). `always_run` left false: every hook has `types: [file]` or `[python]`, so each runs whenever its kind of file is staged; the `web/`-only plant showed `ruff-check` and `ruff-format` "(no files to check) Skipped" while the other five ran.

## 2. Expected

> No `Emits` declared; none expected. The card's graded commands: `validate-config` 0; `run --all-files` 0 with seven `Passed`; plant 1 non-zero with `ruff-check` Failed and `E402`; plant 2 non-zero with `eslint` Failed and `id-length`; two hook timings; a clean tree afterwards.

## 3. Delta

### dual_contract_self_grade

**signal contract:** `Emits` is empty; nothing to fire. Pass.

**artifact contract:**

- `.pre-commit-config.yaml` exists; parses (pyyaml): 1 repo, `repo: local`, ids `['typecheck','signals','status-literals','eslint','ruff-check','ruff-format','gen-kinds']`, `minimum_pre_commit_version` `4.7.0` [pass]
- `.githooks/pre-commit` modified; `grep -c 'uvx pre-commit@'` prints 2 (one comment, one call), both `4.7.0`, equal to `minimum_pre_commit_version`; `bash -n` ok [pass]
- `grep -n ruff .pre-commit-config.yaml`: ruff runs as `uv run --project ../substrate ruff ...` (ruff 0.15.17 from `../substrate/uv.lock`); `grep 'uvx ruff'` finds nothing (rc 1) [pass]
- `.githooks/README.md`, `WORKING_AGREEMENT.md` modified as the card names [pass]; `git diff --stat`: README 16 lines, hook 46, WORKING_AGREEMENT 3. No source file, no `ci.yml` touched.

**command exit codes** (`uvx` run from this worktree):

| Command | Exit | Key lines |
|---|---|---|
| `uvx pre-commit@4.7.0 validate-config .pre-commit-config.yaml` (log 01) | 0 | no output beyond uvx's install notice |
| `uvx pre-commit@4.7.0 run --all-files` (log 02) | 0 | `typecheck`, `signals`, `status-literals`, `eslint`, `ruff-check`, `ruff-format`, `gen-kinds`, each `....Passed`; 3.45 s |
| plant 1: `scripts/zz_plant_e402.py`, `git commit -m plant` (log 03) | 1 | `ruff-check....Failed`, `- hook id: ruff-check`, `E402 Module level import not at top of file --> scripts/zz_plant_e402.py:3:1`, then `[pre-commit] BLOCKED` |
| plant 2: `const z = 1;` appended to `web/vm/kinds.ts`, `git commit -m plant` (log 04) | 1 | `eslint....Failed`, `- hook id: eslint`, `53:7  error  Identifier name 'z' is too short (< 2)  id-length`, then `[pre-commit] BLOCKED` |

Plant 1 also failed `F401` (two unused imports, from the card's file) and `ruff-format` ("Would reformat"); the E402 line is present. The first attempt's log lost its `exit=` (a `PIPESTATUS` read after a file redirect); the run was repeated with `$?`, and the log in the directory is the repeat (exit 1). Plant 2: `ruff-check` and `ruff-format` Skipped (no Python staged). After both: `git log -1` is `92bcee9`, unchanged; `scripts/zz_plant_e402.py` does not exist; `web/vm/kinds.ts` equals its pre-plant copy (`cmp`); `git status --porcelain` shows only ` M .githooks/README.md`, ` M .githooks/pre-commit`, ` M WORKING_AGREEMENT.md`, `?? .pre-commit-config.yaml`, `?? process/sprints/sprint-603-pre-commit-config.md` (the card, already untracked before this work), plus this report.

**Hook time** (README.md with one appended comment line, staged; each hook run directly because a passing `git commit` would land; two runs each; logs 05, 06):

| Hook | Run 1 | Run 2 | Exit |
|---|---|---|---|
| old (`git show HEAD:.githooks/pre-commit`, with its `HOOK_DIR=` line rewritten by `sed` to `$PWD/.githooks` so it resolves the repo root from a scratch copy) | 1.90 s | 1.89 s | 0 |
| new (`.githooks/pre-commit`) | 3.09 s | 3.13 s | 0 |

The new hook is about 1.2 s slower for a docs-only change: it adds `eslint` over `web/` and `gen-kinds`, plus pre-commit's own start-up; `ruff-*` skip when no Python is staged. README.md was restored (`git diff -- README.md` empty) and unstaged.

**overall:** pass

### blackboard_append

Not written (the card and the lead forbid editing BLACKBOARD.md). Entries for the Supervisor, if wanted:

```
- **2026-12-03 agent-resolved** — Sprint 603: `language: system` or `unsupported`? Decision: `language: unsupported`; pre-commit 4.4.0 renamed `system` and marks the old name an alias to be removed. Grounds: practice — pre-commit.com "unsupported" section ("new in 4.4.0: previously language: system. the alias will be removed in a future version"). Revisit if: pre-commit is pinned below 4.4.0.
- **2026-12-03 agent-resolved** — Sprint 603: status-literal gate when `../substrate/scripts/check_status_literals.sh` is absent. Decision: the hook fails and names the file (the old hook skipped silently). Grounds: project — card invariant allows either, naming it; the other four Python and kernel-dependent hooks already require `../substrate`. Revisit if: a clone without the kernel checkout must commit.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals fired; the vocabulary has nothing to narrate. The graded sequence is the command list above.

**Observations:**

- **Vocabulary gap / payload anomaly:** none.
- **Order or timing (timing surprise):** the new hook costs +1.2 s on a docs-only commit; expected from the two added checks.
- **Behaviour change (recorded):** the old hook exited 0 with "no package.json — skipping typecheck" when `package.json` was absent; the new one has no such branch, and `typecheck` would fail instead. `package.json` is tracked at the repository root, so the branch could not fire here.
- **Behaviour change (recorded):** the `status-literals` gate now fails on a missing kernel script (decision above).
- **Pre-existing text corrected in passing:** the README said the signals check read `versions/0.1.json`; the file is `current.json` (the WORKING_AGREEMENT registry names it so). The README line now says `current.json`.
- **Untested path:** `--force-exclude` on a staged file under `_deprecated/` or `process/` was not planted; only the all-files run (which includes such files) passed.

**Dispositions:** all `recorded` above; none blocks a later card. B2 should note that CI runs `uvx pre-commit@4.7.0 run --all-files` needs `../substrate` checked out beside the repository, as the existing `web` job does.

### status_and_blockers

> status: complete

### artifact_payloads

```yaml
# path: .pre-commit-config.yaml
# The list of checks a commit must pass. One list: `.githooks/pre-commit` runs it on the staged files
# through `uvx pre-commit@4.7.0 run`; `uvx pre-commit@4.7.0 run --all-files` runs it on the whole tree.
#
# Every hook is `repo: local`: the tools come from this repository's own lockfiles (Node tools from
# package-lock.json, ruff from ../substrate/uv.lock through `uv run --project ../substrate`), so
# pre-commit installs no hook environments and fetches no hook repository at a floating version.
# `language: unsupported` is pre-commit's name (4.4.0 on) for what `language: system` was: run the
# command as found on the machine, in no environment of pre-commit's own.
#
# pass_filenames is false for the whole-project commands (tsc, the vocabulary parity check, ESLint over
# web/, gen_kinds --check and the status-literal gate, which name their own inputs). ruff takes the
# staged Python file names; --force-exclude makes it honour ruff.toml's extend-exclude (_deprecated,
# process) for files named on the command line, as it does for a directory walk.
minimum_pre_commit_version: '4.7.0'
repos:
  - repo: local
    hooks:
      - id: typecheck
        name: typecheck
        description: typecheck (tsc --noEmit)
        entry: npm run --silent typecheck
        language: unsupported
        pass_filenames: false
      - id: signals
        name: signals
        description: signal vocabulary parity
        entry: npm run --silent signals
        language: unsupported
        pass_filenames: false
      # One copy of the gate, kept in the kernel repository beside this one. It fails, naming the
      # file, when the kernel checkout is missing (the old hook skipped the gate silently).
      - id: status-literals
        name: status-literals
        description: status-literal gate
        entry: >-
          bash -c 'gate=../substrate/scripts/check_status_literals.sh;
          [ -f "$gate" ] || { echo "status-literals: missing $gate (the kernel checkout beside this repository)" >&2; exit 1; };
          bash "$gate" *.py scripts web'
        language: unsupported
        pass_filenames: false
      - id: eslint
        name: eslint
        description: eslint (web/)
        entry: npm run --silent lint
        language: unsupported
        pass_filenames: false
      - id: ruff-check
        name: ruff-check
        description: ruff check
        entry: uv run --project ../substrate ruff check --force-exclude
        language: unsupported
        types: [python]
      - id: ruff-format
        name: ruff-format
        description: ruff format --check
        entry: uv run --project ../substrate ruff format --check --force-exclude
        language: unsupported
        types: [python]
      - id: gen-kinds
        name: gen-kinds
        description: generated kernel names are current
        entry: uv run --project ../substrate python scripts/gen_kinds.py --check
        language: unsupported
        pass_filenames: false
```

```bash
# path: .githooks/pre-commit
#!/usr/bin/env bash
# Pre-commit hook: block any commit that would land a tsc error, a signal-vocabulary break, a status
# compared against a string literal, an ESLint or ruff finding, or a stale generated-kinds file.
# Ratified 2026-08-29 (Architect: zero tsc errors baseline).
#
# Wired via `git config core.hooksPath .githooks` (see .githooks/README.md).
# The list of checks is `.pre-commit-config.yaml`; this hook runs it on the staged files through
# pre-commit, run by `uvx` at a pinned version (not a project dependency). On failure pre-commit prints
# the failing hook and its output and the hook exits non-zero, aborting the commit. Fix the errors and
# re-commit. Never run `pre-commit install`: git reads this directory through core.hooksPath.
#
# To bypass in a genuine emergency: `git commit --no-verify`. Do so only
# when you have already run `uvx pre-commit@4.7.0 run` and know the failure is
# in code you are not committing. Every such use is a red flag.

set -euo pipefail

# Resolve the repo root by walking up from the hook location.
HOOK_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$HOOK_DIR/.." && pwd)"

cd "$REPO_ROOT"

if ! command -v uvx >/dev/null 2>&1; then
  echo "[pre-commit] BLOCKED — uvx is not on PATH; the checks run through it (https://docs.astral.sh/uv/)." >&2
  exit 1
fi

# The seven hooks (typecheck, signals, status-literals, eslint, ruff-check, ruff-format, gen-kinds) are
# listed in .pre-commit-config.yaml. The status-literal gate (lens audit F292) is one script kept in
# the kernel repo, so a UI-only commit still runs it.
echo "[pre-commit] running .pre-commit-config.yaml..." >&2
if ! uvx pre-commit@4.7.0 run; then
  echo "" >&2
  echo "[pre-commit] BLOCKED — a hook above failed. Fix it or --no-verify at your peril." >&2
  exit 1
fi
```

```markdown
# path: .githooks/README.md  (section "What runs" and "Bypass", as written)
`pre-commit` runs `uvx pre-commit@4.7.0 run` on the staged files. The list of checks lives in `.pre-commit-config.yaml` (seven `repo: local` hooks, run in this order):

1. `typecheck` — `npm run typecheck` (`tsc --noEmit`).
2. `signals` — `npm run signals`: every `emit(...)` names a tag in `web/vm/signals/versions/current.json`.
3. `status-literals` — `../substrate/scripts/check_status_literals.sh` on `*.py`, `scripts/`, `web/`: fails on a status compared against a bare string literal, and fails naming the script when the kernel checkout is missing.
4. `eslint` — `npm run lint` (`eslint web/`).
5. `ruff-check` — `uv run --project ../substrate ruff check` on the staged Python files.
6. `ruff-format` — `uv run --project ../substrate ruff format --check` on the staged Python files.
7. `gen-kinds` — `uv run --project ../substrate python scripts/gen_kinds.py --check`: the generated kernel names are current.

Any hook fails, the commit aborts. The same list on the whole tree: `uvx pre-commit@4.7.0 run --all-files`. Do not run `pre-commit install`; git reads this directory through `core.hooksPath`.

## Bypass

`git commit --no-verify` skips every hook. Reserve for when you have already run `uvx pre-commit@4.7.0 run` and know the failure sits in code you are not committing.
```

```markdown
# path: WORKING_AGREEMENT.md  (two edits)
- **Commit hook** (`.githooks/pre-commit`, via `core.hooksPath`): runs `.pre-commit-config.yaml` through `uvx pre-commit@4.7.0 run`, seven hooks: `typecheck`, `signals`, `status-literals` (the kernel's gate), `eslint`, `ruff-check`, `ruff-format` and `gen-kinds`.
- **Commit-hook tooling:** pre-commit, run through `uvx` at the pinned version `4.7.0` (named in `.githooks/pre-commit` and `minimum_pre_commit_version`), is not a project dependency; its hooks call the tools the lockfiles pin.
```
