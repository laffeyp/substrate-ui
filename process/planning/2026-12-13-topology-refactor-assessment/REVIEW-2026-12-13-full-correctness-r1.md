# Full adversarial correctness review — edition 1

2026-12-13. Reviewed the accepted final definition edition 2 and implementation breakdown edition 1 against both paused source trees, current build/test scripts and historical evidence. Three independent reviewers covered public core/API, session/resources and packaging/environment; the supervisor checked reported mechanisms and the program accounting.

**Verdict: not ready for execution.** The review found **11 concrete correctness issues** and **2 additional assurance gaps**. The accepted library/application relationship is supported by the inspected code; the defects are in migration scope, preservation details and verification. They must be incorporated into a new complete definition/breakdown edition before implementation. This report is review evidence, not a second plan or a correction sheet to apply during execution.

This review is strictly refactor correctness. It does not grade SDD compliance, prescribe a new development process, redesign the architecture, or authorize source changes. No package was installed, build executed, live application touched, source refactored, revert performed or runtime behavior claimed as verified.

## Findings

### F01 — HIGH: Executable fixture helpers are incorrectly frozen

The reference scanner skips every /fixtures/ path. Both listed files execute and import removed substrate.agents/orchestration packages, yet FILE-STATE calls them retain. Session CI and golden-master/shakeout execution would break.

Evidence: [substrate-ui/tests/orchestration/fixtures/session_ci_topology.py:32](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/tests/orchestration/fixtures/session_ci_topology.py:32), [substrate-ui/harness/shakeout/fixtures/write_session_shapes.py:41](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/harness/shakeout/fixtures/write_session_shapes.py:41), `final-state-r2/derive_inventory.py`.

Required correction: Add explicit import-only exceptions for these two executable helpers to the ledger/reference scan and R2-011/R2-056 scope. Keep record/data fixtures and harness/fixtures/code editor sample text byte-frozen.

Regression proof: Run session CI record generation and both existing harness consumers; verify helper imports while frozen data hashes remain identical.

### F02 — HIGH: Language subprocess uses the wrong working directory

After relocation to topologies/session/language, parents[2] resolves to UI/topologies rather than the application root. The new -m topologies.session.language.child_process cannot reliably import the product package from there. The resource table changes only the module string.

Evidence: [substrate-ui/orchestration/language/child_process.py:45](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/orchestration/language/child_process.py:45), [substrate-ui/orchestration/language/child_process.py:194](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/orchestration/language/child_process.py:194).

Required correction: Specify PROGRAM_ROOT at the actual application root, alongside the new module string; assign to R2-056. The fixed selected layout makes parents[3] the corresponding root, or use an equivalent explicit application-root locator.

Regression proof: Retain/run tests/test_language_in_child_722.py::test_the_answer_is_the_bytes_the_daemons_own_interpreter_gave; force real subprocess execution and a different parent cwd. Check packaged layout too.

### F03 — HIGH: Shared-store verification bypasses the installed library

The launcher prepends sibling substrate/src and insists substrate.__file__ equals that source path. Its ledger row says retain. UI tests can therefore exercise source instead of the non-editable package. The observation test also copies only orchestration, omitting the new launch root.

Evidence: [substrate-ui/harness/observation/shared_store_launch.py:26](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/harness/observation/shared_store_launch.py:26), [substrate-ui/tests/test_observation_tool.py:24](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/tests/test_observation_tool.py:24).

Required correction: Assign launcher to R2-052; import the installed distribution from the selected UI environment and validate non-editable origin, recording source revision separately without path injection. Include both topologies and launch in copied-checkout tests.

Regression proof: Give tests/test_store_compatibility.py and tests/test_observation_tool.py explicit scope. Reject source injection and exercise the copied checkout/shared-store scene with installed-package provenance.

### F04 — HIGH: The existing sync command still overwrites installed package source

The retained command rsyncs library source into /Applications/.../site-packages without installing a wheel or refreshing metadata/provenance. It contradicts the selected package boundary.

Evidence: [substrate-ui/scripts/sync-kernel.sh:25](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/sync-kernel.sh:25), [substrate-ui/scripts/sync-kernel.sh:34](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/sync-kernel.sh:34).

Required correction: Specify its replacement explicitly before execution. Preserve the entry point through a local wheel/package update with metadata and verification-build provenance, including the installed-app deployment step. pack:runtime by itself only creates build output. Retirement would be a separate command-behavior decision, not an implicit cleanup.

