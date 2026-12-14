# Clarification: public substrate and the daily-driver session topology

2026-12-13. Records the Architect's clarification after reading the README. Takes precedence over assumptions in MODEL r1 and the recovery breakdown; does not authorize implementation or settle package destinations.

## Product boundary

Substrate is the independently useful public abstract computational orchestrator: typed shapes, topology authoring/composition, execution through the ordered bus, records, basic adapters and runnable examples. A third party must be able to build their own model harness, or an entirely different computational arrangement, using its supported API and public documentation alone.

Substrate-ui may later become private or paid. That is a possible product direction, not an instruction to change repository visibility, licensing or pricing now. Removing access to substrate-ui must not remove the public ability to author, execute, inspect and compose custom topologies. The public product must not depend on private session code, private fixtures, undocumented imports or access to the UI to explain its building blocks.

The daily-driver session is a sophisticated model harness implemented as a topology using substrate. Its complexity does not make its model/tool loop, prompts, routing, history projections or coordination cease to be topology behavior. Identify any surrounding host services by tracing actual responsibilities, not by assuming complex behavior belongs outside a topology.

## Corrections to the earlier proposed model

1. A topology is specifically the declared arrangement of computations and their coordination through the ordered event log, Views, Predicates, Triggers and Routes, with termination and recorded execution. Generic “program description” or “graph” is insufficient.
2. The entire daily-driver implementation need not be a single topology declaration, but its topology cannot be reduced to a thin wiring facade by assigning its substantive behavior to invented service layers.
3. The proposed topology/runtime/session-program/UI layering is a research hypothesis. The current package split and the proposed replacement both require a source-backed responsibility map.
4. Public versus private distribution and topology identity are different axes. A private application may contain its own topology; that topology still uses the same public primitives. Whether the particular daily-driver session ships publicly is not settled by this clarification.
5. The earlier rollback ledger is provisional where it assumes classification or destinations. Preserve/reopen intent remains, but no move or revert is justified solely by that ledger's proposed layers.

## Public-only acceptance exercise

Work from an isolated checkout or installation of substrate, without substrate-ui on the import path or available for tests/documentation. Using supported public imports only:

- Run a small deterministic topology and inspect its record.
- Build a model/tool/model harness with explicit event types, conditions, routed input and termination; demonstrate external input and interruption through supported APIs where needed.
- Change its coordination structure (for example concurrent candidates and adjudication) without modifying runtime internals.
- Compose a topology into another with explicit exported events.
- Explain every required piece from public documentation and examples; report private imports, missing interfaces and unexplained boilerplate as failures.

This is a proposed proof, not a completed test. Basic invocation is not sufficient evidence of easy harness authoring. Measure author code, unexplained setup and internal knowledge required; “in a second” is treated as an ease-of-use goal, not a literal performance claim.

## Initial source evidence

Read both substrate READMEs in full, the original kernel spec's execution/composition contracts, current public exports, tutorial and examples README. Current `src/substrate/__init__.py` exports the principal typed pieces, Runtime, records and composition helpers. The tutorial demonstrates a public-import two-producer topology. The examples README describes tool-loop, recursive decomposition, simulations and real-model modes; examples currently reside outside the installed wheel. These are useful foundations, not proof that the full public-only exercise passes.

Next research: trace the daily-driver session's actual event/producer/view/trigger/route relationships, distinguish capabilities and persistence/host responsibilities, and compare its imports with the independently supported public surface. Derive repository boundaries from that evidence and the public-product requirement.
