# SIGNAL_REPORT — Sprint 601

Card: `process/sprints/sprint-601-ci-steps-on-fresh-checkout.md`. Logs: `runs/packaged/sprint-601-20261203T193459/` (`00-npm-ci.log` through `07-test-py.log`, plus `SUMMARY`). Run script: `/private/tmp/claude-501/s/601294459806/scratchpad/run601.sh`, which runs each command with `set -o pipefail`, redirects stdout and stderr to the log, appends `exit=$?` as the last line, and continues past a failure.

## 1. Observed

### scope_confirmation

> Run runbook chapter 5 steps 1 to 7 in this worktree (committed files only, beside the kernel worktree at `3bc357d6`) after `npm ci`, log each with its exit code, diagnose any non-zero step to its cause, and fix nothing.

Verify first: runbook chapter 5 table (steps 1-7) and section 10 "Troubleshooting" read in full. Section 10.1 lists no known failures on the tree.

### work_performed

- Ran `npm ci` and the seven commands in order, each to its own log, none skipped. All eight exit codes are 0, so no failure needed diagnosis.
- Confirmed the invariant: after the run `git status --porcelain` here lists only the untracked sprint card 601 (card 600's files were committed by the Supervisor as `9c00757` during the run), and `git -C ../substrate status --porcelain` is empty. No generator or formatter rewrote a tracked file; nothing needed `git checkout --`.
- Did not run any step on the developer's main checkout: the card allows that comparison only when a cause looks like a missing file, and no step failed.

### signal_trace

Empty. This card runs existing commands and changes no code, so it emits no tag. The tags that the run exercised are checked by step 5's `npm run signals` (below).

### signal_trace_tags

None.

## 2. Expected

Card 601 declares `Emits: None`. Expected log substrings and their observed state:

- `01-ruff-check.log`: `All checks passed!` is present.
- `05-test-unit.log`: `[vm-vocab-parity] OK` is present at line 5, before the specs: `vocabulary 0.76 (167 tags: 164 live + 3 retired, locked=true); code emits 164 distinct live tag(s) across window, main and server, all locked; 0 declared tag(s) await emit sites (unemitted.json)`.
- `07-test-py.log`: final line `445 passed, 5 skipped in 189.42s (0:03:09)`.

## 3. Delta

### dual_contract_self_grade

**signal contract:** none declared, none fired. Pass.

**artifact contract:** seven step logs plus `00-npm-ci.log` exist, are non-empty, and end in `exit=<n>`. Every exit code is 0, so the report names no failure cause.

| # | Command | Exit | Key output line |
|---|---|---|---|
| 0 | `npm ci` | 0 | `added 483 packages, and audited 484 packages in 22s`; `21 vulnerabilities (15 moderate, 5 high, 1 critical)`; one `npm warn deprecated glob@7.2.3` |
| 1 | `uv run --project ../substrate ruff check .` | 0 | `All checks passed!` |
| 2 | `uv run --project ../substrate ruff format --check .` | 0 | `113 files already formatted` |
| 3 | `uv run --project ../substrate python scripts/gen_kinds.py --check` | 0 | no output (log holds only `exit=0`) |
| 4 | `npm run build` | 0 | `✓ built in 1.24s`; Vite's chunk-size warning ("Some chunks are larger than 500 kB after minification") is the only warning |
| 5 | `npm run test:unit` | 0 | `ℹ tests 274`, `ℹ pass 274`, `ℹ fail 0`, `ℹ skipped 0`; `[vm-vocab-parity] OK` before the specs |
| 6 | `npx tsx harness/vm_smoke.ts` | 0 | `summary: 12 steps, all pass`; `controller emits every declared tag … ok — saw 17 distinct` |
| 7 | `npm run test:py` | 0 | `445 passed, 5 skipped in 189.42s (0:03:09)` |

Last lines of each step's log are above; the failing-step requirement (last 20 lines) does not apply, as no step is non-zero.

The five pytest skips, from `07-test-py.log` lines 13-15, all in `tests/test_driver_profile_120.py`, all gated on the same variable:

- `:143` (1 skip): "a real Codex turn; run on demand with SUBSTRATE_LIVE_DRIVER_TESTS=1"
- `:158` (3 skips): "real driver turns; run on demand with SUBSTRATE_LIVE_DRIVER_TESTS=1"
- `:203` (1 skip): "a real Claude turn and commit; run on demand with SUBSTRATE_LIVE_DRIVER_TESTS=1"

Each skip is a test that calls a live model driver and runs only when `SUBSTRATE_LIVE_DRIVER_TESTS=1` is set. No step ran with it set.

**overall:** pass. The plan's A2 done condition (all seven exit 0 in the fresh worktree) holds.

### blackboard_append

Not written; the Supervisor edits `BLACKBOARD.md`.

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals fired from this card's own work. In order: `npm ci` installed 483 packages; ruff check and ruff format passed over 113 files; `gen_kinds.py --check` found the generated kernel-name files current; the build ran tsc (web, harness, electron), mypy on `server.py`, eslint and Vite to completion; the unit step's vocabulary parity check reported every emit names a locked tag (vocabulary 0.76), then 274 specs passed; `vm_smoke` drove 12 steps against the harness's server and saw 17 distinct declared tags; pytest passed 445 tests.

**Observations:**

- **Observation 1 (payload anomaly, `npm ci`):** the audit line reports 21 vulnerabilities (15 moderate, 5 high, 1 critical). The plan's card D7 (`npm audit` in CI) is where this is carded; no step here depends on it.
- **Observation 2 (timing surprise, step 7):** pytest took 189.42 s; no hang, under the card's 15-minute threshold.
- **Observation 3 (vocabulary gap):** none.

**Dispositions:** 1 recorded (carded by plan D7). 2 recorded, no action. 3 N/A.

Note for the grader on step 4: the build's mypy leg uses `uv run --project ../substrate`, so it depends on the kernel environment installed by card 600's command in `../substrate/.venv`.

### status_and_blockers

`status: complete`

### artifact_payloads

No file created or modified apart from this report and the logs under `runs/packaged/sprint-601-20261203T193459/` (ignored build output).
