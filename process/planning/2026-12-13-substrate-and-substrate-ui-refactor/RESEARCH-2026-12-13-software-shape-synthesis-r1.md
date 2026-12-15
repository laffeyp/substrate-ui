# Software shape: architecture groups, substrate execution and the public boundary

2026-12-13. Current synthesis of the Architect's direction and the source-backed assessment. Read this first for the joint refactor reassessment. Implementation, dispatch, integration and rollback remain paused.

This is the running research document for this work. Subsequent rounds must synthesize the whole understanding, identify changed conclusions and retain prior rounds; do not accumulate contradictory side proposals as competing authorities. This round replaces the conceptual framing of MODEL r1 and the public-boundary clarification. The historical review remains evidence. The preserve/reopen/rollback ledger and its 41-row triage remain provisional candidates, not an approved replacement layout or execution plan.

## 1. Architecture breakdown comes first

Every subsequent refactor document must first classify the affected files by what they implement, name the applicable architecture, identify its pieces top to bottom, and name the proposed refactoring moves. File extension helps identify technology, but does not determine responsibility: a Python file can be a runtime primitive, topology, model adapter, HTTP handler or test. A TSX file can be a view or a stateful composition point. Classify mixed files by their contained responsibilities before deciding their destination.

The table is a responsibility taxonomy with representative existing paths, not a completed classification of every tracked file. Path examples describe the paused tree, not an approved destination. Architectural names explain the mechanics; they do not confer permission to replace the product's domain model.

