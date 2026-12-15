# Session organization — concrete proposal

2026-12-14. **PROPOSED; source has not moved.** A focused follow-up requested after the completed refactor: group loose related files and make application-folder names describe their responsibilities. This does not reopen the abandoned predecessor refactor sequences. [Package-boundary planning](../2026-12-14-package-boundary/README.md) remains a separate project.

## Finding

`topologies/session/` currently has 26 root Python files, including `__init__.py`. Several are helpers or implementations of concepts already represented beside them. The directory also uses `runs` versus `session_runs`, `opening`, `bundles`, `registry` and `language` without making their scope apparent.

The root mixes four things: the topology's declared parts, implementations of those parts, application services managing multiple sessions, and product features. The remedy is cohesive grouping with descriptive application names, while keeping actual topology nouns recognizable. `bus`, `events`, `producers`, `triggers`, `predicates`, `views` and `termination` are meaningful Substrate concepts; a blanket rule that every name needs multiple words would make those worse.

Read every Python module's definitions/imports, then inspected the composition root, skill/resource loaders, run reports and external callers. The [complete proposed map](MOVES.tsv) accounts for all 166 tracked files, including resources, exactly once without destination collisions. This is an organization proposal, not a completed dependency migration audit.

## Proposed root

```text
topologies/session/
├── __init__.py
├── topology_definition.py
├── topology_configuration.py
├── bus.py
├── events.py
├── predicates.py
├── termination.py
├── producers/
│   ├── registrations.py
│   ├── lifecycle.py
│   └── model_step.py
├── triggers/
│   ├── registrations.py
│   ├── inputs.py
│   └── ending_message.py
├── views/
│   ├── projections.py
│   └── turn_state.py
├── model_drivers/
│   ├── response_stream.py
│   ├── mcp_channel.py
│   └── existing driver selection/discovery modules
├── prompt_assembly/
│   ├── existing prompt/history/fragment modules
│   ├── resource_names.py
│   ├── role_prompts/
│   ├── guidance_bundles/
│   └── model_skills/
│       ├── skill_library.py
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

The tree abbreviates unchanged child lists for readability; MOVES.tsv gives every actual destination. Root Python files fall from 26 to seven, including the package initializer. Root files state the topology, its configuration and its independent building blocks. Related implementation files live together.

## Groupings supported by the code

| Current files/folders | Proposed home | Concrete relationship |
|---|---|---|
| `triggers.py`, `trigger_inputs.py`, `ending_message.py` | `triggers/` | Trigger constructors consume the input adapters and ending-message predicates; these belong with the triggers they implement |
| `producers.py`, `lifecycle.py`, `model_step.py` | `producers/` | Registration assembles the lifecycle/model producer factories; `lifecycle.py` here means event-producing topology steps, not application shutdown |
| `views.py`, `turn_state.py` | `views/` | Session projections use the pure turn-state reducer; this is different from scheduling worker threads |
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

## What must accompany implementation

The map covers existing tracked files, not caches. Add empty initializers for newly introduced packages: `producers/`, `triggers/`, `views/`, `session_management/` and `prompt_assembly/model_skills/`. Existing initializers move with their packages. Do not create forwarding modules at the retired root paths merely to keep imports working.

Before source moves, enumerate and map affected external imports, string-based module loads, test monkeypatch targets, import-linter contracts, mypy/build targets, documentation and packaging assertions. Update resource loaders to their new homes: shipped skills, guidance bundles/templates, role prompts, review styles and language lexicons. Preserve resource bytes and lookup precedence, including user/workspace overrides.

Preserve the runtime behavior and working package boundary. This plan does not change trigger order, producer registration, events, turn locking, termination, records, UI protocols or public Substrate APIs. Keep the repaired ended-session save and build-handoff checks intact. Verify target files and imports, resource lookup, focused behavioral tests, then the normal Python/build gates and hidden packaged-session smoke. Clean retired cache-only directories when landing locally.

Execution should follow a reviewed exact caller/resource map and small cards by group. This document proposes the destination shape; it does not authorize builders to invent additional layers or silently resolve the program-composition question. No runtime source has changed in this proposal.
