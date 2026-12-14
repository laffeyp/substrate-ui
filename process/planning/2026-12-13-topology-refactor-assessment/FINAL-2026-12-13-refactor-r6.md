# Final refactor definition — edition 6

2026-12-14. **Current complete implementation edition**, paired with `BREAKDOWN-2026-12-13-refactor-r5.md`, `final-state-r5/` and `implementation-r5/`. This replaces definition edition 5. It incorporates the bounded corrections established by execution and the Architect's hidden-test-window instruction into the complete specification. Original editions remain evidence. The architecture is unchanged.

Execution builders receive only the original `sdd-kit-3/AGENTS.md` and their sprint card. Cards contain the exact scope, required transformations, preservation constraints and checks. Scoped source and immediate interfaces are working material, not additional planning reading. The supervisor retains architecture, history, blackboards, working agreements, global ledgers, scheduling and acceptance context. This explicit Architect direction overrides the kit’s broader session-start reading for delegated execution builders. Dispatch uses a fresh context without inherited planning conversation; repository locations and interpreter bindings belong in the card. Missing facts return to the supervisor for a bounded card clarification.

**Status: implementation and independent full target audit complete in the isolated pair.** Exact filesystem, source ownership, grouping, preserved bytes, package provenance, affected tests/build/hooks and current signed hidden model smoke pass. Overall mounted validation retains the recorded baseline editor failures and native-desktop deferrals. Current complete evidence: `../../../runs/refactor/definition-r3/FULL-AUDIT/REPORT.md`; prior evidence remains tied to its recorded commits.


The Architect identified the loose trigger context as an oversight. The corrected exact layout groups it under trigger/ beside definition.py; no root context helper remains. Independent Bus, Event and Route are still visible primitive files. The public trigger facade uses deferred exports because Predicate depends on the context; implementations do not change. All other package siblings were inspected for the same loose-helper pattern.

The full audit also incorporates both R3-010 process/refactor tools into the file ledger, clears empty retired directories, completes local-install provenance, corrects CI flags, and corrects active owner/environment documentation. Exact status and independent evidence live under runs/refactor/definition-r3/FULL-AUDIT. Prior completion was reopened; no old static result substitutes for this audit.

## 1. The library and the program written with it

Substrate is the public abstract computational orchestrator: a library of topology building blocks and one standardized runtime. Producers emit Events onto a Bus; Views project its history; Predicates determine when Triggers start Producers; Routes stage inputs; a TerminationPolicy determines when execution pauses or ends; a run record persists the computation. A topology arranges those pieces. The Runtime executes that arrangement.

Substrate UI's session is a substantial, working, end-to-end program written in that language. Its producers are actual Substrate Producers, its views are Substrate Views, its triggers are Substrate Triggers, and its assembly returns a Substrate Topology. Constructing and composing these objects does not require subclassing every primitive. Language analysis, prompting, tools and delegation are session/product capabilities built with the library. They do not belong in the public orchestrator just because they use it.

The small examples express the same arrangement in one or two files where practical; the session needs a package because of its size. The session is the mature daily driver. Existing examples work within their limited scope, but are not equivalent product demonstrations. Game of Life, natural conversation and other examples will be redesigned later. This pass preserves their code and records in appropriate homes. It adds no new demo command, demo catalog or live-model demonstration.

The system already works. This refactor makes that existing relationship legible. It is not authorization to replace execution semantics, invent a second runtime, or discover a new architecture during implementation.

The graph is a description of the whole computation. Actual execution proceeds one admitted event at a time: validate/resolve; sequence and append; update Views; stage Routes; evaluate Predicates and fire Triggers; drain generated control events. Producer tasks run concurrently around this synchronous append cycle. The bus retains the record of what happened; it is not a destructive queue of past events.

## 2. Architecture groups and exact conventions

| Group | Final home | Responsibility |
|---|---|---|
| Producer primitive and its extensions | `substrate/producer/` | `definition.py` defines Producer/Body/ContextBody; `failure.py` wraps producer bodies; `embedded.py` implements an inner run as an outer Producer. |
| Event and Bus | `substrate/event.py`, `substrate/bus.py` | Event/envelope contracts and the shared single-writer append-cycle implementation. |
| View primitive and standard implementations | `substrate/view/` | `definition.py` defines View; `standard.py` supplies buffer/count/latest/history projections. |
| Predicate primitive and recipes | `substrate/predicate/` | `definition.py` contains Predicate and the existing predicate recipes; `__init__.py` exports them. |
| Trigger and its evaluation context | `substrate/trigger/` | `definition.py` owns Trigger/policies, `context.py` owns Ctx, and `__init__.py` preserves public imports with deferred exports to avoid the Predicate/context cycle. |
| Route | `substrate/route.py` | Independent Route and Slot declarations. |
| Topology authoring | `substrate/topology/` | `definition.py`, `registration.py`, `builder.py`; `join.py` supplies fan-in composition using a View and predicate. Join is not another runtime primitive. |
| Termination | `substrate/termination/` | Policy contract and named recipes. |
| Runtime | `substrate/runtime/` | One executor: startup, live Bus creation, producer supervision, lifecycle, cancellation, pause/resume and finalization. |
| Run record | `substrate/record/` | Writers/readers, projections, integrity and `replay.py`. |
| Internal support | `substrate/_support/` | Encoding, limits, names, errors and structural contracts. |
| Public adapters | `substrate/models/`, `substrate/tools/` | Reusable model/tool interfaces and implementations; no session policy. |
| Reusable topologies | `substrate/topologies/` | Existing tool_loop, best_of_n, code_review and coding_flow definitions. |
| Public examples | `substrate/examples/` | Existing small demos, their data, plus fanout_review, best_of_n_verified and research_sweep returned from UI. These are not UI product features. |
| Auxiliary library facilities | `substrate/installation/`, `evaluation/`, `testing_support/`, `conformance/`, `cli/` | Installation-home lookup; existing assay formats; test support; conformance checks; command entry points. These are named supporting packages, not computational primitives. |
| Product topologies | UI `topologies/` | `session/` is the only currently selected product topology. Future real product topologies can be siblings; no invented placeholder product graphs. |
| Session topology | UI `topologies/session/` | Named events, bus configuration, producers, views, predicates, triggers, termination and assembly, with its existing capabilities and lifecycle support. |
| Language analysis | UI `topologies/session/language/` | Existing session integration; `analysis/` contains the former public language library, lexicons and algorithms. |
| Product launching | UI `launch/` | Catalog, selection, one-shot adapters and session-manifest construction. Invocation does not transfer ownership of a public example to UI. |
| Electron | UI `electron/` | Existing main/preload/host architecture and native integration. Preserve owners except the explicit development environment launch change. |
| Web | UI `web/` | Existing browser presentation, editor and interaction architecture. Preserve paths and behavior. |
| HTTP and commands | UI `daemon/`, `server.py`, `command_line/` | Transport, application entry point and command adapters. |
| Validation and build | UI `harness/`, `tests/`, `scripts/`, root build configuration | Existing observation harnesses, tests and tooling. Harness is test/observation infrastructure, not a topology primitive. |

Helpers do not sit at the package root alongside fundamental concepts. Existing root `views.py` becomes `view/standard.py`; `joins.py` becomes `topology/join.py`; `failure.py` becomes `producer/failure.py`; `composition.py` becomes `producer/embedded.py`; `replay.py` becomes `record/replay.py`; `testing.py` becomes `testing_support/assertions.py`; `home.py` becomes `installation/home.py`; `assay_format.py` becomes `evaluation/assay_format.py`. Their behavior is preserved. The root `__init__.py` remains a deliberate public API facade; `__main__.py` and `py.typed` are package infrastructure.

## 3. Substrate's exact symbol changes

### 3.1 Public conceptual homes

`Producer`, `Body`, `ContextBody` move intact to `producer/definition.py`. `Event`, `ProducerRef`, `BlobRef`, `Subscription`, envelope construction move intact to `event.py`. `Bus` moves intact to `bus.py`. `View` moves intact to `view/definition.py`. `Route` and `Slot` move intact to `route.py`.

Current `kernel/trigger.py` splits as follows:

- `Ctx`, its decoding/accessor implementation and overloads -> `trigger/context.py`.
- `Predicate` alias -> `predicate/definition.py`, beside `completed` moved from current `predicates.py`.
- `Trigger`, firing policies, cooldowns and their supporting definitions -> `trigger/definition.py`.

`predicate/definition.py` imports Ctx from `trigger/context.py`; `trigger/context.py` imports View/Slot and low-level Event types but never Trigger. `trigger/definition.py` imports the predicate alias and Ctx. This avoids a Predicate/Trigger circular import. Keep `Ctx` as the public symbol for compatibility; the filename is unabbreviated. No record name is derived from these filename changes.

`termination/policy.py` owns Decision, TermContext, TerminationPolicy and default quiescence. `termination/recipes.py` holds the existing standard recipe functions. `termination/__init__.py` re-exports the existing supported termination API.

`record/` owns the current log files under their existing leaf filenames; `record/projections/` owns current record_views modules. This is the visible run-record concept. `runtime/` owns the existing execution helpers. `_support/` owns the low-level shared types and constants; package initializers for `_support` and `runtime` do not eagerly import Runtime or other higher-level components.

`topology/definition.py` retains Topology/Fragment/Initial, validation and lowering. `topology/registration.py` retains Registration, Registrable, the registration records, Cap, Budget and RegistrationError. Keeping lowering is deliberate: this shape change does not redesign the execution representation. Registration remains exported at the package root for compatibility even though it is not a ninth or tenth computational primitive.

### 3.2 Builder: one representation, no alternate engine

Add `topology/builder.py::TopologyBuilder`, exported from `substrate` and `substrate.topology`. Its final public operations are:

- `add_producer(producer)`, `add_view(view)`, `add_trigger(trigger)`, `add_route(route)`, `add_initial(initial)`: append the supplied typed piece in order and return that same piece.
- `add_external(event_type)`: append an external event schema and return it.
- `set_termination(policy)`: replace the chosen termination policy; return the builder.
- `set_baseline(mapping)`: copy the mapping for the next build; return the builder.
- `build()`: create the existing Topology from tuple snapshots and a fresh baseline dict; Topology performs its existing validation.

There is no `run()` on the builder, no builder-to-Registration shortcut, no string-based lookup and no duplicate validation engine. Repeated builds and subsequent additions cannot mutate earlier tuples/baseline containers. This does not promise deep immutability of producer callbacks or captured user objects. A connected direct/builder example must produce equivalent declarations and normalized records. This is a selected target API for review, not a completed prototype.

### 3.3 Bus and execution behavior

The corrective shape moves Bus and runtime helpers without rewriting the append cycle or changing per-run ownership. A topology-specific bus module configures the existing Runtime; it does not implement another executor or create a live Bus at import time. The existing Bus/Runtime back-reference remains explicitly known. This fixes a bounded end state instead of delegating an ownership redesign to a builder.

Within the moved Bus, the selected method spelling changes are `_submit_emission` -> `submit_emission`, `_writer_loop` -> `run_writer_loop`, `cycle` -> `process_event`, `_emit` -> `append_event`, `_append` -> `append_envelope`, `_stage_routes` -> `stage_routes`, `_evaluate_firing` -> `evaluate_triggers`, `_append_control` -> `enqueue_control_event`. Callers and tests follow these exact symbol moves. Preserve function bodies, ordering, exception behavior and control-queue recursion. The inline view-update and control-drain blocks stay inline, making all six stages readable in `process_event`; no wrapper methods are added merely for symmetry.

`ProducerSupervisor` and `Firing` retain their class/method names while their files become `runtime/producer_supervisor.py` and `runtime/trigger_firing.py`. `Runtime` stays single-use with the existing run/resume/inject/cancel behavior. No stored lifecycle or vocabulary change is included.

The namespacing composition defect and any further Bus ownership cleanup are separately recorded follow-up defects, not secretly included in this structural target. Their omission is not a claim that they pass. Existing behavior, including known defects, must not be silently changed by moves.

## 4. The session topology, expressed as library use

