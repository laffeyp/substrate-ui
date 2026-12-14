# Core ownership and preservation review

2026-12-14. Read-only review of the `refactor-staging/substrate` and `refactor-staging/substrate-ui` pair against FINAL edition 5 sections 1–4 and every row of final-state-r4/SYMBOL-MOVES.tsv. Original sdd-kit-3/AGENTS.md and FULL-AUDIT/CARD.md were read. The baseline is `refactor-baseline`; prior acceptance reports were not used as evidence. Paths below are relative to the staging pair unless stated otherwise.

## Result

No executable ownership, extraction, or execution-semantic discrepancy was found in the reviewed core. All 24 explicit symbol moves preserve their baseline AST, after applying only the eight specified Bus method spelling changes. A separate comparison covered 113 existing top-level classes/functions in public producer, view, predicate, topology, termination, runtime, Event, Bus, Route and Trigger destinations: no body changes after import relocation, docstring removal, and the prescribed Bus renames. Ctx was checked separately at its extracted destination. This is evidence about the inspected implementation, not a claim that all repository obligations or all preexisting defects pass.

## Concrete documentation discrepancy

**CORE-DOC-1 — low severity, stale source-level ownership descriptions.** The executable owners are correct, but these current explanatory strings still identify retired owners:

- `substrate/src/substrate/runtime/execution.py:8` names `substrate.kernel.bus.Bus`; line 10 names `substrate.kernel.supervisor.ProducerSupervisor`.
- `substrate/src/substrate/runtime/run_terminator.py:6` names `substrate.kernel.bus.Bus`.
- `substrate/src/substrate/runtime/producer_supervisor.py:18` names the removed Bus method `_submit_emission`.
- `substrate/src/substrate/termination/recipes.py:6` points readers to `kernel/policies.py` for TerminationPolicy.
- `substrate/src/substrate/runtime/lifecycle_events.py:8` describes emit sites in `kernel/bus.py` and `kernel/runtime.py`.
- `substrate/src/substrate/runtime/__init__.py:3` describes this package as owning the topology builder, policies, views and embedded composition, which now have their own conceptual homes.

Required correction: update these explanatory strings to the actual final owners and `submit_emission`. This is a documentation inconsistency with the legibility goal of sections 1–2, not evidence of a second engine or a runtime failure. The text in `substrate-ui/topologies/session/termination.py:24` also cites `kernel/policies.py`, but it is inside the intentionally unchanged `refuse_all_completed` error message; the explicit unchanged-symbol requirement explains its preservation. Do not silently change that observable message under a pure move card.

## Obligation evidence

| Obligation | Current evidence and result |
|---|---|
| Real primitive definitions, not empty owners or facades | Producer/Body/ContextBody are defined in `substrate/src/substrate/producer/definition.py:19`; Event/ProducerRef/BlobRef/Subscription and envelope construction in `event.py:19`; View in `view/definition.py:15`; Slot/Route in `route.py:18`; Trigger and policies in `trigger.py:25`; Bus in `bus.py:68`. Bodies match baseline. |
| Context/predicate split without circular ownership | `context.py:18` defines Ctx, imports Event support plus type-only Slot/View, and does not import Trigger. `predicate/definition.py:22` defines Predicate and retains completed; `trigger.py:20` imports Ctx and Predicate. Both explicit extracted symbols match baseline exactly. |
| Termination and lowering preserved | `termination/policy.py:20` defines Decision, TermContext, TerminationPolicy and quiescence; recipes are real definitions in `termination/recipes.py`. `topology/definition.py:71` retains Topology validation and lowering; `topology/registration.py:26` contains registration records, Cap, Budget and RegistrationError. Existing class/function bodies match baseline. |
| Deliberate auxiliary owners | Standard views, failure wrapping, embedded producer composition and Join have actual implementations in `view/standard.py`, `producer/failure.py`, `producer/embedded.py` and `topology/join.py`, all covered by the 113-definition comparison. Join remains composition using existing view/predicate machinery. |
| Lightweight internal package initializers | `runtime/__init__.py` contains only its docstring and `_support/__init__.py` only the license header; neither eagerly imports Runtime. Root facade exports TopologyBuilder and Registration. |
| Builder contract | `topology/builder.py:18` has all nine selected operations. Add operations append and return the identical supplied object; setters replace policy/copy baseline; build creates tuple snapshots and a fresh baseline dict and calls Topology. No run, registration shortcut, name lookup or parallel validation engine. `topology/__init__.py` and root facade export the same builder. |
| Single standardized executor and fresh Bus | `runtime/execution.py:145` creates Bus after registration, lock/record preparation and execution context setup, then creates ProducerSupervisor and enters `run_writer_loop`. No session module creates a live Bus at import time. CLI run/resume and UI dispatcher use this Runtime. Existing Runtime class body matches baseline after specified renames. |
| Append-cycle stages/order | `bus.py:165` resolves pending events, appends, tracks lifecycle, updates views inline, stages routes, evaluates triggers, resets in-cycle in finally and drains control FIFO recursively inline. All eight renamed method ASTs match baseline after only identifier replacement. Firing's `_append_control` callback field remains unchanged as required. |
| Real session assembly | `substrate-ui/topologies/session/definition.py:51` assembles triggers; `:92` constructs public Topology from actual producers, SESSION_VIEWS, triggers, Initial, termination, baseline and SESSION_EXTERNAL. Remaining top-level assembly bodies match the baseline. No fabricated routes module or new routing behavior. |
| Actual public library pieces | `producers.py:54` defines SessionProducers, and `:88`, `:134`, `:169`, `:209` build public Producer values. `views.py:273` onward constructs public View values and `:308` defines SESSION_VIEWS. `triggers.py:57` onward constructs public Trigger values with existing explicit identities. `predicates.py:17` onward contains the four extracted predicates. No local replacement primitive types are used. |
| Bus configuration and host timing | `bus.py:14` owns unchanged SESSION_EXTERNAL; `:24` owns unchanged 50,000 microsecond budget; `:27` creates `Runtime(record_root, persistent=True, budget_us=SESSION_PREDICATE_BUDGET_US)` without overriding other defaults. `turns/threads.py:109` installs the worker event loop before `:111` calls this factory. Dispatcher calls runtime.run at `turns/dispatcher.py:171` and runtime.resume at `:180`. |
| Session termination/configuration | Both functions in `termination.py:18` and `:29` match baseline AST exactly. SessionConfig has 36 fields, and its entire class AST matches baseline. |
| Session extractions preserve implementations | All SessionProducers, seed_warning_of, core_producers, prompt_producer, fragment_producers, session_producers, session_termination, refuse_all_completed, SESSION_EXTERNAL, SESSION_PREDICATE_BUDGET_US, phase_is, answers_reply, turn_open and final_reply rows match baseline at their exact prescribed destinations. Broader mapped session top-level function/class comparison found only the planned resource-owner adjustment to `session_runs/review.py:44` outside these extractions. |