| Group / typical files | Named architecture and pieces, top to bottom | Existing source anchors | Candidate named moves and constraint |
|---|---|---|---|
| Window and application views: TSX, CSS | Component-based UI with unidirectional data flow: composition, view state, components, user intents, rendering | UI `web/window/`, `web/surface/`, `web/views/` | Extract Component; Extract Function; Move Function; separate rendering from effects. Preserve design and mounted behavior. |
| Editor: TSX and TS | Document model plus editor adapter: workspace/document identity, buffers, commands, selection, editor engine, rendering | UI `web/editor/`, `web/workspace/` | Encapsulate Collection; Extract Class; Move Field; Move Function. Retain unsaved text, selection and file behavior. |
| Controller and projections: TS | Record-driven read model: subscriptions, source record state, derived projections, bindings to views, command dispatch | UI `web/controller/`, including `record_view/`, `projections/`, `binding/` | Separate Query from Modifier; Encapsulate Collection; Move Field to its owner. Do not create a second authoritative record. |
| Desktop process shell: TS | Electron multi-process architecture: main composition root, window lifecycle, utility hosts, preload capability boundary, renderer | UI `electron/main/`, `window_host/`, `service_host/` | Extract Function/Class; Move Function; dependency injection at composition root. Preserve process ownership and restricted interfaces. |
| Transport: TS and Python | Request/response plus event streaming: protocol, client adapter, dispatch, correlation, cancellation, reconnection, errors | UI `web/transport/`, host request modules, daemon endpoints | Extract Interface where a real boundary exists; Introduce Parameter Object; Consolidate Conditional Expression. Preserve ordering and failure behavior. |
| HTTP daemon: Python | Transport adapter and process host: startup, listeners, route dispatch, decoding/validation, calls into product behavior, response/stream encoding | UI `server.py`, `daemon/` | Extract Function; Move Function; Separate Query from Modifier. HTTP shape must not define topology semantics. |
| Daily-driver session and other product topologies: Python | Substrate topology: producers, events, views, predicates, routes, trigger policies, initial work, termination; capabilities used by producer bodies | UI `orchestration/session/`, `prompts/`, application topology factories, delegation-related code | Extract Function/Class; Introduce Parameter Object; Replace Primitive with Object where identity matters. Preserve the whole topology's intelligibility; trace before assigning any piece to a service. |
| Product coordination and persistence: Python, TOML | Where actually present: application service, repository/catalog, manifest persistence, queue ownership, composition root | UI `orchestration/registry/`, `opening/`, `turns/`, `sessions.py`, manifests | Separate Query from Modifier; Encapsulate Collection; Move Field/Function. Classify against real topology participation; these path names are not proof of boundaries. |
| Model/tool/environment adapters: Python | Ports and adapters: typed request/response or event contract, backend conversion, invocation, streaming, error conversion | substrate `agents/model_call.py`, `agents/command_line/`, other model/tool adapters; UI `orchestration/drivers/` | Extract Interface; Move Function; Replace Conditional with Polymorphism only for genuine backend variation. Keep basic adapters public; product preference is distinct. |
| Topology authoring and composition: Python | Host-language declaration over typed pieces: definitions, references, assembly, validation, optional lowering; nested execution through a producer contract | substrate `kernel/topology.py`, `producer.py`, `view.py`, `trigger.py`, `route.py`, `composition.py` | Replace Primitive with Object; Extract Class/Function; Encapsulate Collection. Builder and direct construction may share one representation; no second engine. |
| Computational orchestration: Python | Substrate's own model, implemented with single-writer event processing, incremental projections, predicate-driven scheduling and task supervision | substrate `kernel/runtime.py`, `bus.py`, `firing.py`, `supervisor.py`, termination helpers | Extract Function; Rename Function; Move Field/Function to its true owner. Expose the actual discrete execution sequence without changing it. |
| Durable records and replay: Python, JSONL, schemas | Append-only log, framed storage, recovery, read model and replay: encoding, sequence, write, durability, read, verification, projection | substrate `kernel/log/`, `record_views/`, `replay.py` | Extract Class/Function; Encapsulate Collection; separate storage from interpretation. Preserve record compatibility and corruption defenses. |
| Analysis and research: Python and data | Domain algorithms and instrumentation: measurements, analyzers/producers, projections, reports, experiments | substrate `language/`, research; UI language capabilities | Extract Function; Move Function; separate reusable computation from product policy. Do not classify it as runtime machinery simply because shipped in substrate. |
| Examples and demos: Python, CLI entry points, records | Executable examples of the public API: topology, inputs/adapters, launch, observable output, inspection/replay | substrate `examples/`, `cli/`, reference walkthroughs | Extract Function; separate deterministic fixture configuration from useful demonstration. Keep complete examples legible. |
| Tests and harness: Python, TS, fixtures | Unit, integration, contract and end-to-end observation; shared fixtures and controlled lifecycles | both repositories' tests; UI `harness/` | Extract Function; parameterize repeated cases; move fixtures with their consumers. Preserve independent assertions, not disputed layout assumptions. |
| Build, packaging, configuration and generated files | Build pipeline and artifact generation: source inputs, generators, configuration, packaging, checks | `pyproject.toml`, `package.json`, scripts, signal generators, CI | Extract Function; consolidate configuration with one owner; change generator rather than generated output. Distinguish source, fixture and build output. |

A named move is a precise operation, not a justification by itself. Each eventual change must state the concept it makes visible, the implementation it preserves, the before/after public behavior, and the observation that proves it. Architecture groups are not automatically folders or independent sprint cards.

## 2. The problem is representation, not an unproven product

The system works end to end. Its tests, observation gates and development discipline have kept it working through substantial transformations. Successful execution and successful refactoring mechanics are assets. They do not establish that the new software shape faithfully expresses the intended abstraction.

The Architect's rule is: standardize ordinary software according to its established architecture; organize substrate's custom software according to its own already-defined computational philosophy. Do not translate it into a familiar agent framework, generic workflow engine or service hierarchy merely because those labels are easier to recognize.

The intended remedy is selective. Preserve sound Electron/web organization, behavior fixes, typed contracts, coherent extractions, records and compatibility evidence. Compare original and current orchestrator code against the same definition, retaining the clearer expression and the earned engineering improvements. Neither a wholesale historical rollback nor continuing the current master plan is authorized.

## 3. What substrate is

The README describes a Python runtime coordinating concurrent computations through a single append-only log. A topology declares which computations run and the conditions connecting them. This is an abstract computational orchestrator, not an LLM-specific runtime.

