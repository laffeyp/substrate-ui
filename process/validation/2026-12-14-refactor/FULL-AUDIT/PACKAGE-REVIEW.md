# Package, resources and environment review

Audit subject: `worktrees/modular-refactor/refactor-staging/{substrate,substrate-ui}` only. Contract: FINAL-2026-12-13-refactor-r5.md sections 5 onward and final-state-r4 RESOURCE-EDITS / RESOURCE-COPIES. Reviewed original sdd-kit-3/AGENTS.md and FULL-AUDIT/CARD.md. Baseline references are `worktrees/modular-refactor/{substrate,substrate-ui}`. No tests, applications, builds, installs, or installed-app updates were launched. The only interpreter execution was a read-only isolated metadata/content probe, with bytecode disabled. Results describe inspected bytes before concurrent correction cards; they do not certify those later changes.

## Findings requiring correction

1. **Incomplete refresh provenance (medium).** UI `scripts/install-local-substrate.sh:145` builds a provenance dictionary with source/installed package hashes but no source revision, selected build-input digest, or distribution-content hash. At line 158 it writes `.venv/substrate-kernel-refresh.json`, whereas section 6 specifies `.venv/substrate-install.json`. A pyproject/build metadata change can therefore be absent from the purported refresh evidence even when package bytes match. The read-only probe confirms the specified filename is absent and the alternate record has precisely these omissions. Correct the record and its updater consumer (`scripts/sync-kernel.sh:219` reads the alternate record), preserving the existing effective stale-package rejection and noneditable/site-packages checks. Supervisor reports a scoped correction builder is active; this finding is not a review of that builder's later bytes.
2. **CI omits explicit refresh and locked execution (medium).** UI `.github/workflows/ci.yml:82,145` use `uv sync --locked --python ...` without section 6's `--reinstall-package substrate-kernel`. Coverage at lines 89,93,96 uses `uv run` without `--locked`. Fresh CI currently installs the local dependency, but the specified explicit refresh/reproducibility guarantee is missing. Add the required flags to both setups and coverage commands.
3. **Active working agreement contradicts implementation (medium).** UI `WORKING_AGREEMENT.md:470` prescribes `../substrate/.venv/bin/python3` and fallback to the caller; actual `harness/observation/observe.py:73` selects each UI `.venv/bin/python3` with no fallback. Line 412 claims shared-store launch uses sibling source; actual launcher rejects source imports and verifies installed bytes. Line 426 says coverage comes from kernel dev extras and is not a UI dependency, contradicting UI pyproject's dev group. Canonical-home row 245 sends wizard readers to nonexistent `topologies.session.templates`; actual `command_line/bundle.py:89,91` searches session bundles/templates then public examples/templates. Row 295 claims an absent `scripts/python_sources.py`; actual checkers each enumerate their own roots. Row 336 says callers pass budget directly to Runtime, while `topologies/session/turns/threads.py:111` calls `create_runtime`. Refresh these active instructions and homes against code, preserving historical entries.
4. **Executable script guidance still borrows library environment (low).** UI `scripts/check_complexity.py:29,30`, `check_dead_code.py:35,36`, `check_server_refs.py:8`, `read_trace.py:32`, and `check_code_unchanged.py:24` prescribe `--project ../substrate`. `run_fanout_review.py:59`, `run_research_sweep.py:59`, and `run_best_of_n_verified.py:53` print a server command with the same obsolete environment. Update active help and emitted guidance to the UI project. Historical and immutable fixture text must remain unchanged.
5. **Incorrect migration source owner (low).** Library `docs/architecture/public-api-migration.md:25` maps `kernel/types.py` to `event.py`; the baseline file is `src/substrate/kernel/envelope.py`, imported by baseline root `__init__.py:28`. There is no baseline kernel/types.py. Correct the migration table to the actual removed owner.

## Direct probes and boundaries

The selected UI interpreter reports Python **3.14.4**. Its `substrate` spec origin is UI `.venv/lib/python3.14/site-packages/substrate/__init__.py`. Distribution direct_url is the staged sibling library with `dir_info.editable=false`. Comparing every installed package file with every staged source package file (excluding pycache/pyc) yields equal dictionaries: zero missing, extra or changed files. This proves current installed bytes, not installed execution behavior or a clean-wheel build.

An AST scan of every library `src/substrate/**/*.py` found no absolute imports of top-level UI `topologies`, `launch`, `daemon`, `server`, `orchestration`, research, or removed `substrate.language`. Session graph source imports public Topology, Producer, Ctx and Runtime; `bus.py:28` returns Runtime with persistent=True and budget 50000; the session declaration returns the public Topology. No second runtime engine is introduced by those composition files.

