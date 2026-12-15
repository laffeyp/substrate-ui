# Refactor follow-up — session organization and naming

Related completed work: [Substrate and Substrate UI refactor](../2026-12-13-substrate-and-substrate-ui-refactor/README.md). This separate folder holds follow-up corrections discovered after merge; the completed execution documents remain historical.

2026-12-14. Edition 2. **PROPOSED; source has not moved.** A focused follow-up requested after the completed refactor: group loose related files and make application-folder names describe their responsibilities. This does not reopen the abandoned predecessor refactor sequences. [Package-boundary planning](../2026-12-14-package-boundary/README.md) remains a separate project.

## Finding

`topologies/session/` currently has 26 root Python files, including `__init__.py`. Several are helpers or implementations of concepts already represented beside them. The directory also uses `runs` versus `session_runs`, `opening`, `bundles`, `registry` and `language` without making their scope apparent.

The root mixes four things: the topology's declared parts, implementations of those parts, application services managing multiple sessions, and product features. The remedy is cohesive grouping with descriptive application names, while keeping actual topology nouns recognizable. `events`, `producers`, `triggers`, `predicates`, `views` and `termination` are meaningful Substrate concepts; a blanket rule that every name needs multiple words would make those worse.

Read every Python module's definitions/imports, then inspected the composition root, skill/resource loaders, run reports and external callers. The [complete proposed map](MOVES.tsv) accounts for all 166 tracked source files, including resources. Its 167 transformation rows include an explicit split of `bus.py`: runtime setup moves to its own home and external event admission merges into `events.py`. This intentional merge is the only shared destination. This is an organization proposal, not a completed dependency migration audit.

## Proposed root

```text
topologies/session/
├── __init__.py
├── topology_definition.py
├── topology_configuration.py
├── events.py
├── predicates.py
├── termination.py
├── producers/
│   ├── registrations.py
│   ├── lifecycle.py
│   └── model_step.py
├── triggers/
│   ├── factories.py
│   ├── inputs.py
│   └── ending_message.py
├── views/
│   ├── projections.py
│   └── turn_state.py
├── model_drivers/
│   ├── response_execution.py
│   ├── mcp_channel.py
│   └── existing driver selection/discovery modules
├── prompt_assembly/
│   ├── existing prompt/history/fragment modules
│   ├── resource_names.py
│   ├── role_prompts/
│   ├── guidance_bundles/
│   └── model_skills/
│       ├── skills.py
│       └── shipped/
├── session_management/
│   ├── service.py
│   ├── background_work.py
│   ├── ending.py
│   ├── removal.py
│   ├── shutdown.py
│   ├── state_folders.py
│   ├── session_creation/
│   └── session_catalog/
├── session_inputs/
├── turn_execution/
│   ├── runtime_setup.py
│   └── existing dispatch/queue/thread modules
├── session_records/
│   ├── existing record-reading/projection modules
│   └── run_lineage/
├── build_and_review_runs/
│   ├── build.py
│   ├── review.py
│   ├── report.py
│   ├── start.py
│   ├── run_table.py
│   ├── run_tool.py
│   └── review_styles/
├── child_session_delegation/
├── session_tools/
│   ├── assembly.py
│   ├── listings.py
│   └── run_topology.py
├── language_analysis/
│   ├── text_measurement/
│   └── existing language producer/view/process modules
├── session_vocabulary/
└── workspace_access/
```

The tree abbreviates unchanged child lists for readability; MOVES.tsv gives every actual destination. Root Python files fall from 26 to six, including the package initializer. Root files state the topology, its configuration and its independent building blocks. Related implementation files live together.

## Groupings supported by the code

