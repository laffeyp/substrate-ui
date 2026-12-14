# Review: what the successive topology refactors gained and lost

2026-12-13. Assessment requested by the Architect. Implementation, builder dispatch and integration remain paused. This document proposes no automatic resumption, migration or rollback. Existing branches, cards and planning edits are preserved.

## Finding

There are real gains, but completing the current plan is not yet justified as the way to achieve the original goal. Typed building blocks, declaration/run-state separation and smaller responsibility-focused modules are useful. Replacing builder-style authoring and reorganizing topology ownership are separate choices; the gains do not establish that either choice was necessary or well executed.

The original builder was incomplete as a public model of a topology. That does not mean builder-style assembly was inherently wrong. The original research itself recognizes a typed builder returning a frozen public topology as workable. Its preference for direct constructors is an authoring tradeoff, not a prerequisite for typed pieces or modular Python.

The current session still constructs an actual `Topology`. The evidence does not show it has ceased being a topology at runtime. The concern is that its conceptual identity and boundary have become difficult to see through a package scheme organized partly by reuse and partly by application ownership. Import direction and passing tests do not settle that concern.

## Scope and evidence

Reviewed historical design and sequencing, the builder-removal plan, the December 5 audit and session-placement debate, the current master plan, selected historical and current production code, and the 41 stage-6 breakdown row identities. This is a targeted architecture review, not a claim to have reread every source file or independently revalidated every closed sprint.

Checkpoints, read with `git show` without changing checkouts:

| Checkpoint | Repository revision | Meaning |
|---|---|---|
| Before original refactor | substrate `c1d1878d5944f2edeb6775164cc2ca7ecda42a18` | Parent of stage-0 planning; production topology authoring still uses builders |
| Typed declarations introduced | substrate `115b4184` | Stage 3 typed pieces and lifecycle structs |
| First refactor audit checkpoint | substrate `c93b6c23`; UI `622d330` | December 5 audit's paired checkpoint |
| Session crosses repositories | substrate `0589df49` | Session package, tests and data leave substrate during master refactor |
| Current paused integration | substrate `1479ab11`; UI `c0ad485763b0237105334a6135413ce1d516924b` | Trees assessed, with existing uncommitted planning changes preserved |

Principal historical sources are in the original `substrate/` checkout:

- `process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-substrate-design-and-boundary-r4.md`, especially topology construction, alternatives, names/references, module organization and import cycles.
- Same directory: `SEQUENCE-2026-11-09-substrate-refactor.md`.
- `process/planning/2026-12-03-refactor-stage11-builder-removal/BREAKDOWN-2026-12-03-stage11-builder-removal.md`.
- `process/AUDIT-2026-12-05-refactor-stages-0-through-13.md`.
- `process/planning/2026-12-05-session-split-and-refactor-process-research/superseded/RESEARCH-2026-12-05-what-session-is-and-where-it-goes-r2.md`.
- `process/BLACKBOARD.md`, December 5 entries around lines 1592–1603. The later user reversal is essential; the superseded research is historical evidence, not current authority.

Current planning sources: [master plan](../2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md), especially sections 1–3 and rulings 1–4, and [breakdown](../2026-12-10-master-refactor/BREAKDOWN-2026-12-10-master-refactor.md).

## What was wrong before the first refactor

At `c1d1878d`, `src/substrate/kernel/topology.py` exposes registration methods on `TopologyBuilder`. Registration methods return `None`; producers, views and trigger targets are joined by repeated strings. A hidden mutable `Registration` holds the assembled structure and instantiated views. A topology factory returns a callable taking that builder, not a public inspectable topology value.

The actual ensemble at `src/substrate/reference/r1_ensemble.py` is quite readable as an assembly sequence: register each member, start it, register the adjudicator, add the candidate view, wire the quorum trigger, set termination. Its weaknesses are concrete:

- `starts="adjudicator"` must agree with a separately registered name.
- `ctx.views["candidates"]` and `KindBuffer("Candidate")` repeat names rather than referencing declared objects.
- Adjudicator input is recovered with `inp.get(...)` and defensive shape checks instead of a declared input contract.
- Introspection needs to execute the assembly procedure against a builder; public typed pieces are missing.

Those are reasons to introduce typed handles, typed inputs, a public topology value and fresh state per execution. They do not establish that incremental assembly should disappear. A builder could return typed handles and finalize to the same validated `Topology` that direct constructors create. That alternative would require design and evaluation; it is not implemented or proven by this review.

