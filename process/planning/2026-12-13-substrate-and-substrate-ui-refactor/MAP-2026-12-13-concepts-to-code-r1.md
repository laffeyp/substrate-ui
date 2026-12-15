# Concept-to-code map: original and current substrate, with the session boundary

2026-12-13. Follows the software-shape synthesis r1. Read-only comparison; no source implementation or rollback. Original substrate checkpoint: `c1d1878d`; current paired integration: substrate `1479ab11`, substrate-ui `c0ad4857`. Historical paths below are relative to `src/substrate/` at the original checkpoint; current substrate paths are relative to its `src/substrate/`. UI paths begin `orchestration/`.

## 1. Architecture groups and named moves

This map covers the custom core and its session consumer. The synthesis's ordinary UI/Electron groups remain preservation candidates and are not reaudited here.

| File group | Architecture and named pieces | Applicable moves |
|---|---|---|
| Authoring Python | Typed host-language declarations: Producer, Event, View, Predicate, Trigger, Route, TerminationPolicy, Topology; initial invocations and composition | Extract Class/Function; Replace Primitive with Object; expose conceptual module homes |
| Execution Python | Single-writer event processing: admission, sequencing, projections, routing, firing, scheduling, supervision, termination | Rename Function; Extract Function; Move Field/Function only after identifying the true state owner |
| Record Python | Append-only storage and replay: encoding, framing, segments, blobs, locks, recovery, read models | Preserve current extraction and integrity checks; separate storage mechanics from lifecycle decisions |
| Session topology Python | Substrate composition: model/tool loop, prompt and skill producers, state views, optional analysis, ending rules | Preserve graph and local helpers; regroup by actual participation rather than generic service labels |
| Session host Python | Composition root, catalog/repository, execution dispatch and transport-facing capabilities | Separate construction from execution; preserve ownership without declaring topology behavior to be a host service |

## 2. Fundamental concepts, before and now

| Concept | Original implementation | Current implementation | Finding / disposition |
|---|---|---|---|
| Producer declaration | `protocols.py` producer protocol; `kernel/topology.py::ProducerKindReg`, `TopologyBuilder.producer_kind` | `kernel/producer.py::Producer`, `Body`; `kernel/registration.py::ProducerKindReg` | Keep typed declaration. Distinguish declaration, body and live invocation in explanation. |
| Event | `types.py`; runtime lifecycle payloads and names in other root modules | `kernel/envelope.py`; `kernel/lifecycle.py`; `kernel/kinds.py` | Keep separation of payload/envelope/lifecycle; establish a visible Event entry rather than inventing a replacement event type. |
| Bus | No named Bus class in old kernel tree: `kernel/sequencer.py::AppendCycle` plus shared `RunState` and Runtime writer loop | `kernel/bus.py::Bus`, `kernel/firing.py`, subscription index and payload/input helpers | Naming Bus is a gain. Old append-cycle sequence was already explicit. Preserve the cycle, improve its reading path. |
| View | `protocols.py`; concrete projections in `kernel/views.py`; builder stores live views | `kernel/view.py::View` declaration with factory/decoder; standard `views.py`; live instances in Registration | Keep typed handles and fresh view creation. Explain declaration versus materialized projection. |
| Predicate | Callable in `TriggerReg`; evaluation in `AppendCycle._eval_triggers` | Type alias and context in `kernel/trigger.py`; evaluation in `Firing.evaluate`; recipes in `predicates.py` | Concept exists but its public home is obscured by Trigger. Small explicit conceptual home is justified. |
| Trigger | `TriggerReg` and builder method; policies in `kernel/triggers.py` | Typed `Trigger`; policies/context in `kernel/trigger.py`; mutable firing state in `Firing` | Keep producer references and execution-owned state. No return to strings or shared Once state. |
| Route | `RouteReg` and builder method, string slot; `AppendCycle._stage_routes` | `kernel/route.py::Route`, `Slot`; `Bus._stage_routes` | Keep typed slot. Preserve routing-before-firing and next-instantiation input semantics. |
| TerminationPolicy | `kernel/policies.py`; consultation/cancellation/finalization methods on Runtime | Declaration in `kernel/termination.py`; recipes in `termination.py`; execution in `run_terminator.py`, `run_finalisation.py`, supervisor | Keep useful helper separation; make declaration/decision/action distinction explicit. |
| Run record | `record/record.py`, framing/blob/locking helpers; sequence assigned by AppendCycle | `kernel/log/record_writer.py`, `record_reader.py`, other log helpers; sequence assigned by Bus | Preserve integrity and split readers/writers. Record/run lifecycle decisions are separate. |
| Topology | Callable executed against `TopologyBuilder`; `build()` returns mutable Registration | `kernel/topology.py::Topology`, `Fragment`, `Initial`; `to_registration()` lowers | Typed public value is useful; builder authoring can target it. Existing Registration is not an independent computation model. |
| Runtime | `kernel/runtime.py::Runtime`: creates builder, state, cycle and tasks | `kernel/runtime.py::Runtime`: lowers description, opens record, creates Bus and ProducerSupervisor | Same execution role. Preserve useful extraction; do not rewrite engine because API names change. |
| Composition | `kernel/composition.py` embedded execution; ad hoc builder assembly | `composition.py` embedded runtime; `Fragment`/`as_fragment`/`namespaced` | Explicitly distinguish same-bus assembly from nested execution. Connected namespace failure needs its own repair. |