## Validation performed against current source

The first test invocation used the installed library in each venv. After noticing the UI interpreter resolved `substrate` from site-packages, both selections were rerun with explicit staging-source PYTHONPATH, so installed-package results were not substituted for current source evidence. Bytecode writing and pytest cache were disabled. Tests used their temporary record fixtures; no desktop or live app state was launched.

From staging `substrate`:

```sh
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=src .venv/bin/python -m pytest -q -p no:cacheprovider tests/topology/test_builder_equivalence.py tests/kernel/test_typed_topology.py tests/kernel/test_runtime.py tests/kernel/test_runtime_liveness.py
```

Exit 0; **20 passed in 0.35s**. The builder tests include connected Producer → View/Route → Trigger → Producer execution, concrete payload/sequence/parent assertions, default validation failure equivalence, repeated-build snapshot isolation and normalized record comparison.

From staging `substrate-ui`:

```sh
PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=../substrate/src .venv/bin/python -m pytest -q -p no:cacheprovider tests/orchestration/session/test_session_producers.py tests/orchestration/session/test_session_topology_order.py tests/orchestration/session/test_session_topology_refuses_all_completed.py tests/orchestration/session/test_session_topology_scripted_turns.py tests/orchestration/session/test_session_topology_three_turns.py tests/orchestration/session/test_session_topology_failure_modes.py
```

Exit 0; **32 passed in 0.47s**.

AST comparison used Python 3.14 from the staging library venv, MODULE-MOVES.tsv to resolve baseline/destination files, and SYMBOL-MOVES.tsv to locate every extraction. Explicit row comparisons retained docstrings and matched ASTs including constants; only Bus identifier changes were normalized. The broader 113-definition comparison removed import nodes and docstring expressions to isolate implementation preservation. Import correctness was then exercised by source-bound tests and inspected directly for conceptual dependencies.

## Intentional limitations retained

The Bus/Runtime back-reference, existing lowering representation, single-use Runtime, shallow snapshot guarantee, inline trigger predicates not named by the extraction list, no session Routes, and the separately deferred namespacing composition defect are explicitly allowed by sections 3–4. They are not newly reported violations. Small examples are not equivalent end-to-end product demonstrations; their redesign is explicitly outside this refactor. This review does not claim mounted UI observations, full example/resource/package acceptance, or a fix for the separately deferred defect.

Rubber Duck disposition: the checked symbol sequence is baseline-identical; current owners contain working library definitions; connected builder and session tests execute successfully against staging source. No missing execution implementation was found. CORE-DOC-1 remains a documented correction for the supervisor; no source was edited in this review.
