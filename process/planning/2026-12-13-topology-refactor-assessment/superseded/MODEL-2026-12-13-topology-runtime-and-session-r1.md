# Topology, runtime, session program and UI

2026-12-13. Foundational model following the Architect's correction. Companion to the preserve/reopen/rollback breakdown. This supersedes the December 10 master plan as the proposed conceptual basis for further design; it is not an implementation authorization or a ratified replacement vocabulary. The pause remains in force.

## The purpose

Substrate supplies the building blocks for describing a topology and the runtime that executes it. It runs without a UI. It includes basic model adapters and runnable demonstrations so that the abstraction is usable as a small standalone program, rather than only through substrate-ui.

A topology describes a program: its producers, events, connections, projections, input assembly and execution policies. A runtime executes that description. A session is a richer program built using those facilities. Substrate UI provides views and controls over that program, with host and transport layers between the window and execution.

“Everything is a topology” is not a useful description of those layers. Nor does “application” replace the identity of a topology that an application uses.

## The two primary concepts

**Topology** is the authored description. Its local pieces and connections have one intelligible home. A reader can find the complete assembly without reconstructing it from a launcher, daemon routes or window components. Shared adapters and genuinely shared building blocks may be imported; one home does not mean one giant file or copying every dependency.

**Runtime** is the executor. Given a topology, explicit capabilities and execution settings, it creates the live execution state, starts and supervises producers, orders events, updates views, evaluates triggers, stages routed values, handles cancellation and termination, and produces the record and result.

The current name `kernel` contains both the author-facing topology language and execution machinery. Calling that whole package “the runtime” would still hide the declaration/execution distinction. The proposed public organization makes `topology` and `runtime` visible siblings. Whether a private umbrella remains named `kernel` is secondary and must not introduce a third competing public concept.

## Where the bus comes from

A topology has bus semantics: the ordering, subscriptions, routes and projections on which its program depends. Each running instance needs its own live bus state. The runtime creates that instance when it instantiates the topology; the topology value should not retain a shared live queue across executions.

This is the proposed meaning of “the topology brings its bus”: its execution has a bus belonging to that execution, rather than using a process-global bus or a UI-owned bus. It does not require a topology author to manually construct an asyncio queue. Whether authors can supply a bus policy is an open API question; no configurable bus framework is proposed here.

Current evidence: `kernel/runtime.py::_drive` lowers the topology, opens the record, constructs `Bus(reg, record, self, ...)`, and creates `ProducerSupervisor`. `kernel/bus.py` says it owns the single append cycle but also reads and writes runtime-owned fields through a runtime back-reference. The execution instance already exists; its internal ownership needs clarification, not a new execution engine by default.

Composition has two distinct cases. Combining pieces into one topology gives one execution and one bus. Embedding a separately executed topology gives an inner execution and bus, with explicitly declared events exported to the outer one. A parent link between session manifests is not by itself either form of graph composition.

## Building blocks: declaration and live meaning

This table maps the existing conceptual vocabulary; it does not invent additional primitive tags or change record schemas. Each building block needs a discoverable module or package, including a small module when that makes the public concept explicit.

| Concept | What the author describes | What exists while running | Current implementation to preserve or assess |
|---|---|---|---|
| Event | Typed payload kinds admitted by the program | Emissions and ordered envelopes, including runtime lifecycle events | `kernel/envelope.py`, `lifecycle.py`, encoding and kind definitions |
| Producer | Typed input/output behavior and supplied capabilities | A supervised invocation with identity, input, cancellation and budget | `kernel/producer.py`, `supervisor.py` |
| Bus | The program's ordered event-processing semantics | One live admission/append cycle per execution | `kernel/bus.py`, `firing.py`, `subscription_index.py` |
| View | Projection definition and subscriptions | Fresh projection state, restored where required | `kernel/view.py`, standard `views.py` |
| Predicate | A condition over event/context/projections | Evaluation under the execution's rules | Currently folded into `kernel/trigger.py`; restore conceptual visibility |
| Trigger | When and with what input to invoke a producer | Firing state, cooldowns and scheduled work | `kernel/trigger.py`, `firing.py`, `producer_input.py` |
| Route | Which values feed a named input slot | Staged values for later input assembly | `kernel/route.py`, bus staging |
| Termination policy | When to pause, finish or cancel other work | A decision acted on by the executor | `kernel/termination.py`, `run_terminator.py`, `run_finalisation.py` |
| Run record | The persistent execution history contract | Ordered durable frames and referenced blobs | `kernel/log/`, `record_views/`, `replay.py` |