| Current files/folders | Proposed home | Concrete relationship |
|---|---|---|
| `triggers.py`, `trigger_inputs.py`, `ending_message.py` | `triggers/` | Trigger constructors consume the input adapters and ending-message predicates; these belong with the triggers they implement |
| `producers.py`, `lifecycle.py`, `model_step.py` | `producers/` | Registration assembles the lifecycle/model producer factories; `lifecycle.py` here means event-producing topology steps, not application shutdown |
| `views.py`, `turn_state.py` | `views/` | Session projections use the pure turn-state reducer; this is different from scheduling worker threads |
| `bus.py` | `turn_execution/runtime_setup.py` and `events.py` | Separate runtime construction/budget from the admitted external event types; neither is a session Bus implementation |
| `drivers/`, `driver_stream.py`, `mcp_channel.py` | `model_drivers/` | Driver discovery/selection, response execution and harness MCP calls |
| `prompts/`, `bundles/`, `skills.py`, `shipped_skills/`, `names.py` | `prompt_assembly/`, with guidance/model-skill subpackages | Bundle/role/skill lookup feeds prompt fragments. `names.py` validates exactly those resource names; it is not a general session-root helper |
| `service.py`, `background_work.py`, `session_ending.py`, `session_removal.py`, `stopping.py`, `state_folders.py`, `registry/`, most of `opening/` | `session_management/`, with catalog/creation subpackages | Construct owners, track sessions, open/end/remove sessions, coordinate background cleanup and program shutdown |
| `opening/tool_set.py`, `tools/` | `session_tools/` | Assemble the actual tools and their listing/topology-launch implementations |
| `session_runs/`, `run_report.py`, `opening/run_starters.py` | `build_and_review_runs/` | Start and manage build/review tasks, hold their handles and produce their verified handoff reports |
| `records/`, `runs/` | `session_records/`, with `run_lineage/` | Read/project records versus represent run identity, parent links and run continuity; distinct subgroups, no interchangeable “run” names |
| `turns/` | `turn_execution/` | Queue, locks, live handles, dispatcher and worker threads |
| `inputs/` | `session_inputs/` | External event append, attachments and interruption; not trigger input adaptation |
| `delegation/` | `child_session_delegation/` | Delegate to a separately addressable child session and fold its answer back; retain distinction from build/review worktree runs |
| `language/analysis/`, other `language/` modules | `language_analysis/text_measurement/`, `language_analysis/` | Text instruments/resources versus the session producer/view and process/cache integration |
| `vocabulary/`, `workspace/` | `session_vocabulary/`, `workspace_access/` | Closed domain names/controls and filesystem/Git workspace operations |

One important limit: `service.py` contains both `Sessions` and `ProgramOwners`; `daemon.app_state.App` inherits the latter. `ProgramOwners` also constructs one-shot runs and language/record services. Moving the file under session management improves discoverability but does not prove all its responsibilities are session-local. This proposal preserves it intact; any split into daemon composition is a separate explicit decision, not something to hide inside a directory move.

## Names must match executable responsibilities

The first proposal wrongly retained `bus.py` to keep a topology noun visible. This edition corrects that mistake. Do not manufacture a session Bus wrapper or subclass to justify a filename. The session uses Substrate's runtime and the bus it owns. A concept belongs in a session-specific file only when there is session-specific implementation or configuration of that concept to put there. Imports alone are not the test: structural protocols, event payloads and predicates can implement their contracts without importing a same-named base class.

### Scope and results of the naming check

All 26 root Python files were checked by definitions/imports, with the core topology implementations and suspect responsibilities read directly. Among the eight core declaration modules (`bus`, `config`, `definition`, `events`, `predicates`, `producers`, `triggers`, `views`) plus `termination`, **one falsely names its principal abstraction: `bus.py`**. The rest implement the concepts they name. This is a root-file audit, not a claim that every nested module has passed a semantic naming audit.