Its defining capabilities are typed input and streamed events, concurrent opaque computations, one ordered coordination history, projections over that history, conditional creation of new computations, explicit routed input and termination, and recorded execution that can be inspected and replayed at the supported fidelity.

A topology is the arrangement of those mechanisms. It is not merely a generic “program description,” nor is it synonymous with the current Python `Topology` dataclass. That class is an implementation representation. The README's function/factory description, the former builder API and the current value construction are authoring forms whose fidelity to the concept must be judged independently.

### The pieces that must be recognizable

| Piece | Meaning and obligation |
|---|---|
| Producer | An opaque computation taking typed input and yielding typed events; the runtime coordinates its boundary, not its internals. |
| Event | Typed immutable output or a recorded runtime lifecycle/control fact; ordered on the bus when admitted. |
| Bus | The ordered event history and coordination point. Single-writer processing establishes what happened before what. |
| View | A projection of that history, updated as the relevant events are processed. |
| Predicate | A condition evaluated over the relevant event/context and views. |
| Trigger | A rule that, subject to its firing policy, resolves input and schedules a producer instance when its condition holds. |
| Route | A rule staging values for future producer inputs; it does not mutate an already-running producer's input. |
| TerminationPolicy | The rule interpreting execution state and events into continuation, cancellation, pause or finalization. |
| Run record | The durable, checksummed history used for inspection and replay. |

The README presents nine fundamental ideas, counting the run record. The historical kernel specification lists eight primitives and explains persistence separately. This is a presentation difference to reconcile explicitly, not a reason to invent a tenth primitive or hide the record.

Each conceptual element should have a directly discoverable file or package. Small concepts may warrant small named modules. Large implementations can have private submodules without dissolving the concept's home. Topology and Runtime must also be obvious. Names and methods should express their actual operations; size limits and blanket renaming do not substitute for that correspondence.

## 4. The topology seen all at once and the computation unfolding

A topology diagram shows the declared relationships all at once. Execution does not happen all at once: events advance an ordered computation in discrete steps. The population of producer instances can change as triggers fire, including recursively and concurrently. A fixed declaration therefore need not imply a fixed list of tasks or a static pipeline.

The Architect's tape analogy concerns execution and its history: **the bus records what happened as the computation advanced.** Operational queues carry pending work; the durable bus history is not a queue from which past events disappear. Views and staged values are live projections/state used to decide the next actions. The runtime carries out those actions, which add further events.

This is not a claim that substrate implements a literal Turing machine, nor that a bus event is a universal machine instruction. Producers can perform arbitrary internal computation; substrate records and coordinates their typed boundary activity. It does not record every internal CPU operation or external side effect.

### A discrete execution account

1. Instantiate the declared arrangement for an execution: resolve/validate the description, establish record access, create live views and firing state, the bus and producer supervision. Record startup and schedule initial work.
2. Producers execute and submit emissions. They may overlap in time. Admission ordering resolves which pending emission is processed next; that order is recorded.
3. Validate the next event. Invalid emissions follow the specified recorded failure path rather than silently disappearing.
4. Assign its sequence and append it to the record. Call that event N.
5. Update subscribed views so their state reflects N.
6. Evaluate matching routes and stage their values. A trigger evaluated on N can use a value staged by N.
7. Evaluate relevant trigger predicates in the prescribed order against that same state. Apply firing policies/cooldowns. For an admitted firing, assemble and isolate the new input, record the decision through a queued control event, and schedule the producer invocation.
8. Process generated control events in FIFO generation order through the append cycle before admitting another payload event. Control events can themselves cause further recorded decisions.
9. Start scheduled work at the executor's scheduling boundary. Its emissions return to admission. Consult termination according to the lifecycle rules, including idle/quiescent conditions; pause, cancel or finalize when required.

Steps 3–8 explain the six-step append-cycle contract. Step 9 belongs to the surrounding execution loop; starting an async producer is not the same operation as deciding within a cycle that it should start. No await splits the synchronous snapshot used for views, routes and trigger input assembly.

