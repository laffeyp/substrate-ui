# Final refactor definition

Last updated: 2026-12-13. **This is the single current document. Update it in place when a decision or verified review finding changes the target.** Historical drafts and review reports are evidence, not additional instructions the reader must reconcile. The exact machine-readable ledgers in `final-state/` are parts of this document and must be updated with it.

**Status:** target file state defined and statically reviewed; implementation, integration and rollback remain paused. This document specifies the selected proposal, not a claim that the transformed system has run.

## Foundation and intent

Substrate is the independently useful public abstract computational orchestrator. A topology declares concurrent computations and their coordination through an ordered append-only bus: Producers emit typed Events; Views project accumulated history; Predicates and firing policies determine which Triggers assemble inputs and schedule new producer instances; Routes stage values for future input; TerminationPolicy governs continuation, pause and ending; the run record preserves execution for inspection and supported replay.

The topology can be pictured as a whole arrangement, but its execution proceeds in discrete steps. The bus records what happened as the computation advanced; it is not a queue from which past events disappear. For each admitted event, the single writer validates, sequences/appends, updates views, stages routes, evaluates predicates/firings and drains generated control events. Async producer execution occurs around that synchronous cycle. The current implementation already has this mechanism; the correction makes its concepts and ownership legible while preserving behavior.

Standard Electron, web, editor, transport and storage code retains its useful established architecture. The custom orchestrator follows its own defined semantics. Each primitive, Topology and Runtime must be directly recognizable in source. Typed pieces, isolated firing state, producer supervision, coherent extraction and integrity safeguards are retained.

The daily-driver session is a substantial topology built on substrate. Prompt, model, tool, skill and language-analysis behavior can be part of that topology; complexity does not reclassify it as a service. Surrounding persistence, construction, process and UI responsibilities must remain distinguishable. Substrate-ui may eventually be private without making the public foundation incomplete. No visibility, pricing, licensing or release change is authorized here.

Useful public command-line examples must show the computational model independently of UI. This target packages the existing examples and supplies named deterministic entry points; improving their live-model demonstrations remains later product work. Builder and direct-object authoring produce one Topology representation and use one executor.

The remaining sections are the selected end state, including all accepted corrections. Do not apply an earlier proposal or reviewer recommendation as an additional patch to this document.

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

The artifacts under `final-state/` are part of this target, not optional supporting notes:

- The exact resulting substrate package and session/product-topology file listing is embedded at the end of this document.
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

## 9. Validation status and execution gates

Static correctness review covered file destinations, source imports, symbol ownership, resource locators, dependency contracts, packaging entries and record compatibility assumptions. Its verified corrections are already incorporated above and in the ledgers: resolved relative imports, installed-package test locators, both UI packaging/code-scan roots, preserved test-data paths, and strict fingerprint preservation. No separate findings document needs to be applied.

The follow-up reviewer reported no further verified blocker within the inspected static scope. The supervisor verified exact coverage of 25,827 baseline tracked paths, 14 new product/test/documentation files, unique destinations, resource-target coverage, the six relative-import corrections, and parsing of the replacement TOML/INI. These counts describe the fixed paused heads recorded in `final-state/COVERAGE.json`.

Still required during authorized implementation: transformed-tree imports and type checks, actual import-linter execution including indirect dependencies, builder/direct equivalence, append/cancel/failure observations, historical record resume/replay compatibility, installed-wheel example commands, headless session and mounted Electron/web observations. Neither inventory coverage nor static review proves these pass. A failure is diagnosed against this agreed target; any required architecture change is incorporated here before dependent work continues.

## 10. Maintenance and provenance

The Architect directs one maintained final document instead of a target plus a separate list of corrections. This file and its companion ledgers are canonical and edited in place. Keep accepted meaning, filenames, transformations and validation status synchronized. Prior snapshots and reviewer reports may be retained under `superseded/` for provenance; they are not concurrent plans. The working agreement records this exception to its ordinary round-per-file convention.

Joint chronology remains the paired integration substrate-ui root BLACKBOARD.md. The paired substrate process/BLACKBOARD.md points here. Public substrate explanations/API contracts and product-specific UI documentation have their final homes named in the file ledger. This working document does not create a public dependency on private UI material.

## 11. Exact target source tree