The selected home is **`substrate-ui/topologies/session/`**, not a standalone root session package and not session/topology. Its concrete pieces are:

| File | Existing source and responsibility |
|---|---|
| `definition.py` | Current `orchestration/session/topology.py`, reduced to `session_topology`, `session_triggers`, `first_message_of` and their assembly responsibilities after the explicit extractions below. It returns the same Substrate Topology. |
| `events.py` | Current `orchestration/vocabulary/events.py`: session event payloads. Supporting enum/control vocabulary retains its named `vocabulary/` subpackage. |
| `bus.py` | `SESSION_EXTERNAL` from the current topology module, `SESSION_PREDICATE_BUDGET_US` from current predicate_budget.py, and `create_runtime(record_root)` containing the existing `Runtime(record_root, persistent=True, budget_us=SESSION_PREDICATE_BUDGET_US)` construction from turns/threads.py. |
| `producers.py` | `SessionProducers`, `seed_warning_of`, `core_producers`, `prompt_producer`, `fragment_producers`, `session_producers` extracted from the current topology module. Their model/lifecycle/prompt/language body factories retain their existing names, nesting and implementations in the mapped files. |
| `views.py` | Current session view declarations and implementations; `phase_is` moves to predicates.py. |
| `predicates.py` | `phase_is` from views.py, and `answers_reply`, `turn_open`, `final_reply` from trigger_inputs.py. Other existing inline conditions remain in the trigger declarations they parameterize; this does not invent names or rewrite their behavior just to create more files. |
| `triggers.py` | Existing Trigger construction, event subscriptions, input functions and explicit trigger identities. |
| `termination.py` | `session_termination` and `refuse_all_completed` extracted unchanged from the current topology module. |
| `config.py` | Existing SessionConfig, all 36 fields preserved. |
| `trigger_inputs.py`, `turn_state.py` | Existing input assembly/read helpers and turn-state transitions, except the exact predicate extractions above. |

The session declares no Routes in its current assembly. Do not create a fake routes module or add routing behavior for directory symmetry. If a topology uses Routes, its routes file constructs real Substrate Routes. Small examples need not reproduce the session's multi-file layout.

All remaining `orchestration/session/` modules retain their leaf names under `topologies/session/`; current `orchestration/sessions.py` becomes `topologies/session/service.py`. Existing prompts, registry, opening, turns, inputs, drivers, tools, delegation, bundles, records, runs, workspaces, language and other session support move beneath that feature home as enumerated. These remain distinguishable named capabilities and host responsibilities; they are not all reclassified as primitives. The root orchestration marker supplies `topologies/session/__init__.py`; the former nested session marker is removed. A new empty `topologies/__init__.py` names the product topology collection.

### Bus ownership is resolved without a new engine or API

The library's Bus is the shared implementation. Each run has a fresh instance; resume reconstructs its supported state from the record. Runtime creates it after preparing registration, the run record and execution context. It must not be instantiated once at module import or shared between independent runs.

The session's bus module expresses the existing session-specific setup: external event admission declarations, persistent execution and predicate budget. `definition.py` passes its external declaration to the existing `Topology(external=...)`; the thread host calls `create_runtime(record_root)` inside its worker, after installing that worker's event loop, and then the existing run/resume operation. Record location is supplied by the host. Runtime continues to own locking, live tasks and per-run Bus construction. Defaults for admission, hysteresis, fsync and diagnostics remain exactly those of the current Runtime unless an existing caller explicitly supplies them.

This is the concrete resolution: **topology-specific setup is visible in the topology package; the standardized library runtime materializes and operates the live bus.** It does not require every topology to import and instantiate the low-level Bus directly. The previously floated BusDefinition/BusSpec API is not selected. There is no new Topology.bus field, runner type, persistence protocol or competing configuration source in this edition.

### One runner already exists

Current UI `orchestration/turns/threads.py` constructs public `Runtime`; `turns/dispatcher.py` invokes `runtime.run(factory, name="session")` or `runtime.resume(...)`. Public `substrate/cli/run.py` and `cli/resume.py` instantiate the same Runtime. The UI adds threads, manifests, user inputs and product lifecycle around that engine. This is implementation evidence of shared execution, not merely an intellectual correspondence. The refactor preserves it and makes it easier to see.

## 5. Repository ownership and preserved examples

The three example factories currently in UI applications depend on public Substrate pieces, not UI services. Move fanout_review.py, best_of_n_verified.py and research_sweep.py to public `src/substrate/examples/`. Keep reusable code_review under public `src/substrate/topologies/code_review/`. Return best_of_n_verified, code_review and research_sweep manifests, matching bundles and wizard templates to public `examples/manifests/` and `examples/templates/`. Their wire names remain unchanged. Daily and pair_coding session launch manifests and the pair_coding bundle stay in UI `launch/manifests/`.

UI launch/builders.py remains the adapter that resolves product-selected drivers, inputs and workspace into public example factories. Preserve current launch behavior; moving ownership does not remove endpoints. Default catalog loading reads both public example and UI launch roots, validates cross-root duplicates, then inserts successful manifests in global manifest-filename order (root order only breaks equal filenames). Preserve the current observable order: best_of_n_verified, code_review, daily, pair_coding, research_sweep; daemon serialization currently exposes dictionary insertion order. Add an exact-order assertion as well as name/set assertions. The current names are disjoint; a duplicate across roots raises ManifestError rather than silently selecting an owner. Explicit `load_manifests(root=...)` scans only that root, preserving existing on_error behavior within each root. Bundle lookup preserves session shipped bundles first, then UI launch bundles, then public example bundles. The bundle wizard looks in session bundle templates, then public example templates. Lookup failure behavior remains intact.

All current public repository examples move into installed `src/substrate/examples/`; their tests move to `tests/examples/`. Preserve example record bytes and existing factory identities. Existing UI example-invocation tests remain in `tests/orchestration/applications/` as adapter/regression coverage; public installed-package checks prove public example imports do not require UI. Redesigning examples, adding substantive real-model demonstrations and improving their educational quality are explicitly subsequent work, not claims of this pass.

Remove `src/substrate/language/` from the public package. Move it intact to UI `topologies/session/language/analysis/`; that nested home avoids collisions with the existing product producer/view modules. Move its six tests to UI `tests/language/`, its docs to UI `docs/language/`, and its four development scripts to matching UI scripts paths. Lexicons, compressed syllables data and license notices move with it. Move tests/fixtures/language/substrate-text-1.json to the same UI-relative path. Copy the four JSONL datasets from the two historical length_drift assay folders into UI tests/fixtures/language/replies/<original-folder>/, preserving bytes and historical originals. RESOURCE-COPIES.tsv names all four copies; update tests/scripts to those data paths and keep the 1200-reply assertion. Lexicon test discovery follows the installed UI analysis resource package. Update resource lookups to that UI analysis package. Move the language reference-test dependencies lexicalrichness, nolds, powerlaw, cmudict and river from Substrate's dev set to UI's dev group. Regenerate Substrate's own uv.lock after that edit, preserving unrelated versions, before locked library bootstrap; the separate UI lock does not update the library lock. textstat remains the explicitly requested comparison-script dependency. No public Substrate module imports the relocated language package or any private UI package.

## 6. A local installed-package boundary

### What exists today

The paused Substrate environment records an editable local `substrate-kernel` distribution in direct_url.json. UI build/test commands run `uv run --project ../substrate`; Electron's source daemon starts uv with the sibling Substrate repository as cwd. Thus development borrows the library's environment and editable source. That is an installed editable package, not evidence that UI vendors a duplicate implementation.

Packaged Electron already builds a local Substrate wheel in scripts/fetch-python-runtime.sh and installs it into the bundled interpreter. Clean library input is archived from its commit; dirty input produces a marked verification build. Preserve that distinction and the release checks. No GitHub/PyPI publication is necessary to test local library changes.

### Selected development target

UI gets its own `pyproject.toml`, `uv.lock`, `.python-version` and `.venv`. Pin its development/CI interpreter to 3.14.4, matching the existing bundled PY_VER; this pin does not change the public library's supported-Python declaration. The UI project is an application environment (`[tool.uv] package = false`); its dependency is the real distribution `substrate-kernel`, imported as `substrate`. Its development source override is local and **non-editable**:

```toml
[project]
name = "substrate-ui"
version = "0.0.0"
requires-python = ">=3.12"
dependencies = ["substrate-kernel[openai-compat]", "click", "msgspec>=0.21,<0.22", "rich"]

[tool.uv]
package = false

[tool.uv.sources]
substrate-kernel = { path = "../substrate", editable = false }
```

This uses a local package build/install, not imports from a hand-added sibling src directory. `scripts/install-local-substrate.sh` resolves the UI root and runs `uv sync --project "$ui_root" --python "$(cat "$ui_root/.python-version")" --reinstall-package substrate-kernel`; this explicit refresh is the development step after library edits. No network publication, new public version or local package server is required. The lockfile is generated during implementation, not fabricated during planning. The refresh command records source revision plus a digest of selected package/build inputs and installed distribution/package-content hashes under ignored .venv/substrate-install.json. Verify non-editable metadata and actual site-packages origin; refuse a stale-content mismatch rather than claiming a refresh succeeded. Source revision alone is insufficient when the library has dirty shipping inputs.

UI's dev group owns pytest, pytest-asyncio, pytest-benchmark, pytest-timeout, mypy, ruff==0.15.17, hypothesis, coverage, import-linter, and the five moved language reference packages. Preserve the paired environment's resolved versions initially; resolve and record the UI lockfile. Substrate retains its own project/environment for library development and its own applicable tests. No application tool command borrows that environment as its default.

UI package.json, development daemon spawning, Python observation harness launchers, test launchers and documentation use UI's environment. `.gitignore` excludes its .venv. The runtime packager installs the locally built library wheel and UI runtime dependencies using the UI lock; it does not ship development-only language comparison packages. Keep native libraries, resources, wheel metadata and existing verification-build checks. The reachable-import gate excludes the renamed testing_support package and __main__, retaining production coverage without installing pytest. The interpreter parity check reads UI's actual selected interpreter, not Substrate's separate environment; require equality with bundled PY_VER. No source-path injection, copied substrate source tree inside UI, or runtime dependency on the sibling checkout is permitted in installed verification.

The acceptance proof runs an installed public example and a headless session with the library checkout absent from sys.path and unavailable as a working-directory fallback. Verify `substrate.__file__` resolves beneath the selected environment's site-packages and distribution metadata is non-editable. A clean isolated wheel test remains necessary even though the development source override points to a local project for builds.

### Development, CI and observation environments

Bootstrap the isolated library environment explicitly with `uv sync --locked --extra dev --python 3.14.4` before library gates. Bootstrap UI separately from its lock and pin. The library uses its own development environment; UI always imports the installed local distribution. In both UI CI jobs, keep the paired library checkout as build input but run `uv sync --locked --reinstall-package substrate-kernel --python "$(cat .python-version)"` in UI cwd.

UI coverage commands also run there: `uv run --locked coverage run --rcfile=.coveragerc --branch -m pytest tests -q`, followed by `coverage report` and `coverage xml` under the same uv environment and rcfile. diff-cover reads `coverage.xml` in UI cwd. Set .coveragerc source entries to `.` and `scripts`, add `*/.venv/*` to omit, and retain existing exclusions, fail_under=74 and diff-cover --fail-under=90. Do not count installed dependency code inside the new local .venv as application coverage.

`harness/observation/shared_store_launch.py` keeps the selected UI server directory on sys.path but never inserts sibling substrate/src. Require substrate.__file__ under that interpreter's site-packages and reject editable metadata/source fallback. Record expected source identity separately from actual installed origin/content. For the baseline-target-baseline store proof, prepare separate baseline and target UI interpreters with their matching non-editable library wheels; the preserved baseline checkout need not acquire a new pyproject. Its disposable .venv can be created directly and populated from its locked runtime dependencies and locally built baseline wheel. The target observation tool selects each checkout's own interpreter; do not use one interpreter for two different library revisions. Explicit --python remains a user override, but cannot stand in for paired-version compatibility evidence.

