# Target: exact final file state of the corrective refactor

2026-12-13, round 3. Supersedes TARGET-2026-12-13-final-file-state-r2.md. Incorporates the initial and follow-up adversarial correctness reviews plus the verified remaining locator correction. Selected target file state; implementation remains paused. This selects names and destinations; it is not permission to implement. It supersedes the open destination choices in CHANGES r1. The synthesis defines the semantics and the concept map supplies the original/current evidence. The public README remains the conceptual source, not a new invented service hierarchy.

## 1. Architecture groups, owners and named moves

| Group | Final home | Named pieces and move |
|---|---|---|
| Topology primitives | `substrate/{producer,event,bus,view,predicate,trigger,route}.py`, `termination/`, `record/` | One visible home per fundamental concept. Move existing definitions; Extract Ctx; Move Predicate beside its recipes. |
| Topology description and authoring | `substrate/topology/` | `definition.py` owns Topology/Fragment/Initial and existing lowering; `registration.py` retains its current execution preparation records; `builder.py` supplies incremental typed assembly. |
| Executor | `substrate/runtime/` | `execution.py` owns Runtime; producer supervision, trigger evaluation, startup, ending and lifecycle helpers have full filenames. Preserve their current logic. |
| Low-level shared support | `substrate/_support/` | Encoding, names, kind constants, limits, errors and structural contracts; not a second execution layer. |
| Standard projections and composition | Existing `views.py`, `composition.py`, `joins.py`, `failure.py`, `replay.py` | Preserve implementations; references follow new homes. Distinguish View declaration from standard View implementations. |
| Model adapters | `substrate/models/` | Model request/response contracts, backend adapters, token resources and rate limits. No session or UI policy. |
| Tool adapters | `substrate/tools/` | Existing tool contracts and implementations, unchanged behavior. |
| Reusable topology definitions | `substrate/topologies/` | `tool_loop/`, `best_of_n/`, `code_review/`, `coding_flow/`; each is named for the topology it defines. |
| Installed examples | `substrate/examples/` | Existing runnable source, supporting conversation pieces and committed records move together into the package. Test modules move to `tests/examples/`. |
| Optional domain support | Existing `substrate/language/`, `assay_format.py`, repository research | Retain public reusable algorithms/data as explicitly optional support, not core primitives. No new move across repositories. |
| Daily-driver session | UI `session/` | One feature home: `topology.py` and local producer/view/trigger/config modules, plus named subpackages for prompts, registry, opening, turns and capabilities. |
| Other product topology definitions | UI `topologies/` | `fanout_review.py`, `best_of_n_verified.py`, `research_sweep.py`. They are product graphs, not runtime primitives or launchers. |
| Product launching/catalog | UI `session/launch/` | Existing builders, catalog, pair-coding manifest assembly, one-shot execution and manifests. |
| Web/Electron/daemon/tests/build | Current paths, individually enumerated | Preserve standard architecture; update imports, dynamic paths, packaging and related checks where mapped. No blanket rename work. |

## 2. Exact file artifacts

The artifacts under `target-r3/` are part of this target, not optional supporting notes:

- `TREE.md`: exact resulting substrate package and session/product-topology file listing.
- `FILE-STATE.tsv`: every tracked path at both paused heads, its exact destination or explicit removal, and action; also the newly created files.
- `MODULE-MOVES.tsv`: exact old and new Python module names for moved modules.
- `REFERENCE-UPDATES.tsv`: live text files with matching old module/path references; this is an edit-scope index, not an instruction to blind-replace substrings.
- `COVERAGE.json`: fixed baseline heads, path counts, action counts and duplicate-destination check.
- `SYMBOL-MOVES.tsv`: Ctx/Predicate extraction and exact Bus-bound method names; unrelated functions with matching spellings are unchanged.
- `RESOURCE-EDITS.tsv`: exact nonlexical resource/packaging/command changes, including moved-test locators.
- `substrate-import-contracts.toml`: complete replacement of the existing `[tool.importlinter]` section and following contract tables in substrate's pyproject; unrelated build/tool settings stay.
- `ui-import-contracts.ini`: complete final `.importlinter` file for UI.
- `derive_inventory.py`: reproducible inventory derivation; the other tables are explicit reviewed transformation specifications.

