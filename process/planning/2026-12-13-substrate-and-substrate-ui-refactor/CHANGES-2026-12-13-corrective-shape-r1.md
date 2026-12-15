# Corrective changes derived from the concept-to-code map

2026-12-13. Proposed corrective list, not execution cards. No implementation or rollback is authorized by this list. Replaces the earlier ledger's presumption that entire architectural categories should be rolled back. The current map supports preserving much of the engine and improving its representation; repository-placement decisions need the additional evidence named below.

## Architecture groups first

| Group | Named pieces | Named moves |
|---|---|---|
| Public topology authoring | Typed pieces, Topology, builder/direct assembly, validation | Extract Class/Function, Replace Primitive with Object, Rename/Move declarations |
| Runtime execution | Bus append cycle, Firing, ProducerSupervisor, Runtime lifecycle | Rename Function, Extract Function, Move Field/Function to its actual owner |
| Record machinery | Sequence, write/read, recovery, replay | Preserve; no storage rewrite to support cosmetic organization |
| Session consumer | Declared graph, local producers/projections, supplied capabilities, host construction/dispatch | Move Function/Module only after responsibility mapping; preserve topology behavior |
| Public distribution | Supported API, adapters, examples and CLI | Consolidate documented entry points; separate demo launch from core semantics |
| Standard UI/hosts | Components, document state, Electron processes, transport | Preserve established work; adjust boundary adapters only if justified |

## Change units

| ID | Exact starting scope | Proposed correction / retained gain | Prerequisite and acceptance evidence |
|---|---|---|---|
| C01 | substrate `kernel/{producer,envelope,view,trigger,route,termination,topology,runtime,bus}.py`, public `__init__.py`, API docs | Make all nine conceptual elements plus Topology/Runtime directly discoverable. Preserve existing types. Give Predicate an explicit conceptual home; explain Event payload versus envelope, and record versus Bus. Choose a minimal public module layout before moving callers. | Public reading map with no unnamed concept or second definition; import compatibility decision. Do not decide between flat modules and sibling packages by line count. |
| C02 | `kernel/bus.py::cycle`, `_emit`, `_append`, `_evaluate_firing`; `payload_resolution.py`; `firing.py::evaluate` | Expose the six stages with descriptive names and a short orchestration method. Preserve subscription indexing, sequencing, record-before-counter advancement, synchronous snapshot and failure paths. | Compare old/current sequence from MAP section 3. Existing ordering/failure tests and a captured cascade must remain equivalent. Avoid pointless wrappers; retain useful inline clarity. |
| C03 | `Bus._writer_loop`, `_emit`, `_view_failure`; Runtime phase/result fields; `RunTerminator` and supervisor | Resolve specific cross-owner writes and make the boundary between deciding, scheduling and executing obvious. Keep Firing and ProducerSupervisor extractions. | Field-by-field writer/caller inventory before edits. Cancellation, mid-cycle terminal failure, quiescence and cleanup observations. No generic execution-context framework by default. |
| C04 | `Topology`, `Initial`, `Fragment`, `Registration`, old `TopologyBuilder` at c1d1878d | Compare a typed incremental builder with direct composition over the same representation. Restore builder authoring only if the example supports it; do not restore old strings or mutable-policy coupling. | Same connected example and validation cases in both forms; equivalent names/records and isolated repeated execution. A builder prototype remains design work until selected. |
| C05 | `Fragment.namespaced`, Trigger.start, View/Slot references and closures | Repair connected composition as its own defect unit, independently of module layout. | Preserve reproduced undeclared-producer failure as a red case; include connected routes and captured view access. Choose explicit rebinding/factory semantics; do not pretend shallow dataclass replacement handles arbitrary closures. |
| C06 | UI `orchestration/session/`, `prompts/`, `language/producer.py`, `skills.py`, vocabulary and tool capabilities | Restore a readable cohesive home/read path for the session topology, retaining smaller modules. Keep prompt/skill/model/tool/language behavior identified as topology participation. | Trace remaining producer capabilities and source ownership. Select package destination after the map; no automatic whole-session move across repositories. Existing turn/analysis/interrupt records remain valid. |
| C07 | UI `opening/from_manifest.py`, `turns/dispatcher.py`, registry and sessions owners; 36 SessionConfig fields | Make topology construction and host persistence/dispatch distinguishable without excluding substantive harness behavior from the topology. | Resolve alias/forwarding and capability uses left by field TSV. Headless session exercise through public runtime; preserve product behavior and explicit lifecycle decisions. |
| C08 | substrate `agents/` adapters/patterns, `examples/`, CLI, tutorial, packaging | Establish a complete public-only author experience and a clear topology collection with usable CLI demos. Keep model adapters and existing topology implementations. | Isolated substrate-only install/checkout proof, deterministic harness then optional real model; choose demo/package inclusion explicitly. No UI imports or private fixtures. |
| C09 | `kernel/run_start.py`, `external_event.py`, UI `runs/run_sequence.py`, related vocabulary and records | Separate the recent run/record semantic changes from shape corrections. Neither retain nor revert them merely to match a directory design. | Before/after continuation and finalization traces, stored-record compatibility decision, paired consumers. This is behavioral design, not a Move Function card. |
| C10 | Master plan, import contracts, naming/size checks, pending stage-6 branches | Replace only the assumptions contradicted by the accepted model; preserve genuine safety checks and independently justified behavior fixes. | Every pending unit maps to a chosen correction or retained behavior. No old stage-end closure; no automatic deletion of substrate_boundary or compatibility surfaces. |

## Sequence and stopping points

First settle C01's conceptual/public surface and C04's authoring comparison as concrete examples; complete the remaining session capability trace for C06–C07. C02–C03 can then be designed against those stable meanings while retaining the current engine. C05 is an independent defect but remains paused with other implementation. C08 validates the public boundary. C09 requires its own semantic decision and must not be smuggled into a structural change. C10 follows the selected changes.

Before dispatch, turn each selected unit into a bounded card with exact files, context, preserved behavior and observation. Before any revert, produce the commit/hunk/dependency manifest described in the earlier breakdown. This document supplies concrete scopes and correction intents, not yet safe git-revert instructions.

## What is no longer justified by the evidence

- Reinstating the old RunState bag or moving the writer loop solely because the original tree was smaller.
- Throwing away typed pieces to recover builder syntax.
- Classifying prompts, language analysis or tools outside the topology because they are substantial.
- Reverting the whole session repository move without tracing the product's actual dependencies.
- Rewriting correct record storage as part of making the Bus easier to read.
- Adding a large new abstraction merely to replace a runtime back-reference.

Standard web/editor/Electron work remains preserved unless a concrete boundary adapter must change. No product source has been changed by this map or list.