`tests/test_observation_tool.py` copies both topologies and launch into its temporary checkout. `tests/test_store_compatibility.py` verifies installed origin and refusal of injected library source. `tests/orchestration/test_modules_import_alone.py` clears the top-level roots topologies and launch from sys.modules, and discovers both filesystem trees independently. Keep the original meaningful coverage floors and compare discovery to the selected module inventory; a dotted module string is never used as a directory.

At the selected `topologies/session/language/child_process.py`, PROGRAM_ROOT becomes `Path(__file__).resolve().parents[3]`, the application root, while MODULE_NAME becomes `topologies.session.language.child_process`. Preserve child interpreter/environment behavior. Run the existing test that forces the real child path with a changed parent cwd, plus the packaged layout; a small-record in-process result does not prove subprocess correctness.

### Test visibility and desktop interaction

Ordinary Electron gates render hidden, accept automated input and capture pixels without displaying windows. `SUBSTRATE_TEST_SHOW_WINDOWS=1` enables passive monitoring with isolated nonfocusable windows. `SUBSTRATE_TEST_DESKTOP=1` explicitly enables native focus/OS keyboard behavior; default runner output marks those checks skipped, never passed. Shared launch environment, direct packaged/startup launchers, window creation and the new `harness/shakeout/hidden_window.ts` observation proof are the bounded UI-HIDDEN scope. Isolated native dialogs are logged with full diagnostics and cancelled automatically unless a test supplies an explicit response; this is test simulation, not native-dialog coverage. Passive DevTools does not activate. The resize gate checks each native window against the selected visibility mode and retains its layout assertions. Normal product launches retain their display behavior. Rebuild a packaged candidate after this Electron source change before further packaged verification.

### Installed application update command

Keep `scripts/sync-kernel.sh` and its update/restart purpose. Replace raw source rsync with a **guarded complete signed-bundle rebuild and replacement** using the existing local-wheel/runtime/Electron packaging mechanisms. This is the selected replacement, not an unresolved choice or permission to retire the command.

1. Preserve SUBSTRATE_APP (default Substrate); select its matching record in electron/identity.json. Add SUBSTRATE_APPLICATIONS_DIR (default /Applications) for disposable testing. Inspect the installed bundle identifier/version/UI commit/signing identity. Require its clean SubstrateUICommit to equal current UI HEAD. Require shipping/build inputs to match that HEAD, including tracked modifications and untracked files under shipping roots: root application Python, topologies, launch, daemon, command_line, Electron/web/harness build inputs, package manifests/lock, Python pin/lock/project, packaging config/scripts and entitlements. Ignore only nonshipping planning/evidence. Refuse mismatch before building or quitting anything; a kernel-only update must not replace a different/newer UI.
2. Refresh the installed local library, then run npm run build and npm run pack:runtime. Preserve exact library revision/content/wheel provenance. Mark build/python/KERNEL_SOURCE.releasable=false and write VERIFICATION_BUILD before signing. Select SUBSTRATE_INSTALL and explicitly set SUBSTRATE_UI_COMMIT to the verified clean HEAD so unrelated planning dirt cannot falsify the UI shipping identity. Build with the existing electron-builder config, `--mac --dir -c.mac.notarize=false`; retain configured Developer ID signing and hardened runtime, never identity=null. Find the single candidate by bundle identifier, not a guessed filename. Require the same UI identity/version/commit and a build version not older than installed.
3. Before mutation, verify candidate package origin, dependency closure, distribution metadata, source/wheel provenance, packaged imports and isolated-state packaged smoke. Run codesign --verify --deep --strict and verify the expected Developer ID/TeamIdentifier (ad-hoc signing is insufficient). Verify Info.plist kernel fields agree with KERNEL_SOURCE and the verification marker. This local verification artifact is neither notarized nor releasable. Build/signing/smoke failures leave the installed app running and untouched.
4. Quit only the selected installed app, enforce the existing bounded wait, and abort if its process remains. Prepare a complete verified sibling candidate on the destination filesystem. Rename the old bundle to a unique retained backup, then promote the candidate; never overwrite a partially running bundle. Reverify installed signature/provenance, reopen that exact bundle and require a successful launch/readiness check. On promotion, post-install verification or restart failure, restore the original and attempt to reopen it; retain the backup on success until explicitly cleaned up. Preserve user stores and state throughout.

R3-058 owns the command and `tests/test_sync_kernel.py`. Tests use disposable bundles and stubbed build/sign/quit/open boundaries to prove refusal, untouched-original failure, safe replacement and rollback; they never address /Applications or quit a live app. The packaging gate separately validates a real signed disposable candidate and smoke run. Missing signing capability is a reported unverified gate, not permission to disable signing. No installed-app update runs during this documentation task.

## 7. Exact artifacts and transformation rules

`final-state-r5/FILE-STATE.tsv` enumerates every baseline tracked path and selected new file. `repository` is the source repository; **`target_repository` plus `target_path` is the destination**. This matters for the cross-repository moves. MODULE-MOVES and REFERENCE-UPDATES also carry destination repository. Empty destination means an explicitly documented removal/merge, never a missing decision. RESOURCE-COPIES lists the historical inputs copied into independent UI test fixtures without moving their archival originals. SYMBOL-MOVES supplies exact extractions from files split across owners.

TREE.md is the generated file listing, including the full UI non-test production/build tree, not just its topology. The same listing is embedded below. Tests, documents and historical data have individual rows in FILE-STATE. COVERAGE.json records the paused heads and inventory counts. RESOURCE-EDITS gives nonlexical resource/build/environment changes. Replacement import contracts and the derivation script belong to this edition, not another proposal.

Resolve old relative imports before mapping their targets. Use exact module and symbol mappings; do not replace substrings in event names, fixtures or records. The reference index includes AST-resolved imports as well as old module/path/environment strings. Moved language files, public example factories and retained composition/replay/view/testing/conformance consumers all require their mapped imports. Inspect symbol imports for split files, not just module substitutions.

Root public Substrate exports remain available, including the existing LIFECYCLE_KINDS tuple used by the UI boundary; internal module relocation is a coordinated source compatibility break requiring migration notes and a release decision before publication. No release is performed here. Root exports formerly used through substrate_boundary.py must resolve to public library owners; language names in that UI seam now resolve to UI analysis. Do not make the public library import the UI to preserve a misplaced old import path.

Preserve event names, producer/trigger identities, enum values, manifest fields, CLI behavior, record framing and committed record bytes. Factory fingerprints use __qualname__; preserve callable names/nesting and callback identity where serialized. Moving producer assembly helpers does not justify regenerating baselines. No blanket normalization is allowed. Unknown differences are errors to explain before proceeding.

