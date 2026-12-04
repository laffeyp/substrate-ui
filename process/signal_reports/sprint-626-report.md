# SIGNAL_REPORT — Sprint 626

Logs: `runs/packaged/sprint-626-20261203T230625/` (git-ignored), numbered `01` to `18`, each ending `exit=<n>` or a paired `.exit` file, run under bash with `set -o pipefail`.

## 1. Observed

### scope_confirmation

Replace knip's nine file-level export holds and vulture's omission of `gen_demo_records.py` with one script, `scripts/check_dead_code.py`, that runs both tools without those holds and compares each finding, keyed by file, kind and symbol, with `scripts/dead_code_baseline.json`; it fails on a new finding and on a stale entry, `--prune` removes stale entries and never adds. One hook replaces the vulture hook and the CI step for knip. No source file changes (plants reverted), no commit, no push.

### work_performed

- Read the two tools' documentation and source (below), measured what the holds hid, and wrote `scripts/check_dead_code.py` (91 statements) in the shape of `scripts/check_complexity.py`.
- Removed eight file-level holds from `knip.jsonc` (kept `**/*.gen.ts`); removed Part 2 from `vulture_whitelist.py`; wrote `scripts/dead_code_baseline.json` (26 entries, each with a `note`, the reasons the old holds carried).
- Wrote `tests/test_check_dead_code.py` (19 tests).
- Replaced the `vulture` hook with `dead-code` in `.pre-commit-config.yaml`; removed the knip step from `ci.yml` (the hook runs in the list the `web` job already runs); updated `WORKING_AGREEMENT.md` and `.githooks/pre-commit`.
- Ran the three plants and reverted each (byte-compared with a pre-plant copy).

### signal_trace

None (`Emits` empty).

### signal_trace_tags

None.

## 2. Expected

`Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- knip's JSON reporter, 6.51.0: https://github.com/webpro-nl/knip/blob/knip%406.51.0/packages/docs/src/content/docs/features/reporters.md (section "JSON": one line of JSON, top level `{ "issues": [...] }`, one element per file with `file`, optional `owners`, and one array per enabled issue type; items carry `name`, optional `namespace`, `line`, `col`, `pos`), and the installed `node_modules/knip/dist/reporters/json.js`. The source shows what the page does not: `duplicates` and `cycles` push an array of symbols per finding, not an object, and `binaries` push `{ name }`. Enum members come as `{ namespace: <enum>, name: <member> }` (measured on a scratch config with the `*.gen.ts` hold lifted). CLI flag `--no-exit-code`: https://knip.dev/reference/cli.
- vulture 2.16: README at https://github.com/jendrikseipp/vulture/blob/v2.16/README.md ("Exit codes": 0 no dead code, 1 invalid input, 2 invalid command line arguments, 3 dead code found; confidence table: argument and unreachable code 100%, import 90%, attribute, class, function, method, property, variable 60%; the report lines in its examples, `dead_code.py:4: unused function 'greet' (60% confidence)`), and `vulture/core.py` at `v2.16`, `Item.get_report`: `{path}:{line}: {message} ({confidence}% confidence{, N lines})`, the size part only with `--sort-by-size`. The earlier report (624) said the exit code was not in the README; it is.

### Counts before and after

| | before (HEAD) | after |
| --- | --- | --- |
| knip findings reported with the config as it was | 0 (`{"issues":[]}`, log `01`) | 23 with the coarse holds removed (log `03`); all 23 in the baseline, 0 reported |
| vulture findings reported with the hook as it was | 0 (exit 0, log `02`) | 4 with `gen_demo_records.py` scanned and no Part 2 or `resumable_topology` line (log `04`); 3 in the baseline, 1 in whitelist Part 1 |
| held per finding | 2 (vulture Part 2) | 26 (`scripts/dead_code_baseline.json`) |
| held by file or by omission | 8 files for knip `exports` and `types`, plus `**/*.gen.ts`; `gen_demo_records.py` for vulture | `**/*.gen.ts` only (generated: 7 exports and 28 types in sprint 623's count include 2 and 10 in the generated files) |
| whitelist Part 1 lines | 12 | 12 (`resumable_topology` out, `deterministic` in) |

The 26 baseline entries, by hold: 23 knip findings the eight holds hid, and 3 vulture findings. Nothing was added that the holds did not already cover, except the two named under "What did not hold".

The findings the coarse holds were hiding, by name:

- `harness/shakeout/lib/flow.ts`: export `withTiming`; type `RunResult` (re-exported; importers take it from `./report`).
- `harness/shakeout/lib/multipane.ts`: export `lineCount`.
- `web/app/App.tsx`: export `TWEAK_PROPS`. `web/app/state/dialogs.ts`: export `openExport`.
- `web/vm/index.ts`: export `SessionController`; 14 types (`ConnectionState`, `ProducerNode`, `SessionRow`, `TopologyGraph`, `TriggerEdge`, `WorkspaceRow`, `FetchOpts`, `FetchResult`, `StreamHandlers`, `Unsubscribe`, `ControllerEvent`, `OpenSessionRequest`, `PaneEvent`, `PaneRegistryDeps`).
- `web/vm/kinds.ts`: type `TranscriptRoleValue`. `web/app/derive/search.ts`: type `SearchSpec`. `web/reveal/transcript/index.ts`: type `TranscriptProps`.
- vulture: `demo_topologies.py` `approval_event` and `server.py` `_is_test_fixture_workspace` (moved from Part 2); `gen_demo_records.py:101` the unreachable `yield Ping(n=1)` (100%).

### What did not hold as the card wrote it

1. The card names one finding in `gen_demo_records.py`, line 101. Scanning the file also reports `gen_demo_records.py:108: unused variable 'deterministic' (60% confidence)` (`BoomView.deterministic = False`). It is a required member of the kernel's `View` protocol (`../substrate/src/substrate/protocols.py`, `class View(Protocol)`: `subscription: Subscription`, `deterministic: bool`), so it is held in whitelist Part 1 with that reason, not in the baseline. I verified the protocol text; I did not trace which kernel path reads the attribute on a View class.
2. The whitelist's `resumable_topology` line existed because `gen_demo_records.py`, its caller, was not scanned. With the file scanned vulture does not report it (log `04`, run without that line), so the line and its now-false comment are removed.
3. The card asks for `knip --reporter json`. knip's report lists `duplicates` items as arrays, not objects (source above); the script joins the names (`a|b`).
4. Two findings of one kind and name in one file are one key (the card's key is file, kind, symbol). One entry holds both; a second dead copy of an already-baselined name in the same file is not reported. The script's docstring says so.
5. `npm run knip` (script unchanged) now exits 1 and lists the 23 baselined findings (log `18`). The hook is the check; the script is the raw tool. Recorded in `WORKING_AGREEMENT.md`.
6. `diff-cover` (below) passes at 91% only with `vulture_whitelist.py` counted: its 13 statement lines are all "missing" because the file is never executed and `origin/main...HEAD` includes the whole file (added by sprint 624). The new script is at 98.47% (line 181, the `if __name__` call, is the one miss, as line 173 is for `check_complexity.py`).

### Decisions

- CI: the knip step is removed, not kept as a step calling the script. The `web` job's step "The pre-commit list (every hook, whole tree)" runs `dead-code` after `npm ci` (needs `node_modules/.bin/knip`) and with `uv` and `uvx` on the runner (the step before the Node setup installs uv). A second step would run the same script twice.
- knip is called as `node_modules/.bin/knip`, not `npx`: no network fetch is possible and a missing install fails with the path in the message.

### dual_contract_self_grade

**signal contract:** `Emits` empty. Pass.

**artifact contract:**

- `scripts/check_dead_code.py` (7518 bytes), `scripts/dead_code_baseline.json` (4681 bytes, 26 entries), `tests/test_check_dead_code.py` (10301 bytes, 19 tests), this report. [pass]
- `knip.jsonc`: the only `ignoreIssues` key is `**/*.gen.ts`. [pass]
- `.pre-commit-config.yaml`: `grep -c "id: dead-code"` 1; `grep -c "id: vulture"` 0. [pass]
- `.github/workflows/ci.yml` and `.pre-commit-config.yaml` parse (`python3 yaml.safe_load`, exit 0). [pass]
- `package.json` not changed by this card (the `knip` script is unchanged). `WORKING_AGREEMENT.md` and `.githooks/pre-commit`: hook names (`dead-code` for `vulture`), count stays thirteen. [pass]
- No source file changed: `web/app/App.tsx` and `gen_demo_records.py` are byte-identical to their pre-plant copies (`cmp`). [pass]
- The script writes only with `--prune` (tests `test_main_without_prune_never_writes`, `test_main_prune_does_not_add_a_new_finding`). [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `06` | `uv run --project ../substrate python scripts/check_dead_code.py` | exit 0, no output (knip 23 + vulture 3 findings, equal to the baseline's 26) |
| `07` | `ruff format`, `ruff check` on the three Python files; `pytest tests/test_check_dead_code.py` | exit 0; 19 passed in 0.20 s |
| `08` | `npm run test:py` | exit 0; 481 passed, 5 skipped in 193.04 s (462 passed before) |
| `09`-`11` | `coverage run --rcfile=../substrate-ui/.coveragerc --branch -m pytest ../substrate-ui/tests`, `coverage report --precision=3`, `coverage xml` (from `../substrate`; data file and XML in the session scratch directory, not in the kernel worktree) | exit 0; 481 passed; TOTAL 76.417% (`fail_under` 74 holds); `check_dead_code.py` 98.47% |
| `12` | `uvx diff-cover@12.0.0 <coverage.xml> --compare-branch=origin/main --fail-under=90`, with the three new files marked `git add -N` (diff-cover skips untracked files), cleared with `git reset -q HEAD -- <files>` afterwards | exit 0; `check_dead_code.py (98.9%): Missing lines 181`; `vulture_whitelist.py (0.0%)`; `Total: 186 lines, Missing: 15 lines, Coverage: 91%` |
| `13` | plant 1: `export function zzPlantDeadExport(): number { return 1; }` appended to `web/app/App.tsx` | exit 1: `web/app/App.tsx:1365 exports zzPlantDeadExport (not in baseline)`; reverted |
| `14` | plant 2: `def zz_plant_dead() -> int` appended to `gen_demo_records.py` | exit 1: `gen_demo_records.py:238 unused function zz_plant_dead (not in baseline)`; reverted |
| `15` | plant 3: baseline entry `web/app/App.tsx exports zzNoSuchSymbol` | exit 1: `web/app/App.tsx:0 exports zzNoSuchSymbol (stale)` |
| `16` | `check_dead_code.py --prune` | exit 0; baseline byte-identical to its pre-plant copy; the next check exits 0 |
| `17` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 13 hooks passed, `dead-code` among them |
| `18` | `npm run knip` (the raw tool) | exit 1; 23 findings listed (see item 5) |

**overall:** pass, with the items above.

### blackboard_append

Not written (no BLACKBOARD edits). Proposed for the Supervisor:

```
- **2026-12-04 agent-resolved** — CI knip step after the dead-code hook? Decision: removed; the pre-commit list step runs scripts/check_dead_code.py. Grounds: project — ci.yml `web` job runs the list over the whole tree after `npm ci`; SDD — n/a; practice — one script, one run. Revisit if: the list stops running in CI.
- **2026-12-04 agent-resolved** — vulture `deterministic` in gen_demo_records.py: baseline or whitelist? Decision: whitelist Part 1 (a View protocol member). Grounds: project — ../substrate/src/substrate/protocols.py `class View(Protocol)`; practice — vulture README (whitelists name names reached some other way). Revisit if: BoomView stops being a View.
- **2026-12-04 built** — Sprint 626 closed. Files: scripts/check_dead_code.py, scripts/dead_code_baseline.json, tests/test_check_dead_code.py, knip.jsonc, vulture_whitelist.py, .pre-commit-config.yaml, .github/workflows/ci.yml, WORKING_AGREEMENT.md, .githooks/pre-commit, process/signal_reports/sprint-626-report.md.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** none fired; the trace is empty by contract.

**Observations:**

- Payload anomaly: the unreachable line's baseline key is the source line's text, so editing that line (a comment change) makes its entry stale and the line new. Disposition: `recorded`; the card's key choice.
- Payload anomaly: the `*.gen.ts` hold still hides dead exports and types in generated files (2 exports, 10 types in sprint 623's count). Disposition: `recorded` (generated; the generator emits the whole vocabulary).
- Timing: the check runs in 0.55 s (knip 0.36 s, vulture 0.14 s measured inside the script), so it adds nothing noticeable to a commit.
- Vocabulary gap, missing pair, order, tone: none.

### status_and_blockers

`status: complete`

### artifact_payloads

Files created: `scripts/check_dead_code.py`, `scripts/dead_code_baseline.json`, `tests/test_check_dead_code.py`, this report. Files modified: `knip.jsonc`, `vulture_whitelist.py`, `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, `WORKING_AGREEMENT.md`, `.githooks/pre-commit`. Contents are on disk at those paths.
