# Full refactor audit and corrections

2026-12-14. Subject: the actual `refactor-staging/{substrate,substrate-ui}` pair. Original baseline trees supply comparison evidence only. Current complete specification: FINAL edition6, BREAKDOWN edition5, final-state-r5 and implementation-r5. The Architect reopened the earlier completion claim and explicitly required correction of the loose trigger/context grouping.

## Current result

The corrected filesystem matches the target exactly for project files: **19,688 Substrate files and 6,173 UI files**, no missing destination, no unlisted file, no retired source path still present. **24,825 retained files remain byte-identical.** Ignored environments, build outputs, bytecode and test scratch are generated workspace artifacts, not architecture destinations. Separate physical source-tree inspection finds no ignored source file outside the target. Both staging repositories are committed and clean.

The new trigger package contains its definition and its context. Root context.py and trigger.py are absent. Bus, Event and Route remain independent primitives. The grouping scan found no other misplaced root helper; capability helpers are already gathered beneath their respective owners. This is a source-layout finding, not inferred from test totals.

**Audit and corrective implementation closed.** The current signed audit candidate passes Developer ID/hardened/deep verification, exact package provenance and locked dependency checks. Its real hidden qwen7B turn completes, populates the transcript and Structure graph, discovers the CLI roster and tears down the backend. Current commits: Substrate `4c71d490db845e95f2e96388a5fb9bafe34edf83`, UI `ffd7d1164534a4a3bacb5248333db708bc6600f0`. Prior candidate evidence remains separate.

## Findings and dispositions

| Finding | Correction and verification |
| --- | --- |
| Earlier audit accepted old-or-new paths, used older ledgers plus hard-coded exceptions, and omitted empty directories | Independent verifier now uses only current target paths and separately checks retired baseline and prior-edition paths. Deleted tracked entries are not mistaken for physical files. Strict result has zero findings; full result in filesystem-audit.json. |
| Two R3-010 tools existed but were absent from the final file ledger | Both already-authorized process/refactor tools are explicit create rows with original card ownership in the complete new edition. No arbitrary allowlist exception. |
| Empty retired example/language directories remained | Removed 43 directories using rmdir only after confirming emptiness. No file bytes removed. Empty-directory correction receipt preserved. |
| Trigger's evaluation context was loose at package root | Grouped trigger/{__init__,definition,context}; imports and dependency contracts updated. Ordinary local imports in the facade defer initialization to avoid the Predicate/context cycle. No string-load exemption. Existing five Trigger/one Ctx naming allowances moved without count changes. |
| Local refresh omitted required revision/build-input/distribution provenance and canonical stamp | Canonical .venv/substrate-install.json now records verified origin, source revision, source/build-input digest, installed metadata and complete distribution hashes. Compatibility stamp retained. Tests exercise dirty build inputs, actual source revision, ancestor-repository rejection and stale-package refusal preserving previous stamps. Real refresh passes. |
| Both CI environments omitted forced local-package reinstall; coverage invocations omitted --locked | Both sync commands now include --reinstall-package substrate-kernel; coverage uses --locked. Project environments and coverage floors unchanged. |
| Active canonical registry, command help and migration/source descriptions named obsolete owners/environments | Corrected active working agreement, eight script usage/output strings, migration envelope owner and six core module descriptions. Added explicit session producer/predicate/termination/bus registry rows. Historical hand-author log and observable session error text preserved. Independent package recheck confirms closure. |
| Completion/index documents overstated current state or pointed to older editions | Earlier acceptance retained as evidence for its commits; execution reopened; complete new document/table editions and planning index now select the audited target. This report records actual current checks and the remaining inherited validation limits. |

## Concept and implementation audit

CORE-REVIEW.md verifies all 24 explicit symbol moves against baseline AST and 113 existing core definitions, with no executable deviation beyond prescribed import/method spelling. SessionConfig retains all 36 fields. Session producers/views/triggers construct public library objects; definition returns the public Topology. The session runtime factory configures the same Runtime, which creates its Bus; no parallel executor or import-time live Bus was introduced. Bus append-cycle ordering is preserved. Builder creates the same Topology with snapshot containers and delegates validation.