Moved example tests resolve installed-package resources rather than their test directory. Keep the golden-master independent ten-name discovery assertion. Preserve tests/orchestration fixture paths in generation scripts. Update UI packaging files/asarUnpack to topologies/** and launch/**; update mypy, complexity/dead-code scans and dynamic language child module paths. Exact resource obligations are in the companion table.

Historical process/captures/runs/deprecated material, prior document editions and committed record/data fixtures retain their bytes. Two executable fixture helpers are explicit import-only exceptions: UI tests/orchestration/fixtures/session_ci_topology.py and harness/shakeout/fixtures/write_session_shapes.py. They are live code, included in reference scanning and assigned to the relocation/checker cards. Preserve their logic, their consumer assertions and all fixture data. In particular, harness/fixtures/code remains immutable editor sample text. The live test `tests/orchestration/records/test_record_catalog_cache.py` is also imports-only, not immutable record data. UI `tests/language/__init__.py` isolates duplicate test module names under the existing pytest mode. Guide import spellings are prerequisites of the full library suite. Public `replay` callers retain the root callable rather than importing its same-named module. Pending builder branches remain held and are not ledger inputs. Implementation is confined to the isolated staging pair; no publication or working-pair merge is claimed.

## 8. Verification and execution order

First review this complete edition for refactor correctness: lost behavior, import cycles, symbol ownership, unlisted consumers/resources, package discovery, environment isolation and compatibility. Review against actual source and the README, not SDD process compliance. Earlier correctness reports remain historical evidence and do not clear this materially changed target.

Then, after implementation is authorized, apply the coordinated library layout and symbol changes with public exports; apply paired UI ownership and topology-piece moves; establish UI's own installed-package environment; update all callers, resources, build commands and dependency contracts. Add the minimal TopologyBuilder docs/api.md heading with the public export in R3-022, before its exact API equality test; broader prose remains later work. Change library pytest testpaths to ["tests", "research/tests"] after examples move into tests/examples. Run both trees, including the 28 changed research test consumers, and report service-dependent skips separately. Keep each integrated pair executable. No new architecture may be improvised while implementing the ledger.

Required proofs: builder/direct equivalence; append-order/cancellation/failure behavior; independent per-run Bus state; session run/resume behavior through the same runtime as the CLI; old-record compatibility; installed example resources; language-analysis preservation in UI; isolated library package imports; headless session; mounted Electron/web behavior. Run the real import contracts on the transformed packages. Restore mapped building-block layers and indirect core-closure checks using concrete modules: primitive/runtime/storage leaves plus Context, Predicate and TopologyBuilder are core; helpers, replay/projections, conformance/test assertions and CLI retain their upward ordering. Mixed public facade packages do not become broad core groups, and indirect facade bypasses remain forbidden. Prove representative forbidden primitive-to-helper/CLI/conformance edges fail; config parsing alone is insufficient. Inventory counts cannot substitute for these checks.

The inventory accounts for all 25,827 baseline tracked paths, 32 new destinations (including four preserved-data copies), 61 cross-repository moves and zero destination collisions. All thirteen review items have concrete instructions, file owners and regression proofs in this edition and breakdown edition 5. The session contracts retain exhaustive nested coverage. The corrected public contracts restore old layer/closure protections in the new layout. Inventory validation and scoped re-review are static specification checks; actual transformed execution remains a required implementation gate.

The mounted hidden run preserves two baseline editor failures: `editor_centre` observes subscription-ready rereads beyond its exact count, and `editor_save` expects a write after finalisation to enter a linked continuation record (existing O-18 strict xfail). Both baseline and staged failure messages match exactly under the same hidden test environment. Preserve their assertions and raw exit codes; they are not passing gates or newly authorized behavioral fixes. Native desktop-focus checks remain explicitly skipped unless selected. Execution reports distinguish these outcomes from regression checks.

## 9. Document editions and ownership

The Architect's latest direction is copy-and-revise complete document editions. It supersedes the preceding updated-in-place exception while retaining its purpose: one current, coherent document with accepted findings incorporated. This edition, final-state-r5/, breakdown edition 5 and implementation-r5/ are current; older editions remain snapshots. The assessment README and planning index select the current edition. BLACKBOARD remains append-only chronology, not an alternative architecture specification.

Public explanations eventually belong in Substrate docs/architecture; product-specific explanation belongs in UI docs/architecture. This joint planning document does not become a public library dependency. It defines both the library and the real application using it, because they are being developed together while retaining the package boundary.

## 10. Exact selected file listing

Source, product and example files below. FILE-STATE.tsv enumerates the remaining tracked files, tests, documentation and historical data.

### substrate

```text
src/substrate/__init__.py
src/substrate/__main__.py
src/substrate/_support/__init__.py
src/substrate/_support/contracts.py
src/substrate/_support/encoding.py
src/substrate/_support/errors.py
src/substrate/_support/kinds.py
src/substrate/_support/limits.py
src/substrate/_support/names.py
src/substrate/bus.py
src/substrate/cli/__init__.py
src/substrate/cli/_common.py
src/substrate/cli/conformance.py
src/substrate/cli/inspect.py
src/substrate/cli/install.py
src/substrate/cli/interpreter.py
src/substrate/cli/narrate.py
src/substrate/cli/replay.py
src/substrate/cli/resume.py
src/substrate/cli/run.py
src/substrate/cli/stats.py
src/substrate/cli/tail.py
src/substrate/cli/validate.py
src/substrate/conformance/__init__.py
src/substrate/conformance/performance.py
src/substrate/conformance/record_checks.py
src/substrate/conformance/report.py
src/substrate/conformance/result.py
src/substrate/conformance/run_checks.py
src/substrate/evaluation/__init__.py
src/substrate/evaluation/assay_format.py
src/substrate/event.py
src/substrate/examples/README.md
src/substrate/examples/__init__.py
src/substrate/examples/adversarial_pair.py
src/substrate/examples/adversarial_pair/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/adversarial_pair/records/ci_mode.record/manifest.json
src/substrate/examples/best_of_n_verified.py
src/substrate/examples/ci_configurations.py
src/substrate/examples/code_evolution.py
src/substrate/examples/conversation/__init__.py
src/substrate/examples/conversation/engine.py
src/substrate/examples/conversation/instruments/__init__.py
src/substrate/examples/conversation/instruments/common_ground.py
src/substrate/examples/conversation/instruments/grader.py
src/substrate/examples/conversation/instruments/repair.py
src/substrate/examples/conversation/instruments/scoring.py
src/substrate/examples/conversation/score.py
src/substrate/examples/debate.py
src/substrate/examples/debate/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/debate/records/ci_mode.record/manifest.json
src/substrate/examples/fanout_review.py
src/substrate/examples/game_of_life.py
src/substrate/examples/game_of_life/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/game_of_life/records/ci_mode.record/manifest.json
src/substrate/examples/game_of_life_glider/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/game_of_life_glider/records/ci_mode.record/manifest.json
src/substrate/examples/intel_asymmetry.py
src/substrate/examples/intel_asymmetry/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/intel_asymmetry/records/ci_mode.record/manifest.json
src/substrate/examples/manifests/best_of_n_verified.bundle/bundle.toml
src/substrate/examples/manifests/best_of_n_verified.bundle/methodology.md
src/substrate/examples/manifests/best_of_n_verified.bundle/per-turn.md
src/substrate/examples/manifests/best_of_n_verified.bundle/style.md
src/substrate/examples/manifests/best_of_n_verified.manifest.toml
src/substrate/examples/manifests/code_review.bundle/bundle.toml
src/substrate/examples/manifests/code_review.bundle/methodology.md
src/substrate/examples/manifests/code_review.bundle/per-turn.md
src/substrate/examples/manifests/code_review.bundle/style.md
src/substrate/examples/manifests/code_review.manifest.toml
src/substrate/examples/manifests/research_sweep.bundle/bundle.toml
src/substrate/examples/manifests/research_sweep.bundle/methodology.md
src/substrate/examples/manifests/research_sweep.bundle/per-turn.md
src/substrate/examples/manifests/research_sweep.bundle/style.md
src/substrate/examples/manifests/research_sweep.manifest.toml
src/substrate/examples/natural_conversation.py
src/substrate/examples/natural_conversation/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/natural_conversation/records/ci_mode.record/manifest.json
src/substrate/examples/natural_conversation_bare/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/natural_conversation_bare/records/ci_mode.record/manifest.json
src/substrate/examples/pair_coding.py
src/substrate/examples/pair_coding/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/pair_coding/records/ci_mode.record/manifest.json
src/substrate/examples/prisoners_dilemma.py
src/substrate/examples/prisoners_dilemma/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/prisoners_dilemma/records/ci_mode.record/manifest.json
src/substrate/examples/recursive_decomposition.py
src/substrate/examples/recursive_decomposition/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/recursive_decomposition/records/ci_mode.record/manifest.json
src/substrate/examples/research_sweep.py
src/substrate/examples/spec_references/__init__.py
src/substrate/examples/spec_references/codesynth.py
src/substrate/examples/spec_references/ensemble.py
src/substrate/examples/spec_references/pipeline.py
src/substrate/examples/spec_references/walkthrough.py
src/substrate/examples/templates/best_of_n_verified.tmpl.md
src/substrate/examples/templates/code_review.tmpl.md
src/substrate/examples/templates/research_sweep.tmpl.md
src/substrate/examples/tool_loop/calculator.py
src/substrate/examples/tool_loop/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/tool_loop/records/ci_mode.record/manifest.json
src/substrate/installation/__init__.py
src/substrate/installation/home.py
src/substrate/models/__init__.py
src/substrate/models/command_line/__init__.py
src/substrate/models/command_line/responder.py
src/substrate/models/command_line/stream_parsers.py
src/substrate/models/deterministic_responder.py
src/substrate/models/ensemble_responder.py
src/substrate/models/model_call.py
src/substrate/models/model_capabilities.py
src/substrate/models/ollama/__init__.py
src/substrate/models/ollama/connection.py
src/substrate/models/ollama/introspection.py
src/substrate/models/ollama/responder.py
src/substrate/models/rate_limit.py
src/substrate/models/token_count.py
src/substrate/models/tokenizers/LICENSE
src/substrate/models/tokenizers/claude-tokenizer.json
src/substrate/predicate/__init__.py
src/substrate/predicate/definition.py
src/substrate/producer/__init__.py
src/substrate/producer/definition.py
src/substrate/producer/embedded.py
src/substrate/producer/failure.py
src/substrate/py.typed
src/substrate/record/__init__.py
src/substrate/record/blobstore.py
src/substrate/record/framing.py
src/substrate/record/inputs.py
src/substrate/record/live.py
src/substrate/record/locking.py
src/substrate/record/projections/__init__.py
src/substrate/record/projections/divergence.py
src/substrate/record/projections/graph.py
src/substrate/record/projections/narration.py
src/substrate/record/projections/provenance.py
src/substrate/record/projections/summary.py
src/substrate/record/read_model.py
src/substrate/record/record_reader.py
src/substrate/record/record_writer.py
src/substrate/record/replay.py
src/substrate/record/sidecar.py
src/substrate/route.py
src/substrate/runtime/__init__.py
src/substrate/runtime/execution.py
src/substrate/runtime/external_event.py
src/substrate/runtime/lifecycle_events.py
src/substrate/runtime/payload_resolution.py
src/substrate/runtime/producer_input.py
src/substrate/runtime/producer_supervisor.py
src/substrate/runtime/run_finalisation.py
src/substrate/runtime/run_manifest.py
src/substrate/runtime/run_result.py
src/substrate/runtime/run_start.py
src/substrate/runtime/run_terminator.py
src/substrate/runtime/subscription_index.py
src/substrate/runtime/trigger_firing.py
src/substrate/termination/__init__.py
src/substrate/termination/policy.py
src/substrate/termination/recipes.py
src/substrate/testing_support/__init__.py
src/substrate/testing_support/assertions.py
src/substrate/testing_support/background_task_start.py
src/substrate/testing_support/calculator.py
src/substrate/testing_support/claude_harness_lines.py
src/substrate/testing_support/claude_token_texts.py
src/substrate/testing_support/exception_repr_sites.py
src/substrate/testing_support/harness_stream_replay.py
src/substrate/testing_support/harness_streams/claude.jsonl
src/substrate/testing_support/harness_streams/codex-tools-off.jsonl
src/substrate/testing_support/harness_streams/codex.jsonl
src/substrate/testing_support/harness_streams/cursor.jsonl
src/substrate/testing_support/responders.py
src/substrate/testing_support/runtime_faults.py
src/substrate/testing_support/time_budget.py
src/substrate/testing_support/tool_argument_tables.py
src/substrate/testing_support/tool_arguments.py
src/substrate/tools/__init__.py
src/substrate/tools/background_tasks.py
src/substrate/tools/file_tools.py
src/substrate/tools/image_tools.py
src/substrate/tools/record_tools.py
src/substrate/tools/shell_tool.py
src/substrate/tools/suite.py
src/substrate/tools/tool.py
src/substrate/tools/tool_arguments.py
src/substrate/tools/web_tools.py
src/substrate/topologies/__init__.py
src/substrate/topologies/best_of_n/__init__.py
src/substrate/topologies/best_of_n/contracts.py
src/substrate/topologies/code_review/__init__.py
src/substrate/topologies/code_review/ci_configuration.py
src/substrate/topologies/code_review/records/ci_mode.record/events-000001.open.jsonl
src/substrate/topologies/code_review/records/ci_mode.record/manifest.json
src/substrate/topologies/coding_flow/__init__.py
src/substrate/topologies/coding_flow/gate.py
src/substrate/topologies/coding_flow/task.py
src/substrate/topologies/tool_loop/__init__.py
src/substrate/topologies/tool_loop/events.py
src/substrate/topologies/tool_loop/model_step.py
src/substrate/topologies/tool_loop/tool_runner.py
src/substrate/topologies/tool_loop/topology.py
src/substrate/topology/__init__.py
src/substrate/topology/builder.py
src/substrate/topology/definition.py
src/substrate/topology/join.py
src/substrate/topology/registration.py
src/substrate/trigger/__init__.py
src/substrate/trigger/context.py
src/substrate/trigger/definition.py
src/substrate/view/__init__.py
src/substrate/view/definition.py
src/substrate/view/standard.py
```

### substrate-ui

```text
.coveragerc
.dependency-cruiser-known-violations.json
.dependency-cruiser.cjs
.git-blame-ignore-revs
.githooks/README.md
.githooks/pre-commit
.githooks/pre-merge-commit
.gitignore
.gitleaks.toml
.importlinter
.jscpd.json
.nycrc.json
.pre-commit-config.yaml
.prettierignore
.prettierrc.json
.python-version
BLACKBOARD.md
CLAUDE.md
KIT_DIARY.md
LICENSE
README.md
RUNBOOK-2026-12-04-project-r11.md
WORKING_AGREEMENT.md
audit-ci.jsonc
build/entitlements.mac.plist
build/icon-1024.png
build/icon.icns
command_line/__init__.py
command_line/__main__.py
command_line/builder.py
command_line/bundle.py
command_line/chat.py
command_line/chat_stream.py
command_line/configuration.py
command_line/console.py
command_line/daemon.py
command_line/daemon_client.py
command_line/handoff.py
command_line/language.py
command_line/session.py
daemon/__init__.py
daemon/app_state.py
daemon/drivers/__init__.py
daemon/drivers/login.py
daemon/drivers/routes.py
daemon/exchange.py
daemon/handler.py
daemon/listeners.py
daemon/paths.py
daemon/process.py
daemon/runs/__init__.py
daemon/runs/routes_records.py
daemon/runs/routes_topology.py
daemon/sessions/__init__.py
daemon/sessions/language.py
daemon/sessions/lifecycle.py
daemon/sessions/routes_agent.py
daemon/sessions/routes_catalog.py
daemon/sessions/routes_edit.py
daemon/sessions/routes_end.py
daemon/sessions/routes_events.py
daemon/sessions/routes_open.py
daemon/sessions/routes_turn.py
daemon/sessions/routes_work.py
daemon/text_forms.py
daemon/trace.py
daemon/waits.py
daemon/workspace/__init__.py
daemon/workspace/git.py
daemon/workspace/listing.py
daemon/workspace/read.py
daemon/workspace/routes_read.py
daemon/workspace/routes_search.py
daemon/workspace/routes_write.py
daemon/workspace/search.py
demo_topologies.py
electron-builder.config.js
electron/identity.json
electron/main.ts
electron/main/__tests__/build_commits.spec.ts
electron/main/__tests__/invariants.spec.ts
electron/main/__tests__/invariants_s1.spec.ts
electron/main/__tests__/invariants_s10.spec.ts
electron/main/__tests__/invariants_s11.spec.ts
electron/main/__tests__/invariants_server_pairing.spec.ts
electron/main/__tests__/invariants_support.ts
electron/main/__tests__/invariants_t3.spec.ts
electron/main/__tests__/invariants_t4.spec.ts
electron/main/__tests__/invariants_timing.spec.ts
electron/main/__tests__/sender_check.spec.ts
electron/main/__tests__/service_write_mode.spec.ts
electron/main/__tests__/tsconfig.json
electron/main/application.ts
electron/main/build_commits.ts
electron/main/channels/native_channels.ts
electron/main/channels/sender.ts
electron/main/daemon_process.ts
electron/main/daemon_readiness.ts
electron/main/deep_links.ts
electron/main/dialogs.ts
electron/main/hosts/held_requests.ts
electron/main/hosts/host_process.ts
electron/main/hosts/host_supervisor.ts
electron/main/hosts/restart_budget.ts
electron/main/hosts/service_host.ts
electron/main/hosts/window_hosts.ts
electron/main/install_identity.ts
electron/main/invariants/checked_record.ts
electron/main/invariants/checker.ts
electron/main/invariants/pane_rules.ts
electron/main/invariants/progress_watchdog.ts
electron/main/invariants/server_pairing.ts
electron/main/invariants/timing_rules.ts
electron/main/log_file.ts
electron/main/login_path.ts
electron/main/menu.ts
electron/main/ports/link_posting.ts
electron/main/ports/link_table.ts
electron/main/quit.ts
electron/main/sender_check.ts
electron/main/trace/faults.ts
electron/main/trace/previous_boot.ts
electron/main/trace/server_record_follower.ts
electron/main/trace/trace.ts
electron/main/trace/trace_files.ts
electron/main/trace/vocabulary_spellings.ts
electron/main/windows/create_window.ts
electron/main/windows/navigation_policy.ts
electron/main/windows/renderer_recovery.ts
electron/main/windows/window_table.ts
electron/menu_commands.ts
electron/preload.ts
electron/service_host/daemon_forms.ts
electron/service_host/files.ts
electron/service_host/git.ts
electron/service_host/listing.ts
electron/service_host/main.ts
electron/service_host/py_regex.ts
electron/service_host/search.ts
electron/service_host/search_worker.ts
electron/service_host/write.ts
electron/signals.gen.ts
electron/tsconfig.json
electron/window_host/main.ts
electron/window_host/requests.ts
eslint-suppressions.json
eslint.config.mjs
gen_demo_records.py
gitleaks-baseline.json
handoffs/handoff-2026-11-11.md
harness/daemon_requests_rig.ts
harness/file_service_parity.ts
harness/fixtures/code/README-substrate-ui.md
harness/fixtures/code/README.md
harness/fixtures/code/Strings.java
harness/fixtures/code/adler32.c
harness/fixtures/code/aws4.js
harness/fixtures/code/bytes.ts
harness/fixtures/code/ci.yml
harness/fixtures/code/fetch-python-runtime.sh
harness/fixtures/code/memchr.rs
harness/fixtures/code/models.py
harness/fixtures/code/package.json
harness/fixtures/code/pyproject.toml
harness/fixtures/code/reveal.html
harness/fixtures/code/strings.go
harness/fixtures/code/tools.py
harness/fixtures/electron_main/fake_daemon.ts
harness/fixtures/electron_main/other_origin.ts
harness/fixtures/golden_master/records/scripted-session/record/events-000001.open.jsonl
harness/fixtures/golden_master/records/scripted-session/record/manifest.json
harness/fixtures/golden_master/records/scripted-session/session.json
harness/fixtures/golden_master/records/shape-new/record/events-000001.open.jsonl
harness/fixtures/golden_master/records/shape-new/record/manifest.json
harness/fixtures/golden_master/records/shape-new/session.json
harness/fixtures/golden_master/records/shape-old/record/events-000001.open.jsonl
harness/fixtures/golden_master/records/shape-old/record/manifest.json
harness/fixtures/golden_master/records/shape-old/session.json
harness/fixtures/golden_master/scripted-session.json
harness/fixtures/golden_master/shape-new.json
harness/fixtures/golden_master/shape-old.json
harness/fixtures/markdown/runbook.md
harness/fixtures/window_trace/scripted_session.json
harness/flows/attach_existing.ts
harness/flows/bundle_picked.ts
harness/flows/chat_one_turn.ts
harness/flows/cold_boot.ts
harness/flows/command_line_discovery.ts
harness/flows/command_line_version_picker.ts
harness/flows/driver_choice.ts
harness/flows/electron_deeplink.ts
harness/flows/electron_menu.ts
harness/flows/electron_smoke.ts
harness/flows/flow.ts
harness/flows/flow_report.ts
harness/flows/node_substrate_client.ts
harness/flows/refused_open.ts
harness/flows/refused_turn.ts
harness/flows/test_server.ts
harness/flows/tool_coverage_flow.ts
harness/gate_index.ts
harness/gates/electron_main/main_import_clean.ts
harness/gates/electron_main/menu_commands_agree.ts
harness/gates/electron_main/navigation_filter_and_content_policy.ts
harness/gates/electron_main/startup_health_probe.ts
harness/gates/hosts/close_and_cancel_pane.ts
harness/gates/hosts/close_and_cancel_window.ts
harness/gates/hosts/held_request_rig.ts
harness/gates/hosts/language_request_reading.ts
harness/golden_master.ts
harness/library/app_environment.spec.ts
harness/library/app_environment.ts
harness/library/binding.ts
harness/library/code_fixture_workspace.ts
harness/library/committed_records.ts
harness/library/daemon_client.ts
harness/library/daemon_relay.ts
harness/library/daemon_relay_contract.ts
harness/library/editor_load_exercise.ts
harness/library/editor_load_families.ts
harness/library/editor_reading.ts
harness/library/fold_frame_profile.spec.ts
harness/library/frame_sampler.ts
harness/library/gate_runner.ts
harness/library/http_framing.ts
harness/library/hung_route_relay.spec.ts
harness/library/language_record_sizing.ts
harness/library/launch.spec.ts
harness/library/launch.ts
harness/library/long_pane_views.ts
harness/library/long_record_build.ts
harness/library/long_session_fixture.ts
harness/library/main_process_driving.ts
harness/library/pane_count_sweep.ts
harness/library/pane_driving.ts
harness/library/person_state.spec.ts
harness/library/person_state.ts
harness/library/planted_host.ts
harness/library/process_lookup.ts
harness/library/product_imports.json
harness/library/record_reading.ts
harness/library/request_tracker.ts
harness/library/request_tracker_page_script.ts
harness/library/run_folder.ts
harness/library/scratch_folders.ts
harness/library/scratch_repository.ts
harness/library/scripted_cli_fixture.ts
harness/library/service_host_route_checks.ts
harness/library/statistics.ts
harness/library/step_verdicts.ts
harness/library/streaming_sessions.ts
harness/library/trace_reading.spec.ts
harness/library/trace_reading.ts
harness/library/transcript_reveal.ts
harness/library/window_reading.ts
harness/measurements/baseline_long_record_open.ts
harness/measurements/baseline_quit_run.ts
harness/measurements/baseline_settings.ts
harness/measurements/connection_baselines.ts
harness/measurements/editor_colours_seen.ts
harness/measurements/editor_open_frames.ts
harness/measurements/measure_window.ts
harness/measurements/pool_table.ts
harness/measurements/quit_key_latency.ts
harness/measurements/replay_memory.ts
harness/observation/observe.py
harness/observation/scene.py
harness/observation/scene_list.py
harness/observation/scene_report.py
harness/observation/scenes_agent.py
harness/observation/scenes_attachments.py
harness/observation/scenes_fields.py
harness/observation/scenes_records.py
harness/observation/scenes_refusals.py
harness/observation/scenes_runs.py
harness/observation/scenes_session.py
harness/observation/scenes_shutdown.py
harness/observation/scenes_work.py
harness/observation/shared_store.py
harness/observation/shared_store_launch.py
harness/observation/stable_names.py
harness/pixel/colour_difference.ts
harness/pixel/editor_anchor_reading.ts
harness/pixel/editor_screens.ts
harness/pixel/png.ts
harness/pixel/screen_capture.ts
harness/pixel/screen_comparison.ts
harness/pixel/screenshot_colours.ts
harness/pixel/volatile_text.ts
harness/pool_lanes.ts
harness/probes/choose_folder_live.ts
harness/probes/edit_menu.ts
harness/probes/editor_vim_mode.ts
harness/request_deadlines.ts
harness/request_deadlines_port_scenes.ts
harness/run_flows.ts
harness/run_gates.ts
harness/search_worker_pool.ts
harness/search_worker_stall.ts
harness/service_host_thread.ts
harness/shakeout/action_signals.ts
harness/shakeout/activity_clock.ts
harness/shakeout/app_view_delegate_lane.ts
harness/shakeout/assay_page.ts
harness/shakeout/attachments_by_reference_live.ts
harness/shakeout/both_session_shapes.ts
harness/shakeout/choose_folder_starts_session.ts
harness/shakeout/cli_login_signals.ts
harness/shakeout/close_and_cancel.ts
harness/shakeout/collapse_follows_bottom.ts
harness/shakeout/connection_budget.ts
harness/shakeout/controls_load.ts
harness/shakeout/controls_load_bars.ts
harness/shakeout/controls_load_pages.ts
harness/shakeout/controls_mid_session.ts
harness/shakeout/copy_key.ts
harness/shakeout/csp_holds.ts
harness/shakeout/daemon_events_probe.ts
harness/shakeout/daemon_fetch_probe.ts
harness/shakeout/damaged_record.ts
harness/shakeout/delegate_pane.ts
harness/shakeout/dialogs.ts
harness/shakeout/drawing_thread_free.ts
harness/shakeout/drawing_thread_free_pool.ts
harness/shakeout/drawing_thread_free_rig.ts
harness/shakeout/drawing_thread_free_views.ts
harness/shakeout/driver_chip_on_resume.ts
harness/shakeout/editor_any_size.ts
harness/shakeout/editor_base_colours.ts
harness/shakeout/editor_bytes.ts
harness/shakeout/editor_centre.ts
harness/shakeout/editor_changes_unsaved.ts
harness/shakeout/editor_chips.ts
harness/shakeout/editor_context_menu.ts
harness/shakeout/editor_context_menu_escape.ts
harness/shakeout/editor_dots.ts
harness/shakeout/editor_dots_repositories.ts
harness/shakeout/editor_drag_chips.ts
harness/shakeout/editor_edit_any_file.ts
harness/shakeout/editor_editing.ts
harness/shakeout/editor_encodings.ts
harness/shakeout/editor_escape_interrupt.ts
harness/shakeout/editor_find.ts
harness/shakeout/editor_find_and_close.ts
harness/shakeout/editor_focus_switches.ts
harness/shakeout/editor_folds.ts
harness/shakeout/editor_follow.ts
harness/shakeout/editor_follow_per_pane.ts
harness/shakeout/editor_ground.ts
harness/shakeout/editor_groups.ts
harness/shakeout/editor_highlight.ts
harness/shakeout/editor_highlight_seen.ts
harness/shakeout/editor_history.ts
harness/shakeout/editor_inspector.ts
harness/shakeout/editor_inspector_caret_scene.ts
harness/shakeout/editor_keys.ts
harness/shakeout/editor_layout.ts
harness/shakeout/editor_left_tabs.ts
harness/shakeout/editor_markdown_links.ts
harness/shakeout/editor_meta_pane.ts
harness/shakeout/editor_one_session_two_panes.ts
harness/shakeout/editor_open_speed.ts
harness/shakeout/editor_quick_open.ts
harness/shakeout/editor_resize.ts
harness/shakeout/editor_save.ts
harness/shakeout/editor_save_on_send.ts
harness/shakeout/editor_search.ts
harness/shakeout/editor_search_query_scene.ts
harness/shakeout/editor_selection_chips.ts
harness/shakeout/editor_selection_matches.ts
harness/shakeout/editor_status.ts
harness/shakeout/editor_tree.ts
harness/shakeout/editor_tree_find.ts
harness/shakeout/editor_two_panes.ts
harness/shakeout/editor_type_digits.ts
harness/shakeout/editor_undo.ts
harness/shakeout/editor_unsaved_per_pane.ts
harness/shakeout/editor_view.ts
harness/shakeout/electron_security.ts
harness/shakeout/escape_interrupts_queued.ts
harness/shakeout/escape_order.ts
harness/shakeout/fan_out_timeline.ts
harness/shakeout/fanout_and_polls.ts
harness/shakeout/fanout_and_polls_scene.ts
harness/shakeout/fault_signals.ts
harness/shakeout/find_counts_transcript.ts
harness/shakeout/first_run_footer.ts
harness/shakeout/fixtures/assays/coding-fixture.jsonl
harness/shakeout/fixtures/assays/coding-fixture.meta.json
harness/shakeout/fixtures/write_session_shapes.py
harness/shakeout/fold_frame_profile.ts
harness/shakeout/four_windows_load.ts
harness/shakeout/four_windows_load_boot.ts
harness/shakeout/four_windows_report.ts
harness/shakeout/git_workspace_label.ts
harness/shakeout/graph_model_lane_on_resume.ts
harness/shakeout/handoff_live.ts
harness/shakeout/health_nav_characterization.ts
harness/shakeout/hidden_window.ts
harness/shakeout/host_isolation_trace.ts
harness/shakeout/image_chip_claude.ts
harness/shakeout/input_bar.ts
harness/shakeout/invariant_signals.ts
harness/shakeout/key_signals.ts
harness/shakeout/language_bar_line.ts
harness/shakeout/language_lens_bars.ts
harness/shakeout/language_lens_turns.ts
harness/shakeout/language_lens_views.ts
harness/shakeout/language_load.ts
harness/shakeout/language_load_switch_checks.ts
harness/shakeout/language_rule_ellipsis.ts
harness/shakeout/late_answer.ts
harness/shakeout/left_folds_parent.ts
harness/shakeout/left_folds_workspace.ts
harness/shakeout/length_tone_rows.ts
harness/shakeout/lens_signals.ts
harness/shakeout/lifecycle_gates.ts
harness/shakeout/long_session_open.ts
harness/shakeout/main_free.ts
harness/shakeout/main_free_probes.ts
harness/shakeout/main_signals.ts
harness/shakeout/menu_commands.ts
harness/shakeout/message_refused_order.ts
harness/shakeout/meta_inspector_io_scene.ts
harness/shakeout/missing_workspace_named.ts
harness/shakeout/model_chip_indicator.ts
harness/shakeout/model_down_drills.ts
harness/shakeout/model_half_starts_session.ts
harness/shakeout/multiple_pane_steps.ts
harness/shakeout/naming_sessions.ts
harness/shakeout/narrow_text.ts
harness/shakeout/new_window.ts
harness/shakeout/no_default_model.ts
harness/shakeout/one_top_bar.ts
harness/shakeout/packaged_app_smoke.ts
harness/shakeout/page_signals.ts
harness/shakeout/pane_grid.ts
harness/shakeout/pane_signals.ts
harness/shakeout/pool_occupancy.ts
harness/shakeout/prompt_after_change.py
harness/shakeout/record_open_signals.ts
harness/shakeout/records_box_width.ts
harness/shakeout/records_keys.ts
harness/shakeout/records_workspace_box.ts
harness/shakeout/renderer_crash_recovery.ts
harness/shakeout/reply_code_blocks.ts
harness/shakeout/reply_code_claude.ts
harness/shakeout/reply_interleave.ts
harness/shakeout/request_rows.ts
harness/shakeout/resume_after_two_ends.ts
harness/shakeout/resume_ended_session.ts
harness/shakeout/reveal_keys.ts
harness/shakeout/reveal_timing.ts
harness/shakeout/run_panes.ts
harness/shakeout/sent_message_chips.ts
harness/shakeout/session_action_signals.ts
harness/shakeout/session_hunks.ts
harness/shakeout/session_prompt_once_across_restart.ts
harness/shakeout/session_start_line.ts
harness/shakeout/side_graph_scroll.ts
harness/shakeout/signin_card.ts
harness/shakeout/signin_load.ts
harness/shakeout/signin_load_scene.ts
harness/shakeout/slash_choice_keys.ts
harness/shakeout/slash_inline_hint.ts
harness/shakeout/slash_menu.ts
harness/shakeout/slash_router.ts
harness/shakeout/slash_tab_complete.ts
harness/shakeout/split_returns_to_panes.ts
harness/shakeout/stream_follows_bottom.ts
harness/shakeout/stream_panes.ts
harness/shakeout/stream_reconnect.ts
harness/shakeout/stream_resume_controller.ts
harness/shakeout/stream_resume_daemon.ts
harness/shakeout/structure_lists_producers.ts
harness/shakeout/studio_page.ts
harness/shakeout/tasks_gate.ts
harness/shakeout/terminal_type.ts
harness/shakeout/think_level.ts
harness/shakeout/tool_delegate_many.ts
harness/shakeout/tool_output_claude.ts
harness/shakeout/tool_output_formatted.ts
harness/shakeout/tool_output_raw.ts
harness/shakeout/tool_output_session.ts
harness/shakeout/tool_output_text.ts
harness/shakeout/tool_output_toggle.ts
harness/shakeout/tool_summary_lines.ts
harness/shakeout/tools_index.ts
harness/shakeout/topologies_live.ts
harness/shakeout/trace_files.ts
harness/shakeout/trace_inherit.ts
harness/shakeout/trace_reader.ts
harness/shakeout/transcript_follow.ts
harness/shakeout/transcript_root_kept.ts
harness/shakeout/transcript_spacing.ts
harness/shakeout/turn_ack_after_attach.ts
harness/shakeout/turn_attachments_signals.ts
harness/shakeout/two_installs.ts
harness/shakeout/type_metrics.ts
harness/shakeout/view_signals.ts
harness/shakeout/window_boot_measure.ts
harness/shakeout/window_host_isolation.ts
harness/shakeout/window_trace_characterization.ts
harness/shakeout/workspace_card.ts
harness/shakeout/workspace_files_signals.ts
harness/shakeout/write_rate.ts
harness/shakeout/write_rate_report.ts
harness/shakeout/write_rate_setup.ts
harness/shakeout/ws_column_opens_down.ts
harness/shakeout/ws_input_caret.ts
harness/startup_timing.ts
harness/test_server_address.ts
harness/tsconfig.json
harness/vm_smoke.ts
harness/window_host_connection_reuse.ts
harness/window_host_parsing_and_paths.ts
harness/window_host_requests.ts
knip.jsonc
launch/README.md
launch/__init__.py
launch/builders.py
launch/catalog.py
launch/manifests/daily.manifest.toml
launch/manifests/pair_coding.bundle/bundle.toml
launch/manifests/pair_coding.bundle/methodology.md
launch/manifests/pair_coding.bundle/per-turn.md
launch/manifests/pair_coding.bundle/style.md
launch/manifests/pair_coding.manifest.toml
launch/one_shot_runs.py
launch/pair_coding.py
mypy.ini
package-lock.json
package.json
pyproject.toml
pytest.ini
ruff.toml
scripts/abbreviations.json
scripts/add_spdx_headers.py
scripts/assay_length_drift.py
scripts/assay_length_drift_report.py
scripts/baselines/entries.py
scripts/baselines/entries/.gitkeep
scripts/baselines/entries/electron-main-M19.json
scripts/baselines/entries/harness-F17.json
scripts/baselines/file_size.json
scripts/baselines/names.json
scripts/baselines/private_imports.json
scripts/build_syllables_cmudict.py
scripts/check_code_unchanged.py
scripts/check_complexity.py
scripts/check_dead_code.py
scripts/check_file_size.py
scripts/check_gate_index.py
scripts/check_layer_plan_rows.py
scripts/check_names.py
scripts/check_private_imports.py
scripts/check_server_refs.py
scripts/check_shape.py
scripts/check_vocabulary_parity.ts
scripts/complexity_baseline.json
scripts/dead_code_baseline.json
scripts/fetch-python-runtime.sh
scripts/fold_entries.py
scripts/gen_ci_records.py
scripts/gen_kinds.py
scripts/gen_parked_session_record.py
scripts/gen_signals.py
scripts/install-local-substrate.sh
scripts/language_crosscheck_textstat.py
scripts/language_drift_table.py
scripts/language_window_minimums.py
scripts/make_icon.py
scripts/mutate_changed.sh
scripts/read_trace.py
scripts/relaunch.sh
scripts/release.sh
scripts/render_design_frames.ts
scripts/run_best_of_n_verified.py
scripts/run_fanout_review.py
scripts/run_research_sweep.py
scripts/smallest_test_set.ts
scripts/source_files.py
scripts/sync-kernel.sh
scripts/tsconfig.json
server.py
session_errors.py
setup.cfg
signals_gen.py
stryker.config.json
substrate_boundary.py
tools/globalthis_allowed.txt
topologies/__init__.py
topologies/session/__init__.py
topologies/session/background_work.py
topologies/session/bundles/__init__.py
topologies/session/bundles/bundles.py
topologies/session/bundles/guidance_level.py
topologies/session/bundles/shipped/harness/bundle.toml
topologies/session/bundles/shipped/harness/methodology.md
topologies/session/bundles/shipped/harness/per-turn.md
topologies/session/bundles/shipped/harness/style.md
topologies/session/bundles/shipped/standard-low/bundle.toml
topologies/session/bundles/shipped/standard-low/methodology.md
topologies/session/bundles/shipped/standard-low/per-turn.md
topologies/session/bundles/shipped/standard-low/style.md
topologies/session/bundles/shipped/standard-medium/bundle.toml
topologies/session/bundles/shipped/standard-medium/methodology.md
topologies/session/bundles/shipped/standard-medium/per-turn.md
topologies/session/bundles/shipped/standard-medium/style.md
topologies/session/bundles/shipped/standard/bundle.toml
topologies/session/bundles/shipped/standard/methodology.md
topologies/session/bundles/shipped/standard/per-turn.md
topologies/session/bundles/shipped/standard/style.md
topologies/session/bundles/template.py
topologies/session/bundles/templates/config.toml
topologies/session/bundles/templates/default.tmpl.md
topologies/session/bundles/templates/pair_coding.tmpl.md
topologies/session/bundles/templates/writing.tmpl.md
topologies/session/bus.py
topologies/session/config.py
topologies/session/definition.py
topologies/session/delegation/__init__.py
topologies/session/delegation/child_session.py
topologies/session/delegation/delegate_tool.py
topologies/session/driver_stream.py
topologies/session/drivers/__init__.py
topologies/session/drivers/cli_catalog.py
topologies/session/drivers/cli_versions.py
topologies/session/drivers/context_window.py
topologies/session/drivers/model_class.py
topologies/session/drivers/ollama_probe.py
topologies/session/drivers/responders.py
topologies/session/drivers/roster.py
topologies/session/ending_message.py
topologies/session/events.py
topologies/session/inputs/__init__.py
topologies/session/inputs/append.py
topologies/session/inputs/attachments.py
topologies/session/inputs/cancel_wait.py
topologies/session/inputs/interrupt.py
topologies/session/language/__init__.py
topologies/session/language/analysis/__init__.py
topologies/session/language/analysis/catalog/__init__.py
topologies/session/language/analysis/catalog/form.py
topologies/session/language/analysis/catalog/lexicon.py
topologies/session/language/analysis/catalog/measure.py
topologies/session/language/analysis/catalog/relation.py
topologies/session/language/analysis/drift.py
topologies/session/language/analysis/lexicon.py
topologies/session/language/analysis/lexicons/amplifiers_alshaar_2017.toml
topologies/session/language/analysis/lexicons/boosters_hyland_2005.toml
topologies/session/language/analysis/lexicons/contractions.toml
topologies/session/language/analysis/lexicons/hedges_hyland_2005.toml
topologies/session/language/analysis/lexicons/hedges_ulinski_2019.toml
topologies/session/language/analysis/lexicons/kobak_style_2024.toml
topologies/session/language/analysis/lexicons/kobak_style_2024_rare.toml
topologies/session/language/analysis/lexicons/licences/kobak-llm-excess-vocab-MIT.txt
topologies/session/language/analysis/lexicons/liwc2007.toml
topologies/session/language/analysis/lexicons/padding.toml
topologies/session/language/analysis/lexicons/syllables_cmudict.tsv.gz
topologies/session/language/analysis/measures.py
topologies/session/language/analysis/profile.py
topologies/session/language/analysis/relation.py
topologies/session/language/analysis/text.py
topologies/session/language/child_process.py
topologies/session/language/lines.py
topologies/session/language/producer.py
topologies/session/language/settings.py
topologies/session/language/view.py
topologies/session/language/views_cache.py
topologies/session/lifecycle.py
topologies/session/mcp_channel.py
topologies/session/model_step.py
topologies/session/names.py
topologies/session/opening/__init__.py
topologies/session/opening/claude_code_transcript.py
topologies/session/opening/from_manifest.py
topologies/session/opening/run_starters.py
topologies/session/opening/tool_set.py
topologies/session/predicates.py
topologies/session/producers.py
topologies/session/prompts/__init__.py
topologies/session/prompts/baseline.py
topologies/session/prompts/continued_session.py
topologies/session/prompts/fragments.py
topologies/session/prompts/history_window.py
topologies/session/prompts/interrupt_fragment.py
topologies/session/prompts/model_prompt.py
topologies/session/prompts/notices.py
topologies/session/prompts/role_prompts/default-small.md
topologies/session/prompts/role_prompts/default.md
topologies/session/prompts/role_prompts/explainer.md
topologies/session/prompts/role_prompts/planner.md
topologies/session/prompts/role_prompts/reviewer.md
topologies/session/prompts/role_prompts/tester.md
topologies/session/prompts/roles.py
topologies/session/prompts/session_prompt_producer.py
topologies/session/records/__init__.py
topologies/session/records/catalog.py
topologies/session/records/context_slice.py
topologies/session/records/damage.py
topologies/session/records/handoff_measure.py
topologies/session/records/record_tail.py
topologies/session/records/session_record.py
topologies/session/records/views.py
topologies/session/registry/__init__.py
topologies/session/registry/catalog.py
topologies/session/registry/end_callbacks.py
topologies/session/registry/manifest.py
topologies/session/registry/manifest_edits.py
topologies/session/registry/manifest_file.py
topologies/session/registry/name_index.py
topologies/session/registry/record_status.py
topologies/session/registry/status_buckets.py
topologies/session/run_report.py
topologies/session/runs/__init__.py
topologies/session/runs/parent_links.py
topologies/session/runs/run_record.py
topologies/session/runs/run_sequence.py
topologies/session/service.py
topologies/session/session_ending.py
topologies/session/session_removal.py
topologies/session/session_runs/__init__.py
topologies/session/session_runs/build.py
topologies/session/session_runs/review.py
topologies/session/session_runs/review_styles/README.md
topologies/session/session_runs/review_styles/defects.md
topologies/session/session_runs/review_styles/design.md
topologies/session/session_runs/review_styles/security.md
topologies/session/session_runs/run_table.py
topologies/session/session_runs/run_tool.py
topologies/session/shipped_skills/dellm-small/SKILL.md
topologies/session/shipped_skills/dellm/SKILL.md
topologies/session/skills.py
topologies/session/state_folders.py
topologies/session/stopping.py
topologies/session/termination.py
topologies/session/tools/__init__.py
topologies/session/tools/listings.py
topologies/session/tools/run_topology.py
topologies/session/trigger_inputs.py
topologies/session/triggers.py
topologies/session/turn_state.py
topologies/session/turns/__init__.py
topologies/session/turns/dispatcher.py
topologies/session/turns/handles.py
topologies/session/turns/queue.py
topologies/session/turns/threads.py
topologies/session/views.py
topologies/session/vocabulary/__init__.py
topologies/session/vocabulary/controls.py
topologies/session/vocabulary/kinds.py
topologies/session/vocabulary/prompt_sources.py
topologies/session/vocabulary/refusals.py
topologies/session/workspace/__init__.py
topologies/session/workspace/folder.py
topologies/session/workspace/git_rules.py
topologies/session/workspace/recent_workspaces.py
tsconfig.json
uv.lock
vite.config.ts
vulture_whitelist.py
web/app/App.tsx
web/app/__tests__/app_inputs.spec.ts
web/app/__tests__/save_refusal.spec.ts
web/app/derive/app_inputs.ts
web/app/editor/buffers.ts
web/app/editor/centre/use_save.ts
web/app/editor/save_for_send.ts
web/app/editor/save_refusal.ts
web/app/state/chrome.ts
web/app/state/panes.ts
web/app/state/picker.ts
web/app/state/shell.ts
web/app/state/stream.ts
web/controller/__tests__/assay_loads.spec.ts
web/controller/__tests__/attach_clears_tasks.spec.ts
web/controller/__tests__/batch_fold.spec.ts
web/controller/__tests__/before_turn.spec.ts
web/controller/__tests__/client_error.spec.ts
web/controller/__tests__/echo_identity.spec.ts
web/controller/__tests__/end_refused.spec.ts
web/controller/__tests__/envelope_append.spec.ts
web/controller/__tests__/fold_cost_flat.spec.ts
web/controller/__tests__/folder_listing.spec.ts
web/controller/__tests__/harness_tool_rows.spec.ts
web/controller/__tests__/language_fetch_order.spec.ts
web/controller/__tests__/local_seq.spec.ts
web/controller/__tests__/model_error.spec.ts
web/controller/__tests__/one_poll_in_flight.spec.ts
web/controller/__tests__/one_writer.spec.ts
web/controller/__tests__/reattach.spec.ts
web/controller/__tests__/reply_fragments.spec.ts
web/controller/__tests__/reply_interleave.spec.ts
web/controller/__tests__/reset_run.spec.ts
web/controller/__tests__/sdd_send_loss.spec.ts
web/controller/__tests__/send_order.spec.ts
web/controller/__tests__/signal_cap.spec.ts
web/controller/__tests__/think_switch.spec.ts
web/controller/__tests__/tool_output_mode.spec.ts
web/controller/__tests__/turn_state.spec.ts
web/controller/__tests__/workspace_change_count.spec.ts
web/controller/attach.ts
web/controller/binding/pane_registry.ts
web/controller/catalog/catalog.ts
web/controller/catalog/catalog_wire.ts
web/controller/index.ts
web/controller/input/folder_listing.ts
web/controller/input/input.ts
web/controller/input/manifest_edit.ts
web/controller/input/slash_commands.ts
web/controller/pane_view.ts
web/controller/projections/kernel_projections.ts
web/controller/projections/projection_types.ts
web/controller/record_view/frame_batch.ts
web/controller/record_view/model_error_summary.ts
web/controller/record_view/notice_rows.ts
web/controller/record_view/record_follower.ts
web/controller/record_view/record_types.ts
web/controller/record_view/record_view.ts
web/controller/record_view/row_table.ts
web/controller/record_view/tool_rows.ts
web/controller/record_view/turn_rows.ts
web/controller/run_controller.ts
web/controller/run_record/run_listing.ts
web/controller/run_record/run_record_types.ts
web/controller/run_record/session_form.ts
web/controller/run_record/session_lifecycle.ts
web/controller/stream_fold.ts
web/display_settings/tool_output_mode.ts
web/display_settings/tool_view.ts
web/editor/BytesView.tsx
web/editor/EditFollow.tsx
web/editor/EditorArea.tsx
web/editor/EditorCentre.tsx
web/editor/FileTree.tsx
web/editor/Inspector.tsx
web/editor/InspectorFind.tsx
web/editor/InspectorSection.tsx
web/editor/LinesView.tsx
web/editor/MarkdownView.tsx
web/editor/OpenAndActivityTabs.tsx
web/editor/QuickOpen.tsx
web/editor/StatusLine.tsx
web/editor/Tab.tsx
web/editor/WorkspaceSearch.tsx
web/editor/__tests__/bytes_rows.spec.ts
web/editor/__tests__/column_sizes.spec.ts
web/editor/__tests__/editor_group_stores.spec.ts
web/editor/__tests__/editor_groups.spec.ts
web/editor/__tests__/editor_pane_state.spec.ts
web/editor/__tests__/markdown_links.spec.ts
web/editor/__tests__/quick_open_match.spec.ts
web/editor/__tests__/search_rows.spec.ts
web/editor/__tests__/status_line_text.spec.ts
web/editor/__tests__/tree_find.spec.ts
web/editor/bytes_rows.ts
web/editor/centre/centre_context.ts
web/editor/centre/centre_extensions.ts
web/editor/centre/use_find.ts
web/editor/centre/use_shown_file.ts
web/editor/codemirror/__tests__/preserve_case.spec.ts
web/editor/codemirror/change_marks.ts
web/editor/codemirror/code_look.ts
web/editor/codemirror/find.ts
web/editor/codemirror/follow_marks.ts
web/editor/codemirror/key_bindings.ts
web/editor/codemirror/outline.ts
web/editor/codemirror/preserve_case.ts
web/editor/column_sizes.ts
web/editor/editor_drawn.ts
web/editor/editor_groups.ts
web/editor/editor_layout.ts
web/editor/editor_pane_state.ts
web/editor/focused_group.ts
web/editor/instrumentation/__tests__/pixel_anchor.spec.ts
web/editor/instrumentation/pixel_anchor.ts
web/editor/link_follow.ts
web/editor/markdown_links.ts
web/editor/quick_open_match.ts
web/editor/search_rows.ts
web/editor/selection_chip.ts
web/editor/status_line_text.ts
web/editor/tabs.ts
web/editor/tree_find.ts
web/instrumentation/signal_emitter.ts
web/instrumentation/vocabulary_loader.ts
web/reveal.html
web/surface/FindBar.tsx
web/surface/__tests__/store.spec.ts
web/surface/__tests__/tiling.spec.ts
web/surface/__tests__/viewer_settings.spec.ts
web/surface/appearance/look.ts
web/surface/appearance/terminal_typography.ts
web/surface/context_menu.ts
web/surface/control_notes.ts
web/surface/find.ts
web/surface/hover.css
web/surface/input/InputBar.tsx
web/surface/input/__tests__/input_chips.spec.ts
web/surface/input/__tests__/input_draft.spec.ts
web/surface/input/__tests__/slash.spec.ts
web/surface/input/attachment_chips.ts
web/surface/input/input_draft.ts
web/surface/input/slash_menu.ts
web/surface/menu_commands.ts
web/surface/store.ts
web/surface/tiling.ts
web/surface/use_pane_view.ts
web/surface/viewer_settings.ts
web/transport/daemon_requests.ts
web/transport/pane_port_client.ts
web/transport/route_family.ts
web/transport/substrate_client.ts
web/transport/window_link.ts
web/views/BackgroundTaskRows.tsx
web/views/InputOutputView.tsx
web/views/LanguageView.tsx
web/views/MetaView.tsx
web/views/SceneView.tsx
web/views/SessionBarLine.tsx
web/views/StreamSideGraph.tsx
web/views/StreamView.tsx
web/views/StructureView.tsx
web/views/__tests__/activity_view.spec.ts
web/views/__tests__/ansi_terminal.spec.ts
web/views/__tests__/event_time.spec.ts
web/views/__tests__/file_history_view.spec.ts
web/views/__tests__/follow_view.spec.ts
web/views/__tests__/input_output_and_scene_view.spec.ts
web/views/__tests__/language_keys.spec.ts
web/views/__tests__/language_view.spec.ts
web/views/__tests__/language_view_switch.spec.ts
web/views/__tests__/markdown.spec.ts
web/views/__tests__/meta_state.spec.ts
web/views/__tests__/record_folds.spec.ts
web/views/__tests__/scroll_follow.spec.ts
web/views/__tests__/session_bar_line.spec.ts
web/views/__tests__/stream_index_view.spec.ts
web/views/__tests__/stream_lanes.spec.ts
web/views/__tests__/structure_view.spec.ts
web/views/activity_view.ts
web/views/ansi_terminal.ts
web/views/event_time.ts
web/views/file_activity_view.ts
web/views/file_history_view.ts
web/views/follow_view.ts
web/views/input_output_view.ts
web/views/language_keys.ts
web/views/language_series.ts
web/views/language_view.ts
web/views/language_view_state.ts
web/views/line_diff.ts
web/views/markdown.ts
web/views/meta_state.ts
web/views/record_index_view.ts
web/views/scene_view.ts
web/views/scroll_follow.ts
web/views/session_bar_line.ts
web/views/stream_index_view.ts
web/views/stream_lanes.ts
web/views/stream_rows.ts
web/views/structure.css
web/views/structure_view.ts
web/views/transcript/ModelReply.tsx
web/views/transcript/ProgressStream.tsx
web/views/transcript/SignInTerminal.tsx
web/views/transcript/ThinkingCard.tsx
web/views/transcript/ToolCard.tsx
web/views/transcript/ToolCardBody.tsx
web/views/transcript/ToolText.tsx
web/views/transcript/TranscriptRow.tsx
web/views/transcript/TranscriptView.tsx
web/views/transcript/__tests__/sent_attachments.spec.ts
web/views/transcript/__tests__/text_reveal.spec.ts
web/views/transcript/__tests__/thinking_card.spec.ts
web/views/transcript/__tests__/tool_text_format.spec.ts
web/views/transcript/__tests__/transcript_row_index.spec.ts
web/views/transcript/__tests__/use_scroll_anchor.spec.ts
web/views/transcript/sent_attachments.ts
web/views/transcript/text_reveal.ts
web/views/transcript/tool_text_format.ts
web/views/transcript/transcript_row_index.ts
web/views/transcript/use_scroll_anchor.ts
web/views/workspace_calls.ts
web/vocabulary/controls.gen.ts
web/vocabulary/envelope_kinds.gen.ts
web/vocabulary/language_measures.gen.ts
web/vocabulary/signals.gen.ts
web/vocabulary/signals/proposals.json
web/vocabulary/signals/unemitted.json
web/vocabulary/signals/versions/0.1-rationale.md
web/vocabulary/signals/versions/0.1.json
web/vocabulary/signals/versions/0.10-rationale.md
web/vocabulary/signals/versions/0.10.json
web/vocabulary/signals/versions/0.11-rationale.md
web/vocabulary/signals/versions/0.11.json
web/vocabulary/signals/versions/0.12-rationale.md
web/vocabulary/signals/versions/0.12.json
web/vocabulary/signals/versions/0.13-rationale.md
web/vocabulary/signals/versions/0.13.json
web/vocabulary/signals/versions/0.14-rationale.md
web/vocabulary/signals/versions/0.14.json
web/vocabulary/signals/versions/0.15-rationale.md
web/vocabulary/signals/versions/0.15.json
web/vocabulary/signals/versions/0.16-rationale.md
web/vocabulary/signals/versions/0.16.json
web/vocabulary/signals/versions/0.17-rationale.md
web/vocabulary/signals/versions/0.17.json
web/vocabulary/signals/versions/0.18-rationale.md
web/vocabulary/signals/versions/0.18.json
web/vocabulary/signals/versions/0.19-rationale.md
web/vocabulary/signals/versions/0.19.json
web/vocabulary/signals/versions/0.2-rationale.md
web/vocabulary/signals/versions/0.2.json
web/vocabulary/signals/versions/0.20-rationale.md
web/vocabulary/signals/versions/0.20.json
web/vocabulary/signals/versions/0.21-rationale.md
web/vocabulary/signals/versions/0.21.json
web/vocabulary/signals/versions/0.22-rationale.md
web/vocabulary/signals/versions/0.22.json
web/vocabulary/signals/versions/0.23-rationale.md
web/vocabulary/signals/versions/0.23.json
web/vocabulary/signals/versions/0.24-rationale.md
web/vocabulary/signals/versions/0.24.json
web/vocabulary/signals/versions/0.25-rationale.md
web/vocabulary/signals/versions/0.25.json
web/vocabulary/signals/versions/0.26-rationale.md
web/vocabulary/signals/versions/0.26.json
web/vocabulary/signals/versions/0.27-rationale.md
web/vocabulary/signals/versions/0.27.json
web/vocabulary/signals/versions/0.28-rationale.md
web/vocabulary/signals/versions/0.28.json
web/vocabulary/signals/versions/0.29-rationale.md
web/vocabulary/signals/versions/0.29.json
web/vocabulary/signals/versions/0.3-rationale.md
web/vocabulary/signals/versions/0.3.json
web/vocabulary/signals/versions/0.30-rationale.md
web/vocabulary/signals/versions/0.30.json
web/vocabulary/signals/versions/0.31-rationale.md
web/vocabulary/signals/versions/0.31.json
web/vocabulary/signals/versions/0.32-rationale.md
web/vocabulary/signals/versions/0.32.json
web/vocabulary/signals/versions/0.33-rationale.md
web/vocabulary/signals/versions/0.33.json
web/vocabulary/signals/versions/0.34-rationale.md
web/vocabulary/signals/versions/0.34.json
web/vocabulary/signals/versions/0.35-rationale.md
web/vocabulary/signals/versions/0.35.json
web/vocabulary/signals/versions/0.36-rationale.md
web/vocabulary/signals/versions/0.36.json
web/vocabulary/signals/versions/0.37-rationale.md
web/vocabulary/signals/versions/0.37.json
web/vocabulary/signals/versions/0.38-rationale.md
web/vocabulary/signals/versions/0.38.json
web/vocabulary/signals/versions/0.39-rationale.md
web/vocabulary/signals/versions/0.39.json
web/vocabulary/signals/versions/0.4-rationale.md
web/vocabulary/signals/versions/0.4.json
web/vocabulary/signals/versions/0.40-rationale.md
web/vocabulary/signals/versions/0.40.json
web/vocabulary/signals/versions/0.41-rationale.md
web/vocabulary/signals/versions/0.41.json
web/vocabulary/signals/versions/0.42-rationale.md
web/vocabulary/signals/versions/0.42.json
web/vocabulary/signals/versions/0.43-rationale.md
web/vocabulary/signals/versions/0.43.json
web/vocabulary/signals/versions/0.44-rationale.md
web/vocabulary/signals/versions/0.44.json
web/vocabulary/signals/versions/0.45-rationale.md
web/vocabulary/signals/versions/0.45.json
web/vocabulary/signals/versions/0.46-rationale.md
web/vocabulary/signals/versions/0.46.json
web/vocabulary/signals/versions/0.47-rationale.md
web/vocabulary/signals/versions/0.47.json
web/vocabulary/signals/versions/0.48-rationale.md
web/vocabulary/signals/versions/0.48.json
web/vocabulary/signals/versions/0.49-rationale.md
web/vocabulary/signals/versions/0.49.json
web/vocabulary/signals/versions/0.5-rationale.md
web/vocabulary/signals/versions/0.5.json
web/vocabulary/signals/versions/0.50-rationale.md
web/vocabulary/signals/versions/0.50.json
web/vocabulary/signals/versions/0.51-rationale.md
web/vocabulary/signals/versions/0.51.json
web/vocabulary/signals/versions/0.52-rationale.md
web/vocabulary/signals/versions/0.52.json
web/vocabulary/signals/versions/0.53-rationale.md
web/vocabulary/signals/versions/0.53.json
web/vocabulary/signals/versions/0.54-rationale.md
web/vocabulary/signals/versions/0.54.json
web/vocabulary/signals/versions/0.55-rationale.md
web/vocabulary/signals/versions/0.55.json
web/vocabulary/signals/versions/0.56-rationale.md
web/vocabulary/signals/versions/0.56.json
web/vocabulary/signals/versions/0.57-rationale.md
web/vocabulary/signals/versions/0.57.json
web/vocabulary/signals/versions/0.58-rationale.md
web/vocabulary/signals/versions/0.58.json
web/vocabulary/signals/versions/0.59-rationale.md
web/vocabulary/signals/versions/0.59.json
web/vocabulary/signals/versions/0.6-rationale.md
web/vocabulary/signals/versions/0.6.json
web/vocabulary/signals/versions/0.60-rationale.md
web/vocabulary/signals/versions/0.60.json
web/vocabulary/signals/versions/0.61-rationale.md
web/vocabulary/signals/versions/0.61.json
web/vocabulary/signals/versions/0.62-rationale.md
web/vocabulary/signals/versions/0.62.json
web/vocabulary/signals/versions/0.63-rationale.md
web/vocabulary/signals/versions/0.63.json
web/vocabulary/signals/versions/0.64-rationale.md
web/vocabulary/signals/versions/0.64.json
web/vocabulary/signals/versions/0.65-rationale.md
web/vocabulary/signals/versions/0.65.json
web/vocabulary/signals/versions/0.66-rationale.md
web/vocabulary/signals/versions/0.66.json
web/vocabulary/signals/versions/0.67-rationale.md
web/vocabulary/signals/versions/0.67.json
web/vocabulary/signals/versions/0.68-rationale.md
web/vocabulary/signals/versions/0.68.json
web/vocabulary/signals/versions/0.69-rationale.md
web/vocabulary/signals/versions/0.69.json
web/vocabulary/signals/versions/0.7-rationale.md
web/vocabulary/signals/versions/0.7.json
web/vocabulary/signals/versions/0.70-rationale.md
web/vocabulary/signals/versions/0.70.json
web/vocabulary/signals/versions/0.71-rationale.md
web/vocabulary/signals/versions/0.71.json
web/vocabulary/signals/versions/0.72-rationale.md
web/vocabulary/signals/versions/0.72.json
web/vocabulary/signals/versions/0.73-rationale.md
web/vocabulary/signals/versions/0.73.json
web/vocabulary/signals/versions/0.74-rationale.md
web/vocabulary/signals/versions/0.74.json
web/vocabulary/signals/versions/0.75-rationale.md
web/vocabulary/signals/versions/0.75.json
web/vocabulary/signals/versions/0.76-rationale.md
web/vocabulary/signals/versions/0.76.json
web/vocabulary/signals/versions/0.77-rationale.md
web/vocabulary/signals/versions/0.77.json
web/vocabulary/signals/versions/0.78-rationale.md
web/vocabulary/signals/versions/0.78.json
web/vocabulary/signals/versions/0.79-rationale.md
web/vocabulary/signals/versions/0.79.json
web/vocabulary/signals/versions/0.8-rationale.md
web/vocabulary/signals/versions/0.8.json
web/vocabulary/signals/versions/0.80-rationale.md
web/vocabulary/signals/versions/0.80.json
web/vocabulary/signals/versions/0.81-rationale.md
web/vocabulary/signals/versions/0.81.json
web/vocabulary/signals/versions/0.82-rationale.md
web/vocabulary/signals/versions/0.82.json
web/vocabulary/signals/versions/0.83-rationale.md
web/vocabulary/signals/versions/0.83.json
web/vocabulary/signals/versions/0.84-rationale.md
web/vocabulary/signals/versions/0.84.json
web/vocabulary/signals/versions/0.85-rationale.md
web/vocabulary/signals/versions/0.85.json
web/vocabulary/signals/versions/0.86-rationale.md
web/vocabulary/signals/versions/0.86.json
web/vocabulary/signals/versions/0.87-rationale.md
web/vocabulary/signals/versions/0.87.json
web/vocabulary/signals/versions/0.9-rationale.md
web/vocabulary/signals/versions/0.9.json
web/vocabulary/signals/versions/current.json
web/vocabulary/statuses.gen.ts
web/window/ContextMenu.tsx
web/window/Dialogs.tsx
web/window/ErrorBoundary.tsx
web/window/FirstRun.tsx
web/window/Footer.tsx
web/window/PanesView.tsx
web/window/RunInitialsForm.tsx
web/window/TopBar.tsx
web/window/__tests__/first_run.spec.ts
web/window/__tests__/footer.spec.ts
web/window/__tests__/open_view.spec.ts
web/window/__tests__/top_bar.spec.ts
web/window/__tests__/tree_keys.spec.ts
web/window/__tests__/window_keys.spec.ts
web/window/boot.ts
web/window/dialog_state.ts
web/window/first_run.ts
web/window/open_view.ts
web/window/pages/AssayPage.tsx
web/window/pages/RecordsPage.tsx
web/window/pages/StudioPage.tsx
web/window/pages/__tests__/records_page.spec.ts
web/window/pages/records_page.ts
web/window/pages/studio_page.ts
web/window/run_initials/__tests__/model_rows.spec.ts
web/window/run_initials/__tests__/workspace_rows.spec.ts
web/window/run_initials/model_rows.ts
web/window/run_initials/workspace_rows.ts
web/window/session_status_look.ts
web/window/top_bar.ts
web/window/tree_keys.ts
web/window/window.css
web/window/window_keys.ts
web/workspace/__tests__/file_changes.spec.ts
web/workspace/file_changes.ts
```