Historical `process/`, captures, runs, deprecated material and committed record/fixture bytes remain at their ledger-specified destinations without textual rewriting. A record physically moved with its example retains its bytes. New planning documents created during this turn are not part of the baseline tracked-path inventory; they stay in this assessment folder.

The file ledger defines one destination for every existing tracked path. Unknown future files are outside this target. Modules with multiple symbol destinations have the additional ownership contract below; they do not disappear behind an unspecified “split.”

## 3. Substrate's exact symbol changes

### 3.1 Public conceptual homes

`Producer`, `Body`, `ContextBody` move intact to `producer.py`. `Event`, `ProducerRef`, `BlobRef`, `Subscription`, envelope construction move intact to `event.py`. `Bus` moves intact to `bus.py`. `View` moves intact to `view.py`. `Route` and `Slot` move intact to `route.py`.

Current `kernel/trigger.py` splits as follows:

- `Ctx`, its decoding/accessor implementation and overloads -> `context.py`.
- `Predicate` alias -> `predicate.py`, beside `completed` moved from current `predicates.py`.
- `Trigger`, firing policies, cooldowns and their supporting definitions -> `trigger.py`.

`predicate.py` imports Ctx from `context.py`; `context.py` imports View/Slot and low-level Event types but never Trigger. `trigger.py` imports the predicate alias and Ctx. This avoids a Predicate/Trigger circular import. Keep `Ctx` as the public symbol for compatibility; the filename is unabbreviated. No record name is derived from these filename changes.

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

The first corrective shape release moves Bus and the runtime helpers without rewriting the append cycle or changing ownership. The existing Bus/Runtime back-reference remains explicitly known. This fixes a bounded end state instead of delegating an ownership redesign to a builder.

Within the moved Bus, the selected method spelling changes are `_submit_emission` -> `submit_emission`, `_writer_loop` -> `run_writer_loop`, `cycle` -> `process_event`, `_emit` -> `append_event`, `_append` -> `append_envelope`, `_stage_routes` -> `stage_routes`, `_evaluate_firing` -> `evaluate_triggers`, `_append_control` -> `enqueue_control_event`. Callers and tests follow these exact symbol moves. Preserve function bodies, ordering, exception behavior and control-queue recursion. The inline view-update and control-drain blocks stay inline, making all six stages readable in `process_event`; no wrapper methods are added merely for symmetry.

`ProducerSupervisor` and `Firing` retain their class/method names while their files become `runtime/producer_supervisor.py` and `runtime/trigger_firing.py`. `Runtime` stays single-use with the existing run/resume/inject/cancel behavior. No stored lifecycle or vocabulary change is included.

The namespacing composition defect and any further Bus ownership cleanup are separately recorded follow-up defects, not secretly included in this structural target. Their omission is not a claim that they pass. Existing behavior, including known defects, must not be silently changed by moves.

## 4. Session and product topology ownership

Flatten only the doubled directory: `orchestration/session/*.py` becomes `session/*.py`. The remaining `orchestration` subpackages and modules move to matching paths beneath `session/`, except the named cases below. Thus the session's full assembly is `session/topology.py`, its producers are `session/model_step.py`, `session/driver_stream.py` and `session/lifecycle.py`, and its local wiring/state is `session/triggers.py`, `session/trigger_inputs.py`, `session/views.py`, `session/turn_state.py`, `session/config.py`.

`orchestration/sessions.py` -> `session/service.py`. Existing registry, opening, turn dispatch, input, prompt, vocabulary, language, delegation, workspace, runs and session_runs implementations retain their leaf names and behavior inside this feature home. All 36 SessionConfig fields remain unchanged. This target does not invent new service interfaces or remove topology behavior from its producer bodies.

Three actual topology factories move from applications to UI `topologies/`: fanout_review, best_of_n_verified, research_sweep. The application catalog, factory selection, one-shot runner, pair-coding manifest composition and all manifests/bundles move to `session/launch/`. Pair-coding currently creates linked session manifests; its name does not make it a graph declaration. The former empty `orchestration/session/__init__.py` is removed; former root `orchestration/__init__.py` supplies the empty `session/__init__.py`. The ledger checks that the flattened files do not collide.

