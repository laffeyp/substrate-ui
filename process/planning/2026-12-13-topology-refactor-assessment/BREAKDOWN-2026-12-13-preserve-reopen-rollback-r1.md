# Breakdown: preserve implementation gains, withdraw the confused architecture

2026-12-13. Requested by the Architect after the historical review. This is a disposition and recovery breakdown, not a continuation of the December 10 master plan. No implementation cards may be inferred from its row order. The implementation pause remains in force while the replacement model and rollback units are made concrete.

Read with [the core model](MODEL-2026-12-13-topology-runtime-and-session-r1.md) and [the historical evidence](REVIEW-2026-12-13-topology-refactor-history-r1.md). The Architect's latest direction supersedes the earlier review's weaker recommendation merely to reconsider package ownership: substantial architectural rollback is now the planning direction. Preserve ordinary engineering gains while withdrawing unsupported taxonomy, scope and boundary decisions.

## Meaning of each disposition

- **Preserve:** keep the implementation or behavior gain. Its current path is not automatically protected.
- **Reopen:** the old decision is not accepted as a constraint. Settle the named question before moving code.
- **Rollback target:** remove or replace the specified architectural choice. This is a semantic rollback, not an instruction to revert a mixed commit wholesale.
- **Hold:** retain the branch, evidence or tests; do not integrate or dispatch it under the old plan.

“Nuts and bolts” means changes such as coherent function extraction, state ownership, record-corruption handling, transport fixes and independently demonstrated UI behavior fixes. New meanings of session/run/topology, moving domain ownership, deleting public authoring approaches, or changing record lifecycle are architectural choices even when implemented as file moves. Classify changes within a file; never bless or revert an entire folder on its name alone.

Baseline: paused substrate `1479ab11`, substrate-ui `c0ad4857`, plus preserved dirty planning files. Historical comparison points: pre-original-refactor substrate `c1d1878d`, first-refactor checkpoint `c93b6c23`. Neither historical checkpoint is a wholesale rollback target.

## A. Preserve ledger

Paths beginning `kernel/` refer to substrate `src/substrate/kernel/`; UI paths are repository-relative. Every preserve row remains subject to its named condition; this is not a new claim that all its tests were rerun.

| ID | Concrete scope | Preserve | Condition / evidence needed when reattached |
|---|---|---|---|
| P01 | UI `electron/main/`, `window_host/`, `service_host/`, preload protocols | Process separation, port transport, deadline/cancel handling, coherent modules | Existing host isolation, connection, lifecycle and security observations still hold |
| P02 | UI `web/views/`, controller, editor and document modules | UI designs, rendering, record projections, editor state, meaningful module splits | Preserve mounted behavior and performance; reconsider only domain assumptions crossing the session interface |
| P03 | UI current controller16 integration | Workspace change pairing and active-file refresh; dirty-buffer protection | Existing focused regressions and recorded observations; do not bind preserved behavior to renamed domain types |
| P04 | UI `harness/library/`, harness phase owners | Reusable launches, isolated scratch state, teardown, deterministic observations | Keep assertion intent and real execution; no architecture preference becomes a correctness oracle |
| P05 | `kernel/producer.py`, `view.py`, `trigger.py`, `route.py`, `envelope.py` | Typed pieces, typed references and input/output contracts | Make every public concept discoverable; construction syntax remains reopenable |
| P06 | `kernel/firing.py`, `subscription_index.py`, `producer_input.py`, `supervisor.py` | Focused execution helpers, fresh per-execution state, supervision | Prove ordering and cancellation unchanged; clarify bus/runtime ownership |
| P07 | `kernel/log/`, `record_views/`, `replay.py` | Framing, checksums, locks, blobs, corruption detection, useful reader splits | Retain old-record readability; separating files does not decide run boundaries |
| P08 | substrate damage fixes through `1479ab11` | Refusal to truncate interior damage; typed damage reporting; follower refusal on sealed damage | Preserve focused damage cases and original bytes; identified in commits `fbc61493`, `26bcb66a`, `1479ab11` |
| P09 | UI session `model_step.py`, `driver_stream.py`, `triggers.py`, `trigger_inputs.py`, `views.py`, `turn_state.py` | Extracted local responsibilities and behavior | Keep together under a coherent session-program/topology boundary; do not restore a 1,900-line file |
| P10 | UI registry, opening, turns and stopping helpers | Useful persistence/queue/lifecycle implementation and single owners | Reassemble around the session program; do not equate helper separation with a settled public architecture |
| P11 | substrate `agents/model_call.py`, model adapters, deterministic responder, stream parsers | Working model invocation and protocol decoding | Basic adapters usable by standalone substrate demos; UI roster/preferences remain outside core |
| P12 | Existing real behavior tests, captures and committed records | Evidence and regression intent | Reclassify tests that merely enforce disputed paths, vocabulary or new lifecycle semantics; do not silently rewrite fixtures |