### Worked conceptual trace

This is explanatory, not a byte-for-byte capture or a claim about exact sequence numbers:

| New fact | Projection / routing effect | Decision and ensuing work |
|---|---|---|
| Generator emits first item | Item count becomes 1; latest item changes | Threshold of 3 is false |
| Generator emits second item | Count becomes 2; latest item changes | Threshold remains false |
| Generator emits third item | Count becomes 3; route stages that item for processing | Once-policy trigger admits one firing and assembles Processor input |
| Runtime records the trigger firing and producer lifecycle | Those control facts also become visible on the bus | Scheduled Processor runs with the recorded input |
| Processor emits its result | Result views update | Any matching downstream rules are considered |
| Remaining work settles | No running work or eligible pending firing remains under the relevant policy | Quiescence policy permits finalization |

One can render this as a graph or as a step-through trace. These are complementary views of one computation. A future visualization should show the admitted event, as-of-event projections, staged inputs, firing decisions, pending work and resulting appended events. No new visualization product or debugger is authorized by this document.

### What the current code already reveals

At paused substrate `1479ab11`, `Bus.cycle` resolves a pending event, emits it, updates lifecycle accounting and subscribed views, stages routes, evaluates firing and drains the control queue. `Firing.evaluate` handles predicates, policies, input resolution, recorded firing and scheduling. `Bus._writer_loop` consumes admission, flushes scheduled work through Runtime and consults termination. `Runtime._drive` creates the live bus and supervisor.

The mechanism exists. Its full reading path is spread across these owners, with a bus-to-runtime back-reference and less descriptive local names. This is evidence for assessing legibility and ownership, not evidence that another execution engine is needed. The later concept-to-code map must distinguish the semantic sequence from helper extraction and exceptional paths.

## 5. State, concurrency and composition

A reusable topology description must not accidentally share live bus queues, projection state or firing state between executions. The runtime instantiates the live machinery. In that sense each execution has its own bus. Persistent cross-run history and continuation semantics require their own explicit contract; the recent refactor's changes there remain under review.

Producer input is established at instantiation. Routes affect future instantiations. Restoring a view from recorded history is different from sharing a live mutable view between runs. A frozen Python dataclass alone does not prove isolation of captured objects or callbacks.

Concurrent producer execution does not make the append cycle concurrent. Sequencing provides a consistent coordination snapshot. Recorded ordering supports reconstruction; it does not promise identical stochastic outputs on arbitrary re-execution. Replay guarantees must be stated at their actual supported level.

Two composition cases must remain distinct:

- Combine pieces into one topology, coordinated on one execution's bus.
- Run a substrate instance as a producer in an outer topology, with its own internal bus and an explicit typed export map.

Parent-linked session manifests are not automatically proof of either composition. The existing connected-fragment namespacing defect is a specific correctness gap to retain in the assessment, not grounds for discarding the whole abstraction.

## 6. The independent public foundation

Substrate must remain useful with no access to substrate-ui. A person should be able to learn its shapes, write a custom topology, use basic model adapters where useful, execute it, inspect its record and compose it using public documentation and supported imports.

Substrate-ui may someday be private or paid. That possibility is an architectural test, not a current instruction to change visibility, licensing or pricing. Private product code must not be necessary to understand or exercise public computational capabilities.

The daily-driver session is a sophisticated model harness built as a topology on substrate. Prompts, tools, history, language analysis and delegation can participate within such a topology. Complexity does not make them cease to be topology behavior. Some surrounding machinery also supplies persistence, process lifecycle, catalogs, transport and UI, but its boundary must be traced from actual responsibilities.

“Public foundation versus product” and “topology versus host machinery” are separate classifications. A private product may contain many topologies. A public example may contain a model adapter. We must not decide their identities from repository location or number of consumers.

The target is not to move everything out of substrate or put the entire session into its runtime. It is a complete public foundation with useful public examples, and a product building its own substantial capabilities on that foundation through comprehensible boundaries.