Regression proof: Test against a disposable application bundle, never the live app during review. Verify installed bytes/metadata agree and preserve the selected restart/deployment behavior. This design choice remains open in the reviewed edition.

### F05 — HIGH: Packaged import gate loads pytest through renamed test support

The gate skips components called testing, but the package becomes testing_support. It then imports runtime_faults, which imports pytest, absent from the deliberately non-dev runtime environment. Generic module-path substitutions do not rewrite this bare classification string.

Evidence: [substrate-ui/scripts/fetch-python-runtime.sh:222](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/fetch-python-runtime.sh:222), [substrate/src/substrate/agents/testing/runtime_faults.py:8](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/src/substrate/agents/testing/runtime_faults.py:8).

Required correction: Add an explicit testing_support classification/exclusion to R2-053 resource instructions. Do not solve the failure by shipping pytest in the application.

Regression proof: Run the packaged reachable-import gate with no pytest installed; keep production module coverage and the intended test-only exclusion.

### F06 — HIGH: Builder API documentation is scheduled after the gate that requires it

The exact public API test compares docs/api.md headings to substrate.__all__. TopologyBuilder is exported before R2-060, but its documentation addition is assigned after that gate in R2-070. Literal execution cannot pass.

Evidence: [substrate/tests/test_public_api.py:16](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/tests/test_public_api.py:16), [substrate/tests/test_public_api.py:23](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/tests/test_public_api.py:23), `implementation-r1/cards/R2-022.md`, `implementation-r1/cards/R2-070.md`.

Required correction: Assign the minimal TopologyBuilder API documentation change with builder/export work before R2-060. Keep broader architectural explanation in R2-070 and order shared documentation writers explicitly.

Regression proof: Retain the exact API equality assertion and run it as soon as the new export is added; do not weaken it to a subset check.

### F07 — MEDIUM: Replacement import contracts lose existing dependency protections

The replacement drops building-block layers and kernel-is-closed. Edges such as primitive-to-CLI/conformance/helper are no longer rejected, contradicting R2-055 without-relaxing-coverage. This is a missing guard, not evidence those bad imports already exist.

Evidence: [substrate/pyproject.toml:187](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/pyproject.toml:187), [substrate/pyproject.toml:209](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/pyproject.toml:209), `final-state-r2/substrate-import-contracts.toml`.

Required correction: Restore equivalent layer/closure checks using concrete destination modules, not parent packages mixing primitives and helpers. Include extracted context/predicate.definition as core; retain mapped helper, record-projection/replay, conformance/testing and CLI levels. Preserve intended public facade behavior.

Regression proof: Run actual import-linter on the transformed tree and prove representative prohibited upward edges fail. Parsing configuration alone does not establish equivalent protection.

### F08 — MEDIUM: Module-isolation discovery confuses module names with roots/directories

The string orchestration represents both a filesystem directory and top-level sys.modules root. Mapping it to topologies.session is wrong for ROOT / package and for split(".")[0] cache clearing. No exact resource instruction exists.

Evidence: [substrate-ui/tests/orchestration/test_modules_import_alone.py:15](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/tests/orchestration/test_modules_import_alone.py:15), [substrate-ui/tests/orchestration/test_modules_import_alone.py:36](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/tests/orchestration/test_modules_import_alone.py:36).

Required correction: Specify topologies and launch as separate top-level roots/directories in R2-056. Preserve meaningful independent discovery floors and fresh-import isolation.

Regression proof: The test must discover/import both trees, not silently enumerate zero files or leave prior topologies modules in sys.modules.

### F09 — MEDIUM: Two-root manifest scanning changes observable ordering

Current one-root insertion order is best_of_n_verified, code_review, daily, pair_coding, research_sweep. Public-first then UI scanning yields research_sweep before daily/pair_coding. The HTTP response emits dict values in that order.

Evidence: [substrate-ui/orchestration/applications/catalog.py:140](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/orchestration/applications/catalog.py:140), [substrate-ui/daemon/handler.py:128](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/daemon/handler.py:128), `FINAL-2026-12-13-refactor-r2.md:127`.

Required correction: Preserve global manifest-filename ordering after cross-root duplicate validation. Explicit-root behavior stays unchanged. Incorporate this in R2-040 rather than treating sets of names as sufficient preservation.