## B. Rollback and reopening ledger

| ID | Disposition | Current concrete scope / historical anchor | What changes in direction | Decision or proof required before implementation |
|---|---|---|---|---|
| R01 | Rollback target | December 10 master plan layers, glossary and placement rulings | Withdraw that hierarchy as the source of truth for future dispatch | Replace with topology/runtime/session-program/UI model; preserve old documents as history |
| R02 | Rollback target | UI `orchestration/` split across `session`, `opening`, `turns`, `registry`, `prompts`, `runs`, `session_runs`, delegation | Reconstitute a coherent session-program home; undo classification that treats the whole program as merely a topology or generic orchestration | Map graph-local pieces versus service/capability pieces; demonstrate one headless session path |
| R03 | Reopen | `0589df49`: whole session package/tests/data leave substrate | Do not blindly reverse this move; choose ownership at program versus runtime boundary | Session program likely remains with UI repository but runnable headlessly; runtime core must not acquire session policy |
| R04 | Rollback target | `b19ccffc`: `agents/patterns/{best_of_n,code_review,coding_flow}` | Undo reuse count as the primary taxonomy; make actual topology definitions visible as topologies | Identify graph, reusable pieces and external capabilities for each; retain correct implementation |
| R05 | Rollback target | UI `applications/{fanout_review,best_of_n_verified,research_sweep,builders,pair_coding,catalog,one_shot_runs}.py` | Separate topology definitions from launch/catalog/manifest operations; stop calling every item one category | Record each factory's actual return type and host needs; parent-linked manifests are not automatically an embedded topology |
| R06 | Rollback target | `58bb7b0e`: examples/name registry leave package; current CLI | Restore a first-class runnable demo experience within substrate distribution | Choose a small demo set and a standalone command; no requirement to restore every old registry or CLI verb |
| R07 | Reopen, builder restoration candidate | First refactor stage 11; `kernel/topology.py`, `registration.py` | Remove direct-constructor-only authoring as a requirement; assess typed builder plus direct form over one topology | One shared validation/representation, equivalent connected examples; no old stringly builder reinstatement |
| R08 | Rollback target | Public conceptual organization under `kernel/`; Predicate folded into Trigger | Make topology pieces and runtime obvious; give each conceptual building block a discoverable home | Resolve public `topology`/`runtime` surface before private paths; no empty facade forest or new engine |
| R09 | Reopen | `kernel/runtime.py`, `bus.py`, `run_terminator.py`, `firing.py` | Clarify topology declaration, execution instance, bus and record ownership | Runtime constructs isolated live state; eliminate ambiguous cross-owner mutation where necessary without changing cycle semantics |
| R10 | Reopen | `Topology.to_registration`, `Registration`, frozen dataclasses and captured state | Determine whether lowering is a justified private execution representation | Inspectability, validation boundary and repeated-execution proof; avoid deleting useful lowering merely for purity |
| R11 | Reopen / repair candidate | `Fragment.namespaced`, `as_fragment`, `composition.py` | Restore actual connected composition before promoting it as a central affordance | Producer/trigger/view/route references survive composition; explicit nested-record bridge; preserve reproduced failure as evidence |
| R12 | Reopen, behavior rollback candidate | `ce0fcd28`, vocabulary commit `b2deebe0`, master ruling 6, UI `runs/run_sequence.py` | Reassess “a record is a sequence of runs” and finalised-run continuation separately from modularization | Document old/new traces, resume/append/end semantics and compatibility; no record rewrite or vocabulary downgrade by mechanical revert |
| R13 | Reopen | UI `session/config.py`, `session/run_report.py`, `opening/from_manifest.py` | Separate graph parameters from host services and run-specific composition | Classify each config field; inject capabilities explicitly; no catch-all App interface passed to the graph |
| R14 | Reopen | substrate `agents/`, UI `drivers/` | Replace broad agent-library layer with explicit adapters versus agent programs | Standalone model demo works without UI; keep product model selection out of runtime |
| R15 | Reopen | substrate `language/`, `assay_format.py`, research/example moves | Determine optional libraries/data versus core topology runtime; avoid pretending all shipped code is a primitive | Identify independent consumers and packaging needs; retain algorithms/licenses and research artifacts |
| R16 | Rollback target | Master rule “module with neither merges into caller,” blanket renaming and single-comment rule | Stop letting mechanical thresholds erase conceptual homes or useful explanations | Preserve small named primitives and explanatory invariants; keep lint/size evidence as aids, not the ontology |
| R17 | Reopen | Import contracts, public API exports, deletion of old models/tools modules (`c13ec77c`) | Remove rules whose only purpose is to enforce the withdrawn hierarchy | Preserve real dependency safety; migration decisions follow the replacement public boundary |
| R18 | Hold | Unmerged implementation branches including O36 sprint253; prepared D8/D9 cards254/256 | No integration under old plan; preserve finished work and observations | Reclassify each change against P/R ledger; behavior defects get fresh bounded cards after architecture review |

