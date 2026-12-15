# Refactor follow-up — session organization and naming

2026-12-14. **Execution edition 3; COMPLETE AND MERGED.** Authorized by the Architect. Related completed work: [Substrate and Substrate UI refactor](../2026-12-13-substrate-and-substrate-ui-refactor/README.md). This is a separate correction project; [package-boundary planning](../2026-12-14-package-boundary/README.md) remains separate too.

[Acceptance and validation](ACCEPTANCE.md) records the completed result and [GitHub PR #18 merge](https://github.com/laffeyp/substrate-ui/pull/18).

## Exact execution documents

- [Execution card and acceptance contract](EXECUTION.md): final responsibility decisions, atomic caller migration and behavior checks.
- [Source and symbol transformations](MOVES.tsv): every original tracked session file, including explicit splits and the external-event merge.
- [Exact target files](TARGET-FILES.txt): includes new package initializers and the session input protocol.
- [Original active caller references](CALLERS.tsv): imports, module strings, test monkeypatches, resource loaders, checking/build configuration and live documentation captured before mutation.

Earlier proposals are preserved under `superseded/r1/` and `superseded/r2/`. This edition is the execution authority.

## Organization

The root falls from 26 Python files to six: `__init__.py`, `topology_definition.py`, `topology_configuration.py`, `events.py`, `predicates.py` and `termination.py`. Producers, triggers and views have cohesive subpackages containing their implementations and helpers.

| Responsibility | Target home |
|---|---|
| Producer registration and lifecycle/model factories | `topologies/session/producers/` |
| Trigger factories, inputs and ending conditions | `topologies/session/triggers/` |
| Projections and pure turn-state reducer | `topologies/session/views/` |
| Driver selection, streaming/non-streaming execution, MCP channels | `topologies/session/model_drivers/` |
| Prompt composition, guidance bundles, roles and model skills | `topologies/session/prompt_assembly/` |
| Session construction, ending/removal, catalogs, storage paths and session-owned background work | `topologies/session/session_management/` |
| External inputs, attachments and interruption | `topologies/session/session_inputs/` |
| Turn dispatch/queues/threads and runtime setup | `topologies/session/turn_execution/` |
| Record reading/projection, current record context and run lineage | `topologies/session/session_records/` |
| Build/review runs, run specification, report writing and topology fragment | `topologies/session/build_and_review_runs/` |
| Child-session delegation and session tools | `topologies/session/child_session_delegation/`, `session_tools/` |
| Language integration and text instruments | `topologies/session/language_analysis/`, with `text_measurement/` |
| Domain vocabulary and workspace filesystem/Git operations | `topologies/session/session_vocabulary/`, `workspace_access/` |
| Program-wide service composition and shutdown | `daemon/application_services/` |

## Names must match the implementation

The original `bus.py` did not implement a Bus: it constructed Runtime and declared admitted external event types. Runtime setup and budget now target `turn_execution/runtime_setup.py`; `SESSION_EXTERNAL` targets `events.py`. The actual Bus is constructed inside Substrate's runtime. Do not invent a wrapper to fill a conceptual box.

The other core declarations implement the concepts they name: Producer/Trigger/View construction, event payloads, predicates, topology configuration/composition and termination policies. Imports alone are not the criterion: event Structs and structural projections do not require inheritance from a same-named base class.

The root audit also found scopes understated by `driver_stream`, `service`, `stopping` and `run_report`. Final destinations describe response execution, split program owners from Sessions, move program shutdown beside its owner, and separate run specification/report/fragment. `SessionProgram` is a typed description of the five dependencies Sessions reads; session code never imports daemon. `own_record` moves out of driver code into record context. Skills retain their lookup/tool/producer integration under a model-skills package, without calling that whole module just a library.

Nested module definitions/imports and resource loaders were inspected before execution. Offline record projections remain distinct from live topology Views. Language analysis stays a UI feature. Original registration order, events, persistence, control flow and resource precedence must remain unchanged. Tests and imports are updated to the actual new homes, with no compatibility modules left behind.

## Validation and history

The execution contract passed: source/symbol accounting, resource-byte preservation, retired-path/cache cleanup, independent imports, architecture constraints, Python tests, build/hooks and hidden source/packaged model smoke. See ACCEPTANCE.md for results and limits. Historical planning and blackboard entries retain their original paths. Current canonical homes are updated in WORKING_AGREEMENT.md, with its previous edition archived.