Topology assembly also needs initial invocations, fragments, explicit external inputs and composition. These are authoring facilities around the pieces. They need to be named without pretending every helper is another runtime primitive.

## Two authoring forms, one program

Builder-style assembly and direct object composition should, if both are retained, produce the same public topology description. They must share validation, runtime semantics, introspection and naming rules. There must not be a builder-only engine and an object-only engine.

Illustrative API only; these are not existing callable signatures:

```python
# Incremental authoring
builder = TopologyBuilder()
source = builder.add_producer(source_definition)
sink = builder.add_producer(sink_definition)
builder.add_trigger(on=Message, start=sink, input=message_input)
builder.add_initial(source, initial_input)
topology = builder.build()

# Direct authoring: same definitions and resulting description
topology = Topology(
    producers=(source, sink),
    triggers=(Trigger(on=Message, start=sink, input=message_input),),
    initial=(Initial(source, initial_input),),
)
```

A builder is a temporary assembly object; a completed topology is the program description. The builder can return handles to actual typed pieces. Mutating a builder after `build()` must not mutate a previously built program. Direct and builder forms need an equivalence demonstration, including names and records, before adoption. Arbitrary Python closures cannot generally be serialized or round-tripped; “two views” initially means two authoring forms over one representation, not automatic source-code conversion.

## The layers from the window down

```text
Window views and controls
    issue commands; render program state and records
Window/host transport and daemon endpoints
    carry commands, events and failures; own process/connection concerns
Session program interface and lifecycle
    open, send input, interrupt, resume, end; persistence and session identity
Session program's topology and capabilities
    explicit graph; model/tool behavior; prompt/history policy; local projections
Substrate topology description and runtime
    general building blocks and execution; no knowledge of windows or sessions
```

These are responsibilities, not a mandate for five new directories or five new interfaces. A simple layer may be one module. The session program must be usable without Electron; model calls can use a deterministic adapter for its standalone proof.

The session program's topology owns the graph. Its producers may use model/tool capabilities. Session service code owns manifest persistence, identities and coordination across executions. Window attachment is a view relationship, not the definition of session existence. Explicit session-end behavior, window-close behavior and crash cleanup must remain distinct decisions.

Current `orchestration/session/topology.py` really returns `Topology`; that fact remains true. The correction is that the **whole session program** is more than that graph. `SessionConfig`, `opening/`, `turns/`, `registry/`, `prompts/`, `drivers/`, delegation and run operations expose the larger program that the previous “session is a topology” shorthand obscured.

## Proposed distribution boundary

| Distribution | Includes | Does not own |
|---|---|---|
| substrate | Topology pieces, assembly/composition, runtime and record facilities; basic model adapters; a small runnable topology/demo collection | Window state, UI controls, session catalog, workspace product policy, application-specific prompt settings |
| Session program, initially housed coherently in substrate-ui | Session graph, its local types/projections, model/tool capabilities and policies, persistence/lifecycle interface | General execution semantics; Electron widgets |
| substrate-ui presentation and hosts | Window/controller/view code, Electron hosts, transport, daemon adaptation to the program interface | A second implementation of the session graph or runtime |

The session program is a conceptual layer even if shipped in the same repository as the UI. A new third repository is not required. `substrate-ui/session/` is the leading feature-home candidate; choose the import/package details after mapping the existing program responsibilities. General reusable topologies and demos belong in an explicitly named topology collection; model adapters are adapters, not a justification for putting all agent programs into a generic `agents` layer.

## Proofs required before code restructuring

1. A small topology runs from a standalone command with no UI import, using deterministic input and optionally a real model adapter.
2. Its complete wiring and every conceptual building block are discoverable directly in source.
3. Builder and direct authoring, if both chosen, yield equivalent validated graphs and execution records under controlled identity/time inputs.
4. Two executions of one description share no bus, view or firing state.
5. Connected fragment composition preserves producer/view/route references; nested execution declares its event bridge.
6. A headless session exercise traverses open, input, output, interrupt and resume through the program interface.
7. Window views and controls use that interface without defining a competing graph or run lifecycle.

Exact session/run/record continuation semantics remain a separate reopened decision. Existing data and fixtures must be read under their actual version; returning to basics does not authorize rewriting historical records.