The original research's alternatives table calls such a builder “Workable; second choice.” Its argument for direct construction is that keyword arguments and local Python lists already serve the assembly role. That is a legitimate preference, but weaker than the claim that builders prevent typed connections or composition.

## What improved, and what remains unproved

| Area | Evidence of gain | Limit or unresolved issue |
|---|---|---|
| Named building blocks | Public `Producer`, `View`, `Trigger`, `Route`, `Fragment`, `Initial`, `Topology`; trigger targets reference producers | Public types alone do not prove a complete or convenient authoring model |
| Early checks | `Topology.__post_init__` rejects duplicate names, undeclared trigger targets and undeclared event kinds | Validation remains split between construction and lowering; `termination` is `Any` |
| Declaration versus execution | View factories and bus-owned firing state support fresh execution state | Frozen declarations are shallow: `baseline` is a mutable dict; captured Python state is not automatically immutable |
| Runtime responsibilities | Bus append/firing work and producer supervision have explicit owners in the first-refactor history | This benefit is independent of direct-constructor authoring |
| Current session modularization | Graph assembly, model execution, streaming, triggers, inputs and state have separate modules | A smaller file does not establish a good boundary; the full reading path matters |
| Dependency direction | Current substrate source has no imports of UI's `orchestration` package | A clean dependency graph can still use confusing classifications |
| Composition | `Fragment` and embedded runtimes make distinct composition mechanisms explicit | A directly reproduced fragment-namespacing defect breaks connected fragments; see below |

Physical line counts provide a useful corrective to the narrative:

| Session assembly module | Lines |
|---|---:|
| Before first refactor: `topologies/session/__init__.py` at `c1d1878d` | 1,892 |
| After first refactor: `session/topology.py` at `c93b6c23` | 1,922 |
| Current UI: `orchestration/session/topology.py` | 368 |

The first refactor did not solve the large assembly-file problem at that checkpoint. The current refactor has reduced it substantially. Current `orchestration/session/` contains 12 Python files totaling 2,510 lines; its largest is `driver_stream.py` at 433 lines. These are physical counts, not equivalent-scope code-reduction measurements: responsibilities also moved outside the package, and behavior evolved between checkpoints.

The old registry was also large: 1,891 lines at the pre-refactor checkpoint and 2,182 at the first-refactor audit checkpoint. Reinstating the old tree wholesale would reinstate substantial problems.

## The topology boundary has been disputed repeatedly

The original r4 design distinguishes a session topology from service concerns, but places both in a unified top-level `substrate/session/`. Its non-topology list includes the registry, workspace utility, run operations and application opener/parser; it does not classify the session topology as non-topology.

December 5 research and blackboard entries record that sprint 524 justified a move with the fabricated quotation “session is not a topology.” It also introduced layer-direction problems and was reverted. The user then selected a split topology/service layout, and subsequently explicitly reversed that choice to follow r4's unified session package. Both decisions must be read; quoting the earlier selection alone would repeat the historical error.

The December 10 master plan makes a new separation: reusable topologies go under `substrate/agents/patterns/`, while program topologies and launch operations go under UI's `orchestration/applications/`; session lives under `orchestration/session/`. This was an explicit plan choice, not an accidental builder move. Explicit planning does not make the choice correct against the Architect's renewed intent.

Three classifications have become entangled:

1. **What it is:** topology, producer, service, launch adapter, manifest, tool or test scenario.
2. **Who uses it:** one program, several topologies, examples or research.
3. **Who owns its state and lifecycle:** one runtime, a session service, a daemon or a window.

Reuse can inform distribution; it cannot replace the answer to what the object is. Being launched as an application does not stop a graph being a topology. Conversely, an application opener is not necessarily a topology just because it starts sessions.

The current application package demonstrates the distinction. `fanout_review.py` builds a topology using the reusable code-review topology. `builders.py` resolves inputs and drivers and selects factories. `pair_coding.py` returns two session manifests with delegation instructions and a parent link; it does not itself return `Topology`. That composite predates this refactor, so this review does not claim the refactor converted a formerly explicit graph into manifests.

## Where the current session boundary remains questionable

`orchestration/session/topology.py` is still the explicit wiring point and returns `Topology`. Its producers, triggers, views and initial events remain visible there. Importing reusable pieces from another repository is not by itself a topology-boundary violation.

But its configuration carries both graph parameters and host collaborators: MCP channels, a background task table, run-ending access, workspace/session identity, a run specification, driver choices and presentation-related settings. The graph also calls `compose_run` for a run-specific fragment. The original design proposed accepting an already composed fragment to remove that dependency; the current source still knows this particular composition operation.