Every other retained or edited file, including tests, configuration, documentation and historical data, is enumerated in `final-state/FILE-STATE.tsv`. The following lists the selected substrate package and session/product-topology source/data homes exactly.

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
src/substrate/assay_format.py
src/substrate/bus.py
src/substrate/cli/__init__.py
src/substrate/cli/_common.py
src/substrate/cli/conformance.py
src/substrate/cli/demo.py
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
src/substrate/composition.py
src/substrate/conformance/__init__.py
src/substrate/conformance/performance.py
src/substrate/conformance/record_checks.py
src/substrate/conformance/report.py
src/substrate/conformance/result.py
src/substrate/conformance/run_checks.py
src/substrate/context.py
src/substrate/event.py
src/substrate/examples/README.md
src/substrate/examples/__init__.py
src/substrate/examples/adversarial_pair.py
src/substrate/examples/adversarial_pair/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/adversarial_pair/records/ci_mode.record/manifest.json
src/substrate/examples/catalog.py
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
src/substrate/examples/game_of_life.py
src/substrate/examples/game_of_life/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/game_of_life/records/ci_mode.record/manifest.json
src/substrate/examples/game_of_life_glider/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/game_of_life_glider/records/ci_mode.record/manifest.json
src/substrate/examples/intel_asymmetry.py
src/substrate/examples/intel_asymmetry/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/intel_asymmetry/records/ci_mode.record/manifest.json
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
src/substrate/examples/spec_references/__init__.py
src/substrate/examples/spec_references/codesynth.py
src/substrate/examples/spec_references/ensemble.py
src/substrate/examples/spec_references/pipeline.py
src/substrate/examples/spec_references/walkthrough.py
src/substrate/examples/tool_loop/calculator.py
src/substrate/examples/tool_loop/records/ci_mode.record/events-000001.open.jsonl
src/substrate/examples/tool_loop/records/ci_mode.record/manifest.json
src/substrate/failure.py
src/substrate/home.py
src/substrate/joins.py
src/substrate/language/__init__.py
src/substrate/language/catalog/__init__.py
src/substrate/language/catalog/form.py
src/substrate/language/catalog/lexicon.py
src/substrate/language/catalog/measure.py
src/substrate/language/catalog/relation.py
src/substrate/language/drift.py
src/substrate/language/lexicon.py
src/substrate/language/lexicons/amplifiers_alshaar_2017.toml
src/substrate/language/lexicons/boosters_hyland_2005.toml
src/substrate/language/lexicons/contractions.toml
src/substrate/language/lexicons/hedges_hyland_2005.toml
src/substrate/language/lexicons/hedges_ulinski_2019.toml
src/substrate/language/lexicons/kobak_style_2024.toml
src/substrate/language/lexicons/kobak_style_2024_rare.toml
src/substrate/language/lexicons/licences/kobak-llm-excess-vocab-MIT.txt
src/substrate/language/lexicons/liwc2007.toml
src/substrate/language/lexicons/padding.toml
src/substrate/language/lexicons/syllables_cmudict.tsv.gz
src/substrate/language/measures.py
src/substrate/language/profile.py
src/substrate/language/relation.py
src/substrate/language/text.py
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
src/substrate/predicate.py
src/substrate/producer.py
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
src/substrate/record/sidecar.py
src/substrate/replay.py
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
src/substrate/testing.py
src/substrate/testing_support/__init__.py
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
src/substrate/topology/registration.py
src/substrate/trigger.py
src/substrate/view.py
src/substrate/views.py
```

### substrate-ui

```text
session/__init__.py
session/background_work.py
session/bundles/__init__.py
session/bundles/bundles.py
session/bundles/guidance_level.py
session/bundles/shipped/harness/bundle.toml
session/bundles/shipped/harness/methodology.md
session/bundles/shipped/harness/per-turn.md
session/bundles/shipped/harness/style.md
session/bundles/shipped/standard-low/bundle.toml
session/bundles/shipped/standard-low/methodology.md
session/bundles/shipped/standard-low/per-turn.md
session/bundles/shipped/standard-low/style.md
session/bundles/shipped/standard-medium/bundle.toml
session/bundles/shipped/standard-medium/methodology.md
session/bundles/shipped/standard-medium/per-turn.md
session/bundles/shipped/standard-medium/style.md
session/bundles/shipped/standard/bundle.toml
session/bundles/shipped/standard/methodology.md
session/bundles/shipped/standard/per-turn.md
session/bundles/shipped/standard/style.md
session/bundles/template.py
session/bundles/templates/best_of_n_verified.tmpl.md
session/bundles/templates/code_review.tmpl.md
session/bundles/templates/config.toml
session/bundles/templates/default.tmpl.md
session/bundles/templates/pair_coding.tmpl.md
session/bundles/templates/research_sweep.tmpl.md
session/bundles/templates/writing.tmpl.md
session/config.py
session/delegation/__init__.py
session/delegation/child_session.py
session/delegation/delegate_tool.py
session/driver_stream.py
session/drivers/__init__.py
session/drivers/cli_catalog.py
session/drivers/cli_versions.py
session/drivers/context_window.py
session/drivers/model_class.py
session/drivers/ollama_probe.py
session/drivers/responders.py
session/drivers/roster.py
session/ending_message.py
session/inputs/__init__.py
session/inputs/append.py
session/inputs/attachments.py
session/inputs/cancel_wait.py
session/inputs/interrupt.py
session/language/__init__.py
session/language/child_process.py
session/language/lines.py
session/language/producer.py
session/language/settings.py
session/language/view.py
session/language/views_cache.py
session/launch/README.md
session/launch/__init__.py
session/launch/builders.py
session/launch/catalog.py
session/launch/manifests/best_of_n_verified.bundle/bundle.toml
session/launch/manifests/best_of_n_verified.bundle/methodology.md
session/launch/manifests/best_of_n_verified.bundle/per-turn.md
session/launch/manifests/best_of_n_verified.bundle/style.md
session/launch/manifests/best_of_n_verified.manifest.toml
session/launch/manifests/code_review.bundle/bundle.toml
session/launch/manifests/code_review.bundle/methodology.md
session/launch/manifests/code_review.bundle/per-turn.md
session/launch/manifests/code_review.bundle/style.md
session/launch/manifests/code_review.manifest.toml
session/launch/manifests/daily.manifest.toml
session/launch/manifests/pair_coding.bundle/bundle.toml
session/launch/manifests/pair_coding.bundle/methodology.md
session/launch/manifests/pair_coding.bundle/per-turn.md
session/launch/manifests/pair_coding.bundle/style.md
session/launch/manifests/pair_coding.manifest.toml
session/launch/manifests/research_sweep.bundle/bundle.toml
session/launch/manifests/research_sweep.bundle/methodology.md
session/launch/manifests/research_sweep.bundle/per-turn.md
session/launch/manifests/research_sweep.bundle/style.md
session/launch/manifests/research_sweep.manifest.toml
session/launch/one_shot_runs.py
session/launch/pair_coding.py
session/lifecycle.py
session/mcp_channel.py
session/model_step.py
session/names.py
session/opening/__init__.py
session/opening/claude_code_transcript.py
session/opening/from_manifest.py
session/opening/run_starters.py
session/opening/tool_set.py
session/predicate_budget.py
session/prompts/__init__.py
session/prompts/baseline.py
session/prompts/continued_session.py
session/prompts/fragments.py
session/prompts/history_window.py
session/prompts/interrupt_fragment.py
session/prompts/model_prompt.py
session/prompts/notices.py
session/prompts/role_prompts/default-small.md
session/prompts/role_prompts/default.md
session/prompts/role_prompts/explainer.md
session/prompts/role_prompts/planner.md
session/prompts/role_prompts/reviewer.md
session/prompts/role_prompts/tester.md
session/prompts/roles.py
session/prompts/session_prompt_producer.py
session/records/__init__.py
session/records/catalog.py
session/records/context_slice.py
session/records/damage.py
session/records/handoff_measure.py
session/records/record_tail.py
session/records/session_record.py
session/records/views.py
session/registry/__init__.py
session/registry/catalog.py
session/registry/end_callbacks.py
session/registry/manifest.py
session/registry/manifest_edits.py
session/registry/manifest_file.py
session/registry/name_index.py
session/registry/record_status.py
session/registry/status_buckets.py
session/run_report.py
session/runs/__init__.py
session/runs/parent_links.py
session/runs/run_record.py
session/runs/run_sequence.py
session/service.py
session/session_ending.py
session/session_removal.py
session/session_runs/__init__.py
session/session_runs/build.py
session/session_runs/review.py
session/session_runs/review_styles/README.md
session/session_runs/review_styles/defects.md
session/session_runs/review_styles/design.md
session/session_runs/review_styles/security.md
session/session_runs/run_table.py
session/session_runs/run_tool.py
session/shipped_skills/dellm-small/SKILL.md
session/shipped_skills/dellm/SKILL.md
session/skills.py
session/state_folders.py
session/stopping.py
session/tools/__init__.py
session/tools/listings.py
session/tools/run_topology.py
session/topology.py
session/trigger_inputs.py
session/triggers.py
session/turn_state.py
session/turns/__init__.py
session/turns/dispatcher.py
session/turns/handles.py
session/turns/queue.py
session/turns/threads.py
session/views.py
session/vocabulary/__init__.py
session/vocabulary/controls.py
session/vocabulary/events.py
session/vocabulary/kinds.py
session/vocabulary/prompt_sources.py
session/vocabulary/refusals.py
session/workspace/__init__.py
session/workspace/folder.py
session/workspace/git_rules.py
session/workspace/recent_workspaces.py
topologies/__init__.py
topologies/best_of_n_verified.py
topologies/fanout_review.py
topologies/research_sweep.py
```