| Current root module(s) | Actual responsibility and naming verdict |
|---|---|
| `bus.py` | `SESSION_EXTERNAL` declares admitted event types; `create_runtime` creates `Runtime`; the budget configures predicate execution. No Bus implementation, adapter or bus operations. Split as below; retire the name |
| `definition.py`, `config.py` | Construct `Topology` and hold its `SessionConfig` parameter object. Proposed explicit topology names remain justified |
| `events.py` | Event payload Structs, payload parts and kind sets. Real events, even without importing a base `Event` type |
| `producers.py` | Constructs `Producer` objects and collects registration. Real producer composition |
| `triggers.py` | Constructs `Trigger` objects. Rename proposed child `registrations.py` to `factories.py`: ordering/registration is in `definition.session_triggers`, not here |
| `views.py` | Implements subscribed projections and constructs `View` declarations. Real views |
| `predicates.py` | Boolean conditions over event/context/view state. Real predicates |
| `termination.py` | Constructs and validates `TerminationPolicy`. Real termination policy, separate from application shutdown |
| `driver_stream.py` | Streaming and non-streaming driver calls, reply normalization and record helpers. `response_stream.py` would repeat the understatement; use `model_drivers/response_execution.py`. Record helper placement still needs scoped review |
| `lifecycle.py`, `model_step.py` | Producer factories for session lifecycle and model execution. Group beneath `producers`; lifecycle here is not process management |
| `trigger_inputs.py`, `ending_message.py` | Trigger input construction and message-ending conditions. Group beneath `triggers` |
| `turn_state.py` | Pure state reducer consumed by a view. Group beneath `views`, distinct from worker execution |
| `service.py` | Builds both program-wide and session owners. Generic name and mixed scope; proposed relocation alone does not resolve it |
| `stopping.py` | `ProgramStop` coordinates shutdown across sessions, one-shot runs and language children. Proposed session-management location remains provisional with `service.py`; resolve their application scope together before execution |
| `run_report.py` | Run configuration, first-message construction, report writing and a Producer/Trigger `Fragment`. More than report formatting; proposed `report.py` is provisional pending an explicit split or a name covering composition |
| `skills.py` | Skill lookup, tool and prompt-fragment producer. Proposed `skill_library.py` understates executable integration; use `model_skills/skills.py` until a scoped split is specified |
| `names.py` | Bundle/role/skill path-component validation; `prompt_assembly/resource_names.py` describes its actual scope |
| `background_work.py`, `mcp_channel.py`, `session_ending.py`, `session_removal.py`, `state_folders.py` | Background-task ownership, MCP channel implementation, ending, removal and storage paths respectively. Responsibilities match names; group as already mapped |
| `__init__.py` | Package initializer; no additional conceptual claim |

### Exact correction for bus.py

- Move `create_runtime` and `SESSION_PREDICATE_BUDGET_US` to `turn_execution/runtime_setup.py`, with their required imports. Keep the persistence and budget values unchanged.
- Merge `SESSION_EXTERNAL` into `events.py`, keeping exactly the same event types and order. This is the topology's admitted external-event declaration, not a bus implementation.
- Change `definition.py` to obtain `SESSION_EXTERNAL` from `events.py`; change `turns/threads.py` to obtain `create_runtime` from the new setup module; change `session_runs/run_table.py` to obtain the budget there. Preserve the latter's existing direct Runtime construction arguments; do not silently replace it with the persistent factory.
- Retire `bus.py` without a compatibility stub. Actual Bus construction is in Substrate's `src/substrate/runtime/execution.py`, where Runtime passes registration, record, runtime and scheduling options to `Bus` and runs its writer loop.

Before calling this an executable final layout, apply the same responsibility check to the nested destination modules and resolve the explicitly provisional service/shutdown/report placements. Each card must identify definitions implemented, assembled, configured or merely consumed; a conceptual noun or an import is not sufficient justification by itself.

## What must accompany implementation

The map covers existing tracked files, not caches. Add empty initializers for newly introduced packages: `producers/`, `triggers/`, `views/`, `session_management/` and `prompt_assembly/model_skills/`. Existing initializers move with their packages. Do not create forwarding modules at the retired root paths merely to keep imports working.

Before source moves, enumerate and map affected external imports, string-based module loads, test monkeypatch targets, import-linter contracts, mypy/build targets, documentation and packaging assertions. Update resource loaders to their new homes: shipped skills, guidance bundles/templates, role prompts, review styles and language lexicons. Preserve resource bytes and lookup precedence, including user/workspace overrides.

Preserve the runtime behavior and working package boundary. This plan does not change trigger order, producer registration, events, turn locking, termination, records, UI protocols or public Substrate APIs. Keep the repaired ended-session save and build-handoff checks intact. Verify target files and imports, resource lookup, focused behavioral tests, then the normal Python/build gates and hidden packaged-session smoke. Clean retired cache-only directories when landing locally.

Execution should follow a reviewed exact caller/resource map and small cards by group. This document proposes the destination shape; it does not authorize builders to invent additional layers or silently resolve the program-composition question. No runtime source has changed in this proposal.