That is a concrete seam to assess. The review should ask which collaborators are necessary producer capabilities, which are graph configuration, and which belong solely to the host assembling and running the graph. Simply moving all of them to another repository does not answer it.

The Architect's suggested `substrate-ui/session/` is a credible coherent feature home. It could contain the topology and its local pieces with a clearly distinguished service. The precise Python import root remains a design choice; this review does not ratify a fresh directory migration.

Reusable agent topologies also need an explicit scope decision. They are specializations built with topology machinery. They may be distributed with substrate as a clearly named optional library, or live with agent applications; reuse alone does not make them kernel primitives. If substrate's intended public scope is topology machinery alone, the current agent-library layer exceeds that scope and should be reconsidered explicitly.

## Harness flows are a different concept

`harness/flows/flow.ts` defines test scenarios with declared tags, a context, and records/defects returned from execution. It is not the session graph and does not implement the substrate topology abstraction. The naming may obscure the tree, but the presence of `flows/` is not evidence that a production topology was split into test files. Evaluate harness readability separately from production topology ownership.

## Composition claim checked against actual code

At paused substrate `1479ab11`, a read-only Python probe constructed two producers and a trigger from the first producer's event to the second. It put them in a `Fragment`, called `namespaced(LEFT)`, and used the returned pieces to construct a topology.

Observed output:

```text
renamed producers: ['left-seed', 'left-sink']
trigger target: sink
ValueError: trigger left-sink-on-message: starts undeclared producer sink
```

`Fragment.namespaced()` replaces each producer's namespace and each trigger's namespace independently; it does not rebind `Trigger.start` to the replacement producer. The inspected original-checkout test `test_fragment_namespaced_prefixes_derived_names` checks a producer and view's names, with no connected trigger. It does not prove connected-fragment composition. This review does not claim to have inspected every current composition test.

This is a demonstrated gap between a central design claim and the implementation. It is not proof that all composition is broken or that the old builder was universally better. No fix was made during this assessment.

## Why the process did not settle architectural quality

The December 5 audit reports broad test success and agreement with most planned stages. It also explicitly leaves some evidence incomplete: parts of the specification were not read, the packaged harness was not run, and some conclusions use “likely” without the corresponding source search. Its acceptance of the surviving `Registration` layer also records a deviation from literal builder-removal goals.

Earlier, commit `a12f1062` records stages 6 and 7 being executed from summaries without reading the original plan, an incomplete stage being called complete, and stage 7 being reverted. This is relevant history, not evidence that every later builder failed similarly.

The current working agreement also records that generated cards 18–198 omitted required contract sections. The checks they did run still provide evidence about their specific assertions; they do not substitute for the missing architectural review.

As supervisor, I treated plan conformance and passing checks as stronger evidence for the target architecture than they are. The correction is to test the target against the Architect's original purpose before dispatching more cards. Smaller builders and model escalation can improve local execution, but cannot repair a mistaken system decomposition.

## Recommended disposition

Preserve the demonstrated typed-piece and runtime-state improvements, current coherent module extractions, and the Electron improvements the Architect finds legible. Do not roll back the whole refactor. Do not continue the 41 stage-6 rows merely because their dependency order is ready.

Reopen three decisions independently:

- **Authoring:** compare the original builder sequence, current direct construction, and a typed builder producing the same public topology. Use the same small connected topology and the same representative session slice. Evaluate readability, explicit connections, diagnostics, introspection and repeated execution. No automatic builder restoration.
- **Topology ownership:** identify each actual topology and its cohesive local package. Distinguish that graph from manifests, launchers, persistence and UI integration. Preserve its identity regardless of deployment home.
- **Distribution scope:** decide whether substrate exports only general topology machinery or also an explicit agent-topology library. Then determine package boundaries; do not infer the scope from current imports or number of consumers.

Before a revised implementation plan is considered sound, it should make these concrete reading tasks straightforward: find a topology's complete wiring; follow one input through its producers and views; identify where its per-run state lives; explain composition without hidden rebinding; instantiate it with explicit capabilities; and locate the host that persists, starts and stops it. Representative behavior and record checks then validate the implementation of that design.

This review supports a correction of direction, not a verdict that every refactor change was harmful. The central gain to keep is explicit, typed, modular topology code. The central question to reopen is whether the chosen authoring and package scheme makes that topology easier to understand as a whole.