## C. What rollback actually means here

The recommendation is substantial architectural rollback: R01, R02, R04–R06, R08 and R16 identify choices to undo or replace. R07 and R12 may require further API/behavior rollback after their proofs. This is stronger than renaming a few folders, but does not discard ordinary module extraction, adapter implementations or UI work.

Before any rollback command, produce a change manifest for each unit: repository; exact commits and dependent commits; paths/hunks that embody the disputed choice; preserved improvements in the same paths; paired-repository impact; API/record compatibility; tests whose assertions are valid independent of the old plan; expected resulting behavior; recovery checkpoint. Historical anchors above are starting points, not complete revert sets.

Prefer a reviewed corrective change when a commit mixes retained behavior with rejected architecture. Use a direct revert only when the whole commit is the rejected change and its dependents are accounted for. Never reset the shared dirty worktrees or discard pending branches to obtain a clean historical tree. Preserve captures and old records as evidence.

## D. Ordered recovery work, before builder dispatch

| Step | Work product | Depends on | Completion condition |
|---|---|---|---|
| D01 | Core model and building-block ownership table | Architect's current direction | Topology, runtime, bus, session program and UI have distinct meanings; r1 companion is the proposed answer |
| D02 | Current-to-proposed session responsibility map | D01 | Every current session config field and session-related package maps to graph, capability, lifecycle or UI adaptation; no silent gap |
| D03 | Authoring comparison using the same connected example | D01 | Builder/direct forms compared against one representation; select API without changing production yet |
| D04 | Run/record compatibility decision | D01 | Before/after traces and stored-data implications settled independently of layout |
| D05 | Demo/adapters and topology collection map | D01, D03 | Substrate alone can run the chosen deterministic demo and optional model-backed version |
| D06 | Commit/hunk rollback manifests, one per R unit | D02–D05 as applicable | Concrete reversible corrective changes separate rejected architecture from P ledger gains |
| D07 | Replacement implementation breakdown | D06 | Every card references P/R IDs, specific before/after behavior, compatibility and an observation proof; prior stage numbers confer no authorization |

These are actual missing deliverables, not completed work. This turn completes the initial model, disposition ledger and all-41-row stage-6 triage. It does not claim D02–D07 are finished. No new builder dispatch follows automatically.

## E. Old stage 6

See [the 41-row disposition table](STAGE-6-2026-12-13-disposition.tsv), copied from the current breakdown with a disposition, ledger reference and grounds for every row. It is a triage of purpose, not a fresh verification of the implementation. “Preserve” retains completed gains and eligible future intent; it does not authorize unfinished work. Architectural rows are reopened or withdrawn. Old stage-end integration is withdrawn because its target is no longer accepted.

## F. Validation of this breakdown

Documentation only. Confirm the stage-6 table contains each of the 41 current row IDs exactly once; check each ledger reference exists; retain original row scope and paths for traceability. No runtime tests are required for the new documents. Runtime, demo, headless session and UI observations remain explicit obligations of the later corrective cards, not claims made by this breakdown.