The three public factories, reusable code_review, installed examples, public manifest/bundle/template owners, UI daily/pair manifests and pair bundle are present in their selected homes. All eleven baseline lexicon-directory files compare byte-for-byte with UI analysis resources. Forty-nine mapped non-Python/non-Markdown resource files under the selected example/code_review/language/launch/bundle/skill roots compare equal. All four RESOURCE-COPIES datasets compare byte-for-byte with the original historical inputs. The two explicitly import-only executable fixture helpers have equal non-import ASTs to baseline. Public and UI locks parse; library retained package versions equal the baseline versions, and the five moved language dependencies and their no-longer-needed transitive dependencies are removed from the library lock. UI lock selects a directory dependency, not editable.

`launch/catalog.py:129-150` retains explicit-root scanning, cross-root duplicate rejection, stable global filename ordering and within-root on_error behavior. `test_shipped_manifests.py:26,35` retains exact five-name order. Bundle search is session shipped, UI launch, public examples; wizard search is session then public. Launch marker is zero bytes; public examples marker contains only license comments and has an empty AST (no executable initialization).

## Every RESOURCE-EDITS obligation

“Source pass” means the selected implementation/assertions were inspected; it does not claim the associated test was executed. Row numbers below are 1-based data rows, excluding the TSV header.