Regression proof: Add an exact-order response/catalog assertion to the already-scoped tests alongside duplicate/fallback checks.

### F10 — MEDIUM: Fresh library verification does not provision its dev extra

pytest, mypy, ruff and import-linter live in Substrate optional dev dependencies. The new isolated pair explicitly provisions only the UI environment; plain uv run does not select that optional extra. Gates may fail or accidentally use global tools.

Evidence: [substrate/pyproject.toml:41](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/pyproject.toml:41), `implementation-r1/cards/R2-060.md`.

Required correction: Specify library uv sync --locked --extra dev with the selected interpreter before its verification gates; keep it separate from UI environment setup.

Regression proof: Run gates from a fresh isolated library environment and record interpreter/tool origins, not an inherited working .venv.

### F11 — MEDIUM: The claimed full library suite omits changed research tests

The current configured suite includes research/tests. R2-060 runs pytest tests/ only, while the ledger updates 28 research test files. The claimed full preservation proof does not exercise them.

Evidence: [substrate/pyproject.toml:95](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate/pyproject.toml:95), `implementation-r1/cards/R2-060.md`.

Required correction: Include research/tests explicitly or use corrected configured discovery after examples/tests relocation. Preserve service-dependent classifications and report skips/exclusions honestly.

Regression proof: Compare collection against configured baseline; run changed research consumers or report the precise remaining unverified gates. Do not relabel tests/ alone as the full suite.

## Additional assurance gaps

### A01 — CI environment and coverage locations need explicit migration

Both jobs install the library environment; Python tests/coverage run there, and diff-cover reads ../substrate/coverage.xml. The exact transition to UI environment/cwd/output locations is not specified by a generic reference row.

Evidence: [substrate-ui/.github/workflows/ci.yml:81](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/.github/workflows/ci.yml:81), [substrate-ui/.github/workflows/ci.yml:90](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/.github/workflows/ci.yml:90), [substrate-ui/.github/workflows/ci.yml:112](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/.github/workflows/ci.yml:112), [substrate-ui/.github/workflows/ci.yml:146](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/.github/workflows/ci.yml:146).

Required specification: Assign CI setup, coverage cwd and output-path changes explicitly; preserve coverage floors and diff-cover behavior. This is missing assurance/scope, not a claim a transformed CI run was executed.

### A02 — Interpreter parity still checks the wrong development environment

The current parity check reads Python from the sibling library environment. After separation, UI may run another version; requires-python >=3.12 does not establish parity with bundled 3.14.4.

Evidence: [substrate-ui/scripts/fetch-python-runtime.sh:48](/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/scripts/fetch-python-runtime.sh:48), `FINAL-2026-12-13-refactor-r2.md:149`.

Required specification: Compare the actual UI interpreter to the bundled interpreter and retain the existing equality gate; select/bootstrap that interpreter in the environment cards.

## What the review supports

The session already uses the same Runtime.run/resume as public topologies. The inspected Ctx/Predicate extraction, eight Bus-bound renames, typed builder over the current Topology, session assembly extractions and retained runtime/record semantics did not reveal another verified defect. This is bounded static-review confidence, not proof of a transformed system.

The selective-history strategy remains sound in the reviewed scope: use current code for inverse placement moves and preserve later fixes. No inspected whole-commit revert was established as safe. All 18 historical/current manifest/bundle/template blobs independently matched. Accounting checks pass: exact accepted destinations, assigned resource/action scope, an acyclic dependency graph, ordered shared writers and explicit pending-artifact checkpoints. These properties did not catch the semantic/path/environment defects above and must not be represented as equivalent to runtime correctness.

## Required disposition before execution

Produce a new complete definition and breakdown with the corrected resource/import/fixture classifications, test scopes, ordering and environment/build contracts. Preserve the reviewed editions as snapshots. Resolve the installed-app sync command explicitly: neither an unchanged source overwrite nor silent retirement satisfies the selected package/command-preservation boundary.

Then re-review the changed contracts and scope. Implementation validation still requires transformed imports, installed-wheel checks, existing full-suite coverage, old-record compatibility, headless session and mounted UI observations. No static review can certify those before the transformed artifacts exist.

The assessment index and blackboards now mark execution blocked on incorporation of this review. The accepted architectural intent remains intact; the reviewed execution specification is superseded as a readiness claim, not silently amended with implementation guesses.