The UI keeps its own substantial topology capabilities. Public substrate remains free of `session`, UI `topologies`, daemon, Electron and web imports. A UI topology may import session capabilities and public substrate. Session launchers may select UI topology factories. A session graph/helper must not import its launch catalog or the HTTP daemon merely to execute. Existing lazy imports and deliberate seams require verification, not silent new exceptions.

## 5. Public examples and packaging

All existing repository `examples/` implementation, documentation and committed example data move into `src/substrate/examples/`, except `examples/tests/` which becomes `tests/examples/`. The module relocation ledger gives each exact path. Existing example behavior is retained; no claim is made that a deterministic fixture is a complete real-model demonstration.

`examples/catalog.py` exposes the existing CI_CONFIGURATIONS by name and resolves their committed records. `cli/demo.py` implements `substrate demo list`, `substrate demo run NAME --root PATH`, and `substrate demo replay NAME`. List prints available names; run uses the selected existing deterministic factory and the same execution/error handling as `cli/run.py`; replay delegates to the existing replay facility on the committed example record. No model download or live-model call is implicit. Improving live demos remains subsequent product work; the installed public package now has an executable entry instead of requiring private UI or source-tree example imports.

The relocated example tests must derive resources from the installed package, not their new test directory: golden-master directory discovery uses `Path(substrate.examples.__file__).resolve().parent` and retains the exact ten-name assertion; CLI tests use `Path(substrate.examples.ci_configurations.__file__).resolve()`; topology-pressure tests use `record_path(name)` and code-review `ci_configuration.RECORD`. These exact edits are in RESOURCE-EDITS.tsv. Do not replace independent filesystem discovery with enumeration of the catalog being tested. The retained tool-loop test at `tests/agents/tool_loop/test_tool_loop_declared.py` must also resolve its committed record beneath installed `substrate.examples`, while its `_GOLDEN` locator stays unchanged.

UI packaging replaces `orchestration/**` with both `session/**` and `topologies/**` in `files` and `asarUnpack`; its mypy roots include both new packages. Manifest lookup uses `files("session.launch")`; the child language process command is `session.language.child_process`. Both new package initializers remain empty. Complexity and dead-code scans must enumerate both `session` and `topologies`. Existing `tests/orchestration` paths in fixture-generation scripts remain unchanged: test directory names are not import-package names. These exact edits and preservation rules are in RESOURCE-EDITS.tsv.

`pyproject.toml` continues to package `src/substrate` and must include the moved example records/resources and existing tokenizer/license data. Tests must build and install the wheel in a directory with neither checkout importable, then list/run/replay an example. Preserve all optional dependency rules; list must not import optional research dependencies. Resource lookups based on `__file__`, importlib resources and named module strings follow exact target packages. Add no hidden UI dependency.

Model adapters retain their relative resource layout under `models/`; tools under `tools/`; reusable graph definitions under `topologies/`; shared test support under `testing_support/`. Existing generic language algorithms and research formats stay where they are and are described as optional domain libraries. This target does not make them runtime prerequisites or move them into the UI.

## 6. Caller, build and compatibility contract

This is a coordinated source-layout migration. Existing `from substrate import ...` symbols remain available; TopologyBuilder is additive. Old `substrate.kernel.*`, `substrate.agents.*`, `substrate.record_views.*`, `substrate.predicates`, source-root `examples.*` and UI `orchestration.*` import paths are removed from the final source tree. There is no hidden compatibility package or duplicate implementation. This is an explicit source compatibility break for those module paths; before any public release it requires a major-version release decision and migration notes. No release or version bump is performed by this planning work.

Preserve wire event names, enum values, producer/trigger names, manifest fields, command behavior other than the additive demo commands, record framing and all committed record bytes. Current `run_manifest.py` fingerprints producer factories using `__qualname__`, not their module path; ordinary relocation does not justify accepting changed fingerprints. Preserve function and class names, closure nesting and callback source where those participate in fingerprints. No blanket normalization or record regeneration is allowed. If an unavoidable representation change produces a structural manifest difference, stop that unit and amend this target with the exact field/value delta and compatibility proof before implementation continues. Resume and replay old records must remain accepted at their promised level.