## 7. Examples must demonstrate computation, not just pass tests

The next product work includes developing examples into useful command-line demonstrations. This research does not claim the current examples are complete; README descriptions and deterministic fixtures are not sufficient evidence of a compelling live demonstration.

A small set should illustrate the breadth: a conversation with observable coordination, a game-theoretic interaction, a model/tool harness, concurrent candidates with adjudication, and a deterministic mathematical or simulation problem with an independently checkable result. Specific choices are not yet ratified. No scientific novelty claim is needed to show the computation honestly.

Each should have a runnable entry point, explicit inputs, an understandable topology, visible progress/results and an inspectable record. Deterministic mode supports repeatable verification; a real-model mode demonstrates actual backend integration where appropriate. Installation versus source-checkout access must be stated accurately. These examples should explain the public API without requiring private session code.

The shape correction comes before expanding these demos. Do not turn this requirement into unrelated feature work during the pause.

## 8. What the refactors taught us, and what they did not prove

The original builder made sequential assembly natural, but used repeated strings, weak input contracts and hidden mutable registration. Typed pieces and explicit references address real problems. The original design itself recognized a typed builder producing a public frozen value as workable. We can preserve typing without presuming direct constructors are the only valid authoring form.

A possible builder and direct composition interface must produce one validated representation with one executor. “Two views” does not imply automatic round-trip conversion of arbitrary Python source or closures. Compare concrete authoring examples before deciding.

The current refactor reduced the session assembly module from approximately 1,900 lines to 368 at the paused checkpoint. Useful extraction need not be undone. Nor should working Electron process boundaries, editor behavior or record-corruption safeguards be sacrificed to recover a clearer conceptual organization.

Conversely, passing gates and correct import direction do not prove conceptual fidelity. Earlier assessment documents overreached by drawing a replacement session-service hierarchy before tracing the actual topology. Their destination and rollback claims are provisional. The corrective process must not repeat that mistake with a new set of labels.

## 9. Next work, in order

1. Maintain this synthesized understanding and architecture-group breakdown as the starting point. Reconcile any substantive correction here before propagating it into cards.
2. Produce the concrete concept-to-code map: original and current definitions, the execution path for one event and one triggered producer, state ownership, public authoring surface, and session topology participation. Read the necessary original code; do not restart a broad architecture literature project.
3. Identify retained improvements and corrective moves from that map. Each move names its architecture group, concept, exact source scope and behavioral invariant. Separate API/record-semantic decisions from layout changes.
4. Establish the public-only example/harness proof and the compatibility obligations for the proposed boundary.
5. Only then replace the provisional ledger with a precise corrective change list and commit/hunk rollback manifests. No automatic return to the 41 old stage-6 rows.

This turn produces the synthesis and the architecture-group taxonomy. It does not claim to complete the full file inventory, the concept-to-code map, a verified new API, a live demonstration or an implementation plan.

## 10. Evidence and working-record location

Evidence read for the synthesis: both substrate READMEs in full; original `docs/specs/kernel_spec/v15.md` sections on purpose, append cycle, primitives, non-goals and composition; technical-spec topology-layer exclusions; current public exports, tutorial and examples README; the historical review's checkpoints; current `kernel/bus.py` execution methods, `firing.py::evaluate`, and Runtime construction/bootstrap/scheduling. Earlier assessment findings retain their stated limitations. No runtime suite was rerun for this document.

Canonical joint research home: `substrate-ui/process/planning/2026-12-13-substrate-and-substrate-ui-refactor/` in the `worktrees/modular-refactor/` pair. Canonical joint chronology: that UI worktree's root `BLACKBOARD.md`. The paired substrate worktree's `process/BLACKBOARD.md` receives a pointer and the applicable public-foundation/pause constraints. It remains the place for substrate-specific decisions when they occur; it does not hold a competing copy of this research.

These locations organize the current joint work only. They do not imply substrate's public documentation should depend on a private UI repository. Accepted explanations and public API contracts must ultimately live with substrate itself; this working synthesis is not a replacement for those public documents.