Original builder `build()` claims to freeze but returns its mutable registration. Original `Once` stores `_fired` on the policy object; current policy admits against execution-owned sets. These are concrete reasons not to reinstate the old implementation wholesale.

The nine-file original kernel was not a complete picture: Events, protocols, encoding and record facilities also lived outside it. A smaller directory listing was not necessarily a more faithful conceptual structure.

## 3. The same append cycle before and after

| Execution operation | Original source | Current source | Preserve / make visible |
|---|---|---|---|
| Assemble executable declarations | `Runtime._drive`: create builder, call topology, `build()` | `Runtime._drive`: `topology.to_registration()` | One validated input to execution; authoring form is separable |
| Create per-execution machinery | `_new_run_state`, `AppendCycle(...)` | `Bus(...)`, `ProducerSupervisor(...)`, terminator | No shared mutable declaration/run state |
| Record startup and schedule initials | `Runtime._bootstrap` | `Runtime._bootstrap` with `opening_frames` | Startup is itself recorded and initial causality retained |
| Submit producer output | `Runtime._submit_emission` | `Bus._submit_emission`, called by supervisor | Admission/backpressure is distinct from appending |
| Consume admission | `Runtime._writer_loop` | `Bus._writer_loop` | One writer; payload admission and internal control queues differ |
| Resolve/validate event | `AppendCycle._resolve` | `payload_resolution.resolve_pending` from `Bus.cycle` | Invalid-event and blob behavior preserved |
| Sequence and append | `AppendCycle._emit` | `Bus._emit` -> `_append` -> RecordWriter | Advance sequence only after successful append |
| Update views | Explicit loop in `AppendCycle.cycle` | Explicit indexed loop in `Bus.cycle` | Same as-of-N state; indexed matching must retain relevant order |
| Stage routes | `AppendCycle._stage_routes` | `Bus._stage_routes` | Staged values available to firing on the same event |
| Evaluate and resolve firings | `AppendCycle._eval_triggers` | `Bus._evaluate_firing` -> `Firing.evaluate` -> `producer_input` | Predicate, policy, input and recorded decision remain distinguishable |
| Drain generated control events | End of `AppendCycle.cycle` | End of `Bus.cycle` | FIFO generation order, full cycles, before another admitted payload |
| Start scheduled producer tasks | `Runtime._flush_scheduled` and `_producer_task` | Runtime forwards to `ProducerSupervisor.flush_scheduled`; supervisor task method | Scheduling a firing is not executing its async body inside the atomic cycle |
| Consult ending rules | `Runtime._consult_termination`, related helpers | `RunTerminator`, finalization helpers and supervisor | Separate decisions from cancellation/task cleanup and final record writes |

The current cycle is recognizable and materially similar to the original, not missing. Its discoverability is weakened by the surrounding reading path and responsibility overlap. `Bus._emit` updates Runtime's last/final-event fields; `Bus._writer_loop` reads Runtime's phase and calls its task-flush and terminator. That is a concrete ownership question. It does not, by itself, justify adding an interface or replacing the loop.

A proposed legibility edit should start with a short, truthful orchestration method exposing the stages. Suggested names such as `append_event`, `update_views`, `stage_routes`, `evaluate_triggers`, `drain_control_events` are candidate spellings, not new contracts. Preserve terminal-mid-cycle behavior, view failures, invalid emissions, input failures and queued cascades. Moving code into six methods is useful only if the resulting call path is clearer.

## 4. State-owner map

| State | Original home | Current home | Assessment |
|---|---|---|---|
| Admission queue, credits, control queue, sequence, staged routes | RunState | Bus | Coherent move; preserve |
| Trigger fired/seen/cooldown/quarantine bookkeeping | Policy objects and RunState | Firing | Strong improvement; preserve |
| Live tasks, instance lookup, cancellation reasons | RunState, operated on by Runtime | ProducerSupervisor | Strong improvement; preserve |
| View projection state | Registered view instances | Fresh instances in Registration, updated by Bus | Keep isolation; Registration mixes execution instances with registration metadata |
| Run identity, phase, result, open resources | RunState and Runtime | Runtime and helpers | Preserve lifecycle behavior; inspect cross-owner writes before changing ownership |
| Durable history and blobs | RecordWriter/storage helpers | Split record writer/reader/storage helpers | Preserve corruption protections and compatibility |