GROUPING-AUDIT.md covers immediate-parent ownership across primitives, runtime, record, producer, view, topology, termination, shared support, models/tools and auxiliary capabilities. The trigger correction preserves ASTs of ten existing moved/import-adjusted files. The facade is the only new runtime glue, tested under eight fresh-process import orders including runtime evaluation of Predicate.__value__ and root/facade identity.

PACKAGE-REVIEW.md checks **all 52 resource/configuration obligations** individually. Public examples and reusable topologies remain in the library; the mature session and language analysis remain UI-owned. All **56 moved non-Python/non-Markdown resource files** match baseline bytes. All **four historical JSONL copies** match, with **300 records each**. Public installed tests run without UI/source fallback; UI installed-session tests verify site-packages origin and matching bytes.

Retired-import AST scan inspected **1,076 active Python files**, excluding archived/fixture samples and generated caches, with zero imports of retired kernel/agents/language/context/record_views/orchestration roots. Existing graph contracts pass: eight library and thirteen UI; UI checks also enforce private-import restrictions. Baseline test-assertion comparison found only prescribed path/owner/interpreter adaptations and additional assertions; the shipped manifest test is strengthened from four-name inclusion to exact five-name ordered equality. No behavior assertion was dropped to make a failing test pass.

## Current validation

- Source-bound core review: 20 library and 32 session tests passed.
- Trigger correction: 28 focused tests passed, including eight import-order cases; scoped Ruff checks passed. First facade failed the existing string-load commit gate; replaced import_module with ordinary local imports, then all library hooks passed.
- Final public installed/API/typed-topology/builder selection: **21 passed**.
- Installed session/provenance/updater/shared-store/real language-child selection: **85 passed**. After the final facade import spelling fix, installed boundary and three-turn session selection: **8 passed**.
- Checker/source discovery/trigger naming selection: **54 passed**.
- Complete UI build passed. Both repositories' full configured commit hooks passed without bypass. UI hook initially caught stale naming-allowance paths; corrected the paths without increasing counts.
- Final real local refresh verifies source package digest **47868adad6533733ceb6e9139d8cfbce3dacdc8f39271011c2ee5a6a19a582cc** through UI's non-editable install.
- Final runtime package builds, verifies exact dependency consistency, imports **148 production modules**, checks token count, precompiles Python and relocates seven native Mach-O files.
- Current specification verifier passes complete file/resource/card assignment, ordered shared writers, acyclic dependencies and 18 historical blob matches. Both locked vocabulary hashes are unchanged.

Raw command receipts and reports remain beside this file. Counts describe distinct command selections and must not be summed as unique tests. Original full offline results (1,456 library tests, 2,295 UI Python tests and 482 UI unit tests, with recorded exclusions/xfail) remain applicable prior evidence; they were not rerun wholesale or relabeled as fresh current full-suite executions.

## Preserved validation limits

The earlier raw full hidden Electron suite is still exit 1. editor_centre and editor_save reproduce identical failures on baseline; the latter is O-18. Native focus/desktop tests remain deliberately unrun under the Architect's instruction. A cloud model failed the real commit assertion; the unchanged Codex-provider gate passed with a real commit and both required commands. Large-record rendering passed the unchanged bounds on the awake rerun. These observations remain explicit and do not invalidate or silently disappear into the filesystem audit.

No merge, push, release, installed-app replacement or interruption of the Architect's running dev app occurred. Current paired commits are recorded in paired-commits.json; the prior candidate and prior reports remain evidence for their exact bytes.

## Signal contract and Rubber Duck

No signal vocabulary or runtime event identities changed. Existing core methods and session extractions retain their implementations. The audit found and corrected filesystem, provenance, CI and explanatory inconsistencies using independent source/byte checks. First-attempt gate failures were diagnosed and fixed, not bypassed. Source/installed tests establish current composition and execution; current packaged trace is preserved and narrated in TRACE-NARRATION.md. APP_QUIT_COMPLETED records 75 written signals and zero lost, with server exit 0. All findings above are corrected; no unexplained target-conformance discrepancy remains in the audited scope. Overall mounted validation retains its explicit inherited/editor/native limits. Inherited editor/model/desktop observations retain their recorded dispositions.