Use MODULE-MOVES for exact module substitutions, longest specific path before package prefixes. Resolve relative imports from the old module to their original absolute target, map both endpoints, then write a correct relative or absolute import for the new path. Do not apply global substring replacement to `orchestration` or `examples` in prose, record names, domain values or frozen fixtures.

The reference index resolves AST imports against the original module location as well as matching textual paths. It therefore marks retained composition, replay, views, testing and conformance modules for their required relative-import edits. It is not a blind replacement list. The two removed package markers still have explicit module mappings: `substrate.agents.patterns` -> `substrate.topologies`, and `orchestration.session` -> `session`.

The replacement import contracts are fixed artifacts. Within session, the eleven local topology modules occupy one non-independent layer (the installed import-linter's colon syntax), preserving their former freedom to reference each other inside `orchestration.session`; the host-layer ordering is retained. UI product topologies cannot import their launch catalog or host roots. General substrate computation forbids direct adapter/topology/example/measure/research dependencies; adapters cannot import concrete topology definitions. The CLI is explicitly permitted to launch installed examples, while the examples cannot import CLI. Existing source checks for unsafe imports remain; no stale exhaustive layer name may survive merely by disabling the contract.

The reference index lists existing live files needing inspection, including build scripts and command strings. Update `.importlinter`, import-linter sections in substrate pyproject, mypy roots, package scripts, packaging allowlists/unpack paths, dynamic `-m` child process launches, test discovery roots, public API documentation, committed-example locator scripts and shape-check baselines by their mapped filenames. Preserve test assertions except exact import/path/fingerprint assertions explicitly accounted for. Electron/React implementations keep their current owners and paths.

All pending unmerged branches remain held. They are not part of the fixed-head ledger; no corrective builder may merge them as an undocumented input. If accepted later, regenerate and review the ledger against that new baseline first.

## 7. Deterministic implementation order after review

1. Add the agreed source-compatible root exports, Ctx/Predicate split and builder tests on the existing behavior; stage the layout moves as a coordinated patch rather than exposing half-moved package imports.
2. Apply substrate definition/runtime/storage/adapter/topology/example moves with exact symbol/reference edits, public exports, CLI/resources and tests together. Avoid mixed old/new packages at any committed integration boundary.
3. Apply the paired UI session/topology/launcher moves with its callers, child module commands and packaging/checker edits. Verify both repositories as one tested pair before integration.
4. Prove builder/direct equivalence, append-order/cancellation/failure behavior, old-record compatibility, installed examples, headless session and mounted UI behavior. No baseline reduction substitutes for a failed observation.
5. Update accepted public docs in substrate and product docs in UI. Record resulting commits and observations. No new directory or abstraction may be invented during execution; unresolved source contradictions return as specific target corrections.

## 8. Correctness review instructions

Review this target against the synthesis, concept map, README, exact ledgers and actual source. Identify wrong symbol destinations, unlisted callers/resources, cycles, invalid commands, lost semantics, import/API compatibility problems, impossible ordering and insufficient preservation proofs. Cite paths and concrete examples. Do not review SDD compliance or argue about whether the supervisor followed a process. Recommendations must improve refactor correctness, not impose an unrelated architecture.

Inventory coverage proves path accounting only. It is not proof of correct dependencies or executable transformations; that is precisely what adversarial review and subsequent validation must challenge. No runtime checks are claimed for these documents.

## 9. Review outcome and present status

The fresh reviewer identified two concrete r1 errors: missing relative-import edits and broken moved-test resource locators. Both were independently verified and corrected. The follow-up review found no further verified blocker within its inspected scope after checking the new dependency constraints, symbols, packaging, fingerprints and resolved-import rows; it explicitly left the additional tool-loop locator and retained test-data paths for incorporation. Round 3 incorporates those exact remaining corrections without changing the selected destinations.

There are 25,827 existing tracked-path rows and 14 new product/test/documentation files. Each destination is unique. This is the selected file-state proposal, not a claim that the moved code has run. Static review does not replace transformed-tree import-linter, wheel/Electron packaging, record compatibility or behavioral observations. Those checks are execution gates with specified expected behavior; they are not permission to discover a different architecture during implementation.