## 5. Session: a real topology, shown by its wiring

Current `orchestration/session/topology.py` is 368 lines. It constructs producers, registers their views/triggers, starts the prompt producer, chooses termination and returns `Topology`. It does not specify Routes in that return; it builds inputs primarily from events and Views. A topology need not instantiate every primitive to be a topology.

| Behavior | Actual declared mechanism | Current local code |
|---|---|---|
| Start and initial prompt | Initial prompt Producer; RunStarted triggers session-started Producer | `topology.py`, `lifecycle.py`, `prompts/session_prompt_producer.py` |
| Accept ordinary user message | UserMessage triggers model when no pending prompt/skill work or ending condition applies | `triggers.py::model_on_message_trigger`, `trigger_inputs.py` |
| Apply setting changes / skills | Prompt and skill Producers; completion/failure events gate subsequent model start | Prompt-change, model-on-prompt and model-on-skill trigger factories |
| Call a tool | ToolCall triggers tool Producer with call identity, arguments and step | `tool_on_call_trigger`, `lifecycle.py::tool_state_factory` |
| Continue or wrap up after tool | ToolResult, relevant reply state and step budget select model continuation | `model_on_result_trigger`, `wrap_up_on_result_trigger` |
| Optional language analysis | Final ModelReply starts language Producer; completion/failure then starts Returned Producer | `language_on_reply_trigger`, `return_on_language_trigger`, `language/producer.py` |
| Return without analysis | Final ModelReply starts Returned Producer when analysis disabled | `return_on_reply_trigger` |
| Error / interruption | Model failure or model/tool cancellation triggers Returned; interrupt event triggers prompt fragment | Error, cancellation and interrupt trigger factories |
| End | User exit, turn cap or explicit request starts SessionEnded Producer | Three end trigger factories, `ending_message.py` |
| Pause or finalize | Returned pauses for UserMessage; SessionEnded finalizes; run mode adds ReportWritten ending | `session_termination`, `run_report.py` |

This is direct evidence that prompts, tools, analysis and turn progression are topology behavior. Extracting their implementations out of the assembly file does not remove them from the topology. A diagram or package map must keep that relationship visible.

The predicates read session projections including user-turn count, turn history and TurnState. `TurnStateView` folds events through `turn_state.advance`; `phase_is` reads that view. This is domain state derived from the record, not a second hidden scheduler merely because the type is called Phase.

## 6. The host boundary visible in current code

`orchestration/opening/from_manifest.py::topology_from_manifest` resolves a responder, builds tools, resolves context-window information, reads product defaults and constructs SessionConfig. This is a composition point supplying the topology, rather than the runtime's execution machinery.

`orchestration/turns/dispatcher.py::TurnDispatcher` coordinates catalog status, pending/running turns, record-damage checks and a topology factory; it uses substrate Runtime for execution. Catalog persistence, HTTP routing and window attachment are not made runtime primitives by this use.

The actual seam is therefore not “all session logic is services.” It is a declared session computation supplied with capabilities and configuration, plus surrounding code that selects, persists, starts and exposes it. Exact packaging still needs a file-level responsibility review; the return type alone does not decide where the whole feature lives.

The companion `SESSION-CONFIG-2026-12-13-map.tsv` covers all 36 configuration fields. It separates behavior parameters, external capabilities, identity/context and construction choices. These are analytical categories, not proposed subpackages. Consumer references in the TSV are lexical `config.field` references only; forwarding and aliases may require deeper tracing. No unreferenced field is declared dead on that basis.

## 7. Public boundary conclusions supported so far

Keep general execution, typed authoring, record facilities and basic adapters independently available. Keep public examples capable of demonstrating a custom harness without private session code. The daily-driver graph and its product-specific inputs/policies can remain a consumer of that foundation; they are still a topology.

The source supports these responsibilities. It does not yet prove that the installed public package is sufficient and pleasant for a third-party harness author. Public-only validation and a comparative builder example remain necessary. Likewise this map does not authorize either restoring the entire session to substrate or moving every reusable agent piece out of it.

## 8. Scope and verification

Direct source reads cover the old cycle and state, old builder methods/build, old runtime setup and method inventory, old policies/views excerpts; current typed declarations, registration, cycle/firing/runtime path; current session assembly and trigger factories; configuration and host composition/dispatch excerpts. Historical session module size and conversion are established by the earlier review; this round does not claim a full line-by-line comparison of both 1,900-line session versions.

This is a complete concept map for the named core concepts and the examined session execution path, not an exhaustive repository file audit. The TSV field coverage is checked mechanically. No production code or committed records changed. No new runtime test result is claimed. Follow the corrective change list for evidence still needed before implementation.