| Row | Obligation | Result and inspected evidence |
|---|---|---|
| 1 | Golden master installed examples | Source pass: tests/examples/test_golden_master.py:46 uses installed examples; 59/63 preserve ten count and independent exact set. |
| 2 | CLI example module path | Source pass: test_examples_through_the_command_line.py:23 derives installed ci_configurations file. |
| 3 | Pressure records | Source pass: test_topology_pressure.py:24-36 uses code_review ci_configuration and examples record_path; replay/inspect cases remain. |
| 4 | Catalog roots/order/errors | Source pass: launch/catalog.py:129-150 and exact-order test cited above. |
| 5 | Bundle fallback | Source pass: bundles/bundles.py:56-86, session then launch then examples. |
| 6 | Electron files/unpack | Source pass: electron-builder.config.js:59-60,74-75 includes both topologies and launch. |
| 7 | mypy roots | Source pass: package.json:10 has server.py daemon topologies launch command_line. |
| 8 | Child module | Source pass: child_process.py:44,66 uses topologies.session.language.child_process. |
| 9 | sdist/wheel resources | Source pass: library pyproject includes src/substrate for wheel and sdist; moved resources lie beneath it. Clean wheel build not run. |
| 10 | Tool-loop committed record | Source pass: test_tool_loop_declared.py:36 uses installed examples/tool_loop/records; golden comparison remains at 82-83. |
| 11 | Complexity roots | Source pass for roots: check_complexity.py:81-82 scans both; active command docs fail finding 4. |
| 12 | Dead-code roots | Source pass for roots: check_dead_code.py:64-65 includes both; active command docs fail finding 4. |
| 13 | CI fixture locations | Source pass: gen_ci_records.py:13-14 retains tests/orchestration fixtures/applications. |
| 14 | Parked fixture location | Source pass: gen_parked_session_record.py:46 retains tests/orchestration/fixtures/parked_session.record. |
| 15 | Wizard template roots | Source pass: command_line/bundle.py:89-96 retains both fallback roots and failure handling. |
| 16 | Lexicon resource owner | Source pass: analysis/lexicon.py:47 uses UI analysis package; bytes checked. |
| 17 | Syllable resource owner | Source pass: analysis/measures.py:259 uses UI analysis package; bytes checked. |
| 18 | Shipped skills | Source pass: skills.py:47 resolves topologies.session/shipped_skills; precedence implementation retained. |
| 19 | Session worker runtime | Source pass: turns/threads.py:111 calls bus.create_runtime; bus.py:28 preserves persistence and budget. |
| 20 | UI project boundary | Source/probe pass: package=false, noneditable sibling pin, required runtime/dev deps and actual origin. |
| 21 | UI lock | Source pass: valid parsed lock, virtual UI project and directory library dependency. Resolution execution/history not re-proven. |
| 22 | Local refresh | Fail: finding 1; current installation itself passes origin/content probe. |
| 23 | Development daemon | Source pass: daemon_process.ts:110-112 selects UI root cwd and its uv run python server.py. |
| 24 | package.json commands | Source pass: build/test use --project ., preserving flags and selected roots. |
| 25 | Runtime packaging | Source pass: fetch-python-runtime.sh:44-50 compares actual UI interpreter, 108 exports UI frozen no-dev closure, 217-250 verifies installed origin/no pytest and skips testing_support/__main__; local wheel/native-resource/provenance path retained. Real package not built. |
| 26 | Library dev dependencies | Source pass: five language refs absent from library dev and present in UI dev. |
| 27 | Ignore environment | Source pass: UI .gitignore:7 excludes .venv/. |
| 28 | Measures lexicon discovery | Source pass: test_language_measures_304.py:46 independently iterates UI analysis/lexicons. |
| 29 | Lexicon test discovery | Source pass: test_lexicons_303.py uses UI analysis lexicons; enumeration/assertions retained. |
| 30 | Measures reply data | Source pass: local fixtures at 40,254; exact 1200 assertion at 258 retained. |
| 31 | Windows reply data | Source pass: test_language_windows_306.py:19 reads local k299 fixture; original dependent tests retained. |
| 32 | Textstat dataset | Source pass: language_crosscheck_textstat.py:28 uses local replies; 34 enforces its original 600 rows; explicit --with textstat remains. |
| 33 | Window minimum dataset | Source pass: language_window_minimums.py:38 uses local replies; 55 enforces original 300 per model. |
| 34 | Observation interpreter | Source pass: observe.py:73 selects checkout/.venv/bin/python3; 112-113 selects independently for comparisons and retains override. |
| 35 | Child cwd | Source pass: child_process.py:43 uses parents[3], 186 passes PROGRAM_ROOT. |
| 36 | Real child regression | Source pass: test_language_in_child_722.py:49 forces threshold zero in autouse fixture; 74-84 changes cwd and compares daemon result bytes. Not run. |
| 37 | Import-alone discovery | Source pass: roots topologies/launch, explicit expected inventories and independent filesystem traversal in test_modules_import_alone.py; clears correct roots. |
| 38 | Shared-store import provenance | Source pass: shared_store_launch.py:33-51 checks venv/site-packages, noneditable metadata and source byte equality; 60 inserts only server root; source identity recorded separately. |
| 39 | Paired store proof | Source pass: test_store_compatibility.py:155-209 constructs separate wheel/env fixtures, checks distinct origins, wrong wheel/editable/source injection refusal. Actual baseline-target-baseline observation not rerun. |
| 40 | Copied observation trees | Source pass: test_observation_tool.py:24 copies daemon/topologies/launch/command_line and retains fault planting. |
| 41 | Session CI helper imports | Source pass: mapped imports; non-import AST equal to baseline. |
| 42 | Session-shapes helper imports | Source pass: mapped imports; non-import AST equal to baseline. |
| 43 | API heading | Source pass: library docs/api.md:31 exact TopologyBuilder heading. |
| 44 | Library test discovery | Source pass: pyproject testpaths tests and research/tests; examples now below tests. |
| 45 | Python pin | Source/probe pass: .python-version and actual selected interpreter both 3.14.4. |
| 46 | Both CI setups | Partial/fail: UI cwd and pin correct; explicit reinstall missing, finding 2. |
| 47 | Coverage execution/artifacts | Partial/fail: correct cwd, rcfile, report/XML and diff-cover 90; --locked missing, finding 2. |
| 48 | Coverage sources/floors | Source pass: .coveragerc . and scripts; .venv omitted, former exclusions and fail_under=74 retained. |
| 49 | Runtime packaging negative tests | Source pass: test_runtime_packaging.py includes actual interpreter parity/mismatch, dependency export exclusion, pytest rejection and source fallback tests. Not run. |
| 50 | Installed updater | Source pass with finding 1 consumer correction needed: sync-kernel.sh preserves matching identity, clean shipping inputs (tracked/untracked/ignored), signed candidate build, provenance/dependency audit, isolated smoke before quit, destination sibling staging, bounded quit, atomic renames, backup retention, reverify/restart and rollback. Never invoked. |
| 51 | Disposable updater proof | Source pass: test_sync_kernel.py:376 onward covers unknown/mismatched identity, dirty shipping input, candidate failures, quit deadline, promotion/postverify/open/readiness rollback using disposable fixtures/stubs. Not run. |
| 52 | Library lock refresh | Source pass: parsed metadata matches new dev extras, moved dependencies removed, no retained package version changed. Locked sync not rerun. |

## Remaining acceptance proof

No functional acceptance is inferred from this review. Outstanding in this audit: clean isolated wheel build/install with checkout unavailable; public-example execution and headless-session execution under that install; full library/UI/static/golden suites; real language-child packaged execution; separate baseline/target installed-wheel store traversal; a rebuilt signed disposable Electron candidate, signature/dependency/provenance verification and isolated smoke; hidden/passive/desktop visibility observations; pixel/signal comparisons; coverage measurement and meaningful existing gate floors. Source tests and guard branches above show intended mechanisms, not their execution results. Other audit workers own exact whole-tree/symbol/baseline/closure accounting; this report makes no complete-project conformance claim.

Rubber Duck: the source owns resources in the selected packages; UI imports a real noneditable installed library whose current bytes match its selected source; language analysis imports no public-library back edge. The refresh record nevertheless omits required provenance, CI omits required flags, and active instructions name obsolete environments/owners. Those contradictions remain findings until corrected and checked; packaging and runtime observations remain unverified by this read-only audit.
