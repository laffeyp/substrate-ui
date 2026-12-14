# PLAN — the master refactor, layer 3: orchestration

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its section 6
rulings. Replaces the signature-read draft of the same name.*

**Read in full: 42 of 42 files** in `../coverage/reading/part-orchestration-1.txt`, each with `Read` and no
range, except `substrate/src/substrate/session/topology.py` (2,031 lines), which the tool cut at
line 1378 even with `allow_large`; lines 1379–2031 were read in a second call, so the file was read
whole in two parts. Also read in full: the master plan and the earlier draft of this plan.

Paths below are under `substrate-ui/orchestration/` unless they start with a repository folder.
"Today" line numbers are of the files as read on 2026-12-10.

## 1. The target

The package is the program's domain: sessions as RunRecords (master section 4: a record root
holding a sequence of kernel runs), the Inputs into them, the edge from a RunRecord to the
RunRecord that started it, the topology a session runs, its prompts, tools, bundles and
skills, the runs a session holds, the applications, and the workspace's git rules. It imports
`substrate` public names (building blocks, `substrate.agents`, `substrate.language`) and nothing
from `daemon`, `server`, `web`, `electron` or `substrate_boundary`. Every `__init__.py` is empty.
Line estimates are at 100 columns, from the spans named in section 2.

### 1.1 Vocabulary

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `vocabulary/events.py` | the session's Event kinds | each kind's fields and defaults, with `Attachment` and `RunSession` (payload parts); `SESSION_KINDS`, `TURN_END_KINDS` and the legacy kind set, built from the classes here (today `vocabulary.py` 217–252) | none (frozen Structs) | `vocabulary/kinds.py`, `substrate.language` (`Direction`) | 380 |
| `vocabulary/kinds.py` | the closed name sets | end, park, return, stop and warning reasons; tool mode; run outcome and role; Producer kinds; Trigger ids; slash sources | none | standard library, agent library tool names; never `vocabulary/events.py` | 220 |
| `vocabulary/prompt_sources.py` | a prompt source | which source is session-open, turn-scoped, system or cache layout; legacy names | none | standard library | 110 |
| `vocabulary/controls.py` | Length, Tone, Handoff | each position, its default, its text and its language intent | none | `substrate.language` (`Direction`), agent library tool names | 120 |

### 1.2 Runs and parent links

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `runs/run_record.py` | `RunRecord`, `ParentLink`, `Starter` | what a RunRecord is (master section 4): record root, starter, whether a person may write, parent link | none (frozen values) | standard library | 100 |
| `runs/run_sequence.py` | a record as a sequence of runs | how a record holding several `RunFinalised` is read and continued: the next run on the same record (ruling 6) | none; reads the record | building blocks, `runs/run_record.py` | 150 |
| `runs/parent_links.py` | the tree of RunRecords | children, ancestors, descendants deepest first, tree size | none; reads the catalog it is given | `runs/run_record.py` | 110 |

### 1.3 Registry: the catalog of sessions

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `registry/manifest.py` | `SessionManifest`, `SessionStatus`, `WorkspaceShape` | the manifest's fields, its dict form, the control check | none | `runs/run_record.py`, `vocabulary/controls.py` | 250 |
| `registry/manifest_file.py` | the manifest on disk | atomic JSON write and read of `<sessions>/<id>/manifest.json` | the manifest files | `registry/manifest.py` | 80 |
| `registry/name_index.py` | the name index | the flocked `by-name.json`, collisions, rename | `<sessions>/by-name.json`, its lock file | `registry/manifest_file.py` | 180 |
| `registry/record_status.py` | a record's status | empty, has envelopes or torn; parked, interrupted or ended from the tail; next turn index | none | building blocks, `registry/manifest.py`, `runs/run_sequence.py` | 150 |
| `registry/catalog.py` | the catalog of sessions | boot scan, create, get, list, remove, the read-modify-write of one manifest | the in-memory manifest map and its write lock; session folders | `registry/manifest_file.py`, `registry/name_index.py`, `registry/record_status.py`, `workspace/git_rules.py` | 380 |
| `registry/manifest_edits.py` | the settings a person may change | which fields change and each check (tools, per-turn, driver params, bundle, controls, language, driver) | the manifest, through `catalog.py` | `registry/catalog.py`, `bundles/bundles.py` | 240 |
| `registry/status_buckets.py` | the session list by status | live, parked, ended, interrupted, each manifest's listed fields (`daemon/sessions/catalog.py` 15-41); `by_workspace(target, offset, limit)`, the list filtered by canonical Workspace with the per-session sandbox rule (`routes_catalog.py` 119-140); a View of the catalog, so it sits in `registry/`, not `runs/` | none | `registry/catalog.py`, `registry/manifest.py`, `workspace/recent_workspaces.py` (canonical form, sandbox rule) | 70 |
| `registry/end_callbacks.py` | what stops when a session leaves | the ordered callbacks that stop a session's tasks and runs | the callback list | standard library | 40 |

### 1.4 Turns and Inputs

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `turns/handles.py` | `TurnHandle`, the running turns | which turn runs for which session and record root | the running-handle map | building blocks | 80 |
| `turns/queue.py` | the turn queue | per-session lock, queue depth and cap, next turn index | lock, depth and turn-index maps | `registry/record_status.py` | 120 |
| `turns/threads.py` | the worker thread of a turn | running `Runtime.run` or `resume` on its own loop; the timed-out stop | none beyond the handle it fills | building blocks, `turns/handles.py` | 150 |
| `turns/queue_cap.py` | where the turn queue's cap comes from | `[session] turn_queue_cap` in `<state root>/config.toml`: default 4, a value that is not an integer of at least 1 is ignored with one printed line (card O-37) | none | `substrate` (`substrate_home`, `describe_error`) | 40 |
| `turns/dispatcher.py` | a turn on a session | first turn versus later, torn refusal, status flips, the topology factory; its four exceptions | the manifest's status, through `catalog.py` | `turns/*`, `registry/*`, `runs/run_sequence.py` | 240 |
| `inputs/append.py` | an external event on a RunRecord | at rest, live, the wait between; a RunRecord whose last run ended starts its next run (O-18); a save's id is appended once: a repeated id answers the first append's `{written, seq}`, found on the record, not refused (daemon DM25, hosts and workspace H-12) | the record (external events) | building blocks, `turns/handles.py`, `turns/queue.py`, `registry/catalog.py` | 170 |
| `inputs/interrupt.py` | soft and hard interrupt | which live Producer is cancelled, the soft `InterruptRequested`, the pending interrupt | none beyond the record and the cancel | building blocks, `turns/handles.py`, `vocabulary/events.py` | 230 |
| `inputs/attachments.py` | an Input's attachments | each kind resolved to the text the model reads or a reference line, the inline caps, `ATTACH_NOT_INLINED` and `ATTACH_NOT_FOUND` (`daemon/sessions/attachments.py`, 295 lines); a folder attachment's file list comes with the Input from the page, as a line range's text does (`attachments.py:113`, `given`), so this module lists no files itself; with `ATTACH_BINARY_SNIFF` and `decode_any` (`daemon/text_forms.py` 81-102) | none | `workspace/folder.py`, building blocks | 300 |
| `inputs/manifest_edit.py` | a manifest edit as an Input | the order: the edit, then its `SessionChanged` on the record, as one step (O-17) | none of its own | `registry/manifest_edits.py`, `inputs/append.py` | 110 |

### 1.5 Drivers (ruling 4), bundles, prompts

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `drivers/responders.py` | a session's Responder | which Responder a driver name, params, workspace and session select; the cache key; the MCP flags and config file (`daemon/drivers/resolver.py` 30-163) | the responder cache, the MCP config files, the MCP address (today `App.responder_cache`, `driver_context_cache`, `mcp_base`) | agent library, `drivers/cli_catalog.py`, `drivers/cli_versions.py`, `drivers/ollama_probe.py` | 150 |
| `drivers/ollama_probe.py` | what an Ollama model can do | one `/api/show` request (today written three times, `resolver.py` 179-189, 204-215, 222-234), thinking support and reasoning levels (166-270) | the probe caches (today `App.model_thinking_cache`, `model_reasoning_cache`, module `_MODEL_CLASS_CACHE` at 166) | `drivers/model_class.py` | 90 |
| `drivers/cli_catalog.py` | the CLI-adapter catalog | each CLI's argv, profile, and login, logout and status argv (`daemon/drivers/cli_adapters.py`, 226 lines) | none | standard library | 226 |
| `drivers/cli_versions.py` | a CLI's pinned version | version pins and probes, the cache-layout refusal (`daemon/drivers/cli_versions.py`) | the version cache (today `App.version_cache`, `version_cache_at`) | `drivers/cli_catalog.py` | estimate in O-13's read |
| `drivers/roster.py` | the model roster | the Ollama tags and installed CLI drivers a person can pick (`daemon/drivers/roster.py`, 99 lines); a View of drivers | none | `drivers/cli_catalog.py`, `drivers/ollama_probe.py` | 100 |
| `drivers/context_window.py` | a driver's context window | the five sources in order, the documented table, the model id a command names, the 60 s cache | the cache entries | agent library | 240 |
| `drivers/model_class.py` | a model's class | harness agent, large, medium, small from CLI-ness and parameter size; the `-small` variant | none | standard library | 70 |
| `bundles/bundles.py` | a guidance bundle | the on-disk shape, the C3 `extends` chain, shipped versus user, legacy names, the bundle index (`bundles_index`, `daemon/runs/records.py` 107-130) | none | `names.py` | 330 |
| `bundles/guidance_level.py` | a guidance level | which bundle carries each level and each class's default level | none | `drivers/model_class.py` (so `drivers` is a layer below `bundles`, check 3.1) | 50 |
| `bundles/template.py` | a bundle template | `{{slot}}`, `{% if %}`, the slots header | none | standard library | 140 |
| `prompts/fragments.py` | the session-open fragment sources | role, bundle style and methodology, controls, per-turn, memory, baseline, parent context, tool suite; each precedence | none | `bundles/*`, `prompts/roles.py`, `prompts/baseline.py`, `records/context_slice.py`, `vocabulary/*` | 300 |
| `prompts/continued_session.py` | a continued conversation | its imported turns as events numbered below zero, and as history turns | none | `vocabulary/events.py`, `prompts/model_prompt.py` | 100 |
| `prompts/session_prompt_producer.py` | the `session_prompt` Producer | which sources run, the change run, the seed warning, generations | the Producer's Events | `prompts/fragments.py`, `prompts/continued_session.py` | 130 |
| `prompts/interrupt_fragment.py` | the interrupt fragment Producer | the directive and precedence 95 | the Producer's Events | `vocabulary/*` | 55 |
| `prompts/roles.py` | a role prompt | the four-layer lookup and the folder shape | none | `names.py` | 105 |
| `prompts/baseline.py` | the environment baseline | which git, platform, date and context-file facts a model is told | none | `drivers/context_window.py` (model id) | 130 |
| `prompts/model_prompt.py` | one model call's prompt | turn grouping, each event's history line, the head, the order of the parts | none | `vocabulary/*`, `bundles/*`, `prompts/notices.py` | 330 |
| `prompts/history_window.py` | the history window | which turns and tool outputs fit the budget, the measured scale | none | `prompts/model_prompt.py`, the agent library's token count (ruling 3) | 170 |
| `prompts/notices.py` | what a model is told about ended work | the background-task and run-ended lines and next moves | none | `vocabulary/*` | 60 |

### 1.6 Skills, names, MCP, workspace, records, language

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `skills.py` | a skill | the three-layer lookup, frontmatter, the `skill` tool, the fragment Producer | the Producer's Events | `names.py`, agent library, `vocabulary/*` | 170 |
| `names.py` | a name that is one path component | the allowed characters | none | standard library | 25 |
| `state_folders.py` | the program's folders under the state root | `runs_dir` and `sessions_base`, each resolved at use, never at import (`daemon/paths.py` 23-46) | none | `substrate` (`substrate_home`) | 30 |
| `mcp_channel.py` | the MCP channel | JSON-RPC for four methods; a call waits for the model step | the channel map | agent library | 175 |
| `workspace/git_rules.py` | the workspace's git rules | init with a first commit, worktrees, detached worktrees, the read-only diff, the per-path lock, and which worktrees may be diffed (`session_worktree_diff`, `daemon/runs/records.py` 21-33: only under the sessions folder's `wt/`) | the workspace's `.git` | standard library | 150 |
| `workspace/folder.py` | Workspace | the folder a client names (`~/.substrate/sandbox` under the state root, other `~` to the user's home, absolute only; `daemon/workspace/target.py:12-27`) and holding a path inside it (`workspace_target`, 40-49; `WorkspaceEscapeError`, 36-37) | none | `substrate` (`substrate_home`) | 60 |
| `records/session_record.py` | `SessionRecord`, `Turn` | the reply rule, turns, `turn_replies`, `turn_pairings` | none | building blocks, `vocabulary/*` | 210 |
| `records/context_slice.py` | a text slice of a record | which events in a seq range, at what cap; the slice request's parse | none | building blocks, `records/session_record.py` | 130 |
| `records/catalog.py` | the record catalog | which names are records (`SESSION_PREFIXES`, `SAFE_RECORD_NAME`), a name's path, a child's name, the segment fingerprint, each record's summary and the index (`daemon/runs/records.py` 36-104, 133-202) | the summary cache and its lock (today `App.record_summary_cache`, `record_summary_lock`) | building blocks, `state_folders.py` | 180 |
| `records/views.py` | the record Views the daemon serves by name | `_io`, the topology graph, the run graph, `RAW_PROJECTIONS`, `PROJECTIONS` (`daemon/runs/records.py` 205-284), each requested by record root (controller card 18) | none | building blocks | 90 |
| `records/handoff_measure.py` | the handoff measure | handoff calls per turn and position | none | `vocabulary/*` | 60 |
| `language/lines.py` | language lines | which texts of a record are measured, canonical JSON | none | building blocks, `substrate.language`, `records/session_record.py` | 190 |
| `language/producer.py` | the `language` Producer | a turn's profiles and drift alarms | the Producer's Events | `language/lines.py`, `substrate.language` | 140 |
| `language/view.py` | the language View | lines, warm-up lanes, shifts and changes for the page | none | `language/lines.py`, `language/settings.py`, `records/session_record.py` | 110 |
| `language/settings.py` | the program's language settings | `catalog.Group` (`language/catalog.py` 20–26), the fourteen explanations naming length, tone and guidance, `RELATION_LANES` (817–825), `drift.WATCHED` (45–62), by ruling 3 | none | `substrate.language` | estimate in O-14's read |

### 1.7 The session topology

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `session/config.py` | `SessionConfig` | the topology's settings as one value | none | agent library types, `session/run_report.py` | 90 |
| `session/turn_state.py` | `Phase`, `TurnState`, `advance` | the turn machine as a reducer | none | building blocks, `vocabulary/*` | 170 |
| `session/views.py` | the session's Views | `LiveUserTurns`, `TurnHistory`, `FragmentCohort`, `SessionSettings`, `TurnStateView`, the eight View declarations, `phase_is` | View values | building blocks, `session/turn_state.py`, `prompts/history_window.py` | 390 |
| `session/trigger_inputs.py` | what a Trigger reads and hands on | a message's slash source and skill, pending changes, the prompt input and history ticket, the continue input | none | `session/views.py`, `prompts/*`, `session/config.py` | 220 |
| `session/triggers.py` | the session's Triggers | each Trigger's event, predicate and input, in registration order | none | `session/trigger_inputs.py`, `session/views.py` | 360 |
| `session/model_step.py` | the `model` Producer | the step's prompt, the wrap-up, the script, the native, text, MCP and plain calls, usage | the Producer's Events | agent library, `prompts/*`, `session/driver_stream.py` | 430 |
| `session/driver_stream.py` | a streaming driver's reply | the native stream, the harness stream with MCP calls, thinking frames | the Producer's Events | agent library, `mcp_channel.py` | 270 |
| `session/lifecycle.py` | the small Producers | `session_started`, `first_message`, `return`, `session_end`, the tool step with MCP delivery | the Producers' Events | agent library, `mcp_channel.py`, `vocabulary/*` | 160 |
| `session/run_report.py` | a run session's report | `RunSpec`, the first message, `ReportWritten`, the outcome | the report Producer's Events | building blocks, `records/session_record.py` | 100 |
| `session/topology.py` | `session_topology` | which Producers and Triggers register, in order; the termination | none | everything in 1.7, `language/producer.py`, `skills.py` | 320 |

### 1.8 Opening a session, delegation, held runs, applications

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `opening/tool_set.py` | a session's tools | the full suite narrowed to the allow-list, the bash companions, plus the program's tools, delegate, build, review, run and skill | none | agent library, `delegation/*`, `session_runs/*`, `skills.py`, `tools/*` | 150 |
| `opening/claude_code_transcript.py` | a Claude Code transcript as a session's first turns | the transcript's JSON lines read into turns for `continue_from` (`daemon/sessions/continuation.py`, 123 lines) | none | standard library | 125 |
| `opening/from_manifest.py` | a manifest as a `SessionConfig` | which manifest field feeds which setting; the workspace expansion; the continued session file | none | `registry/manifest.py`, `session/*`, `opening/tool_set.py`, `drivers/*`, `prompts/baseline.py` | 170 |
| `opening/run_starters.py` | starting a held run for a session | the run's driver per worktree, its folders and ids | none | `session_runs/*`, `drivers/*` | 90 |
| `delegation/child_session.py` | a delegate child | what a child inherits, its `ParentLink`, its first turn, failure classes, the cancel hook | a child's catalog entry, through `catalog.create` | `registry/catalog.py`, `turns/dispatcher.py`, `inputs/interrupt.py`, `records/*` | 160 |
| `delegation/delegate_tool.py` | the `delegate` tool | arguments, caps, standing session, fan-out, schema | the per-tool spawn count | `delegation/child_session.py`, `runs/parent_links.py`, agent library | 360 |
| `tools/run_topology.py` | the `run_topology` and `run_topology_poll` tools | arguments, schema, the `DaemonClient` protocol, the terminal output (`substrate_tools.py` 66-83, 117-140, 187-300; ruling 19) | none | agent library, building blocks | 240 |
| `tools/listings.py` | `list_records`, `list_topologies`, `list_applications`, `list_sessions` | each tool's arguments, schema and listing (`substrate_tools.py` 154-175, 700-923; ruling 19); the application catalog and the registry come in as arguments from `opening/tool_set.py`, as `list_sessions` takes a registry-like protocol today (700) | none | agent library, `state_folders.py` | 200 |
| `session_runs/run_table.py` | `RunTable`, `HeldRun` | a session's runs on worker threads, their start and end events, stop, events, replay | the held-run map | building blocks, `vocabulary/events.py` | 240 |
| `session_runs/run_tool.py` | the `run` tool | its actions, schema and the started-next text | none | `session_runs/run_table.py` | 120 |
| `session_runs/build.py` | a build run | the card, the branch, the build tool | none beyond the table | `session_runs/run_table.py`, `session/*`, `workspace/git_rules.py`, `drivers/model_class.py` | 220 |
| `session_runs/review.py` | a review run | styles, target, diff cap, the review tool | none beyond the table | `session_runs/run_table.py`, `session/*`, `workspace/git_rules.py` | 200 |
| `applications/catalog.py` | an application and its manifest | schema, slots, the scan of `applications/manifests/`, the wire form | none | standard library | 230 |
| `applications/builders.py` | building an application's topology | which builder each name selects, the input check | none | `applications/catalog.py`, `drivers/*`, `substrate.agents.patterns` (ruling 1), the application topologies (ruling 2) | 130 |
| `applications/pair_coding.py` | the pair-coding application | a builder and a reviewer, the reviewer's `ParentLink` | two catalog entries | `registry/catalog.py` | 110 |
| `applications/fanout_review.py` | the fan-out review topology (wire name `code_review`) | its Producers and Triggers over `substrate.agents.patterns.code_review` | none | `substrate.agents.patterns`, building blocks | estimate in O-12's read |
| `applications/best_of_n_verified.py` | the verified best-of-n topology | its Producers, Triggers and verifier | none | `substrate.agents.patterns`, building blocks | estimate in O-12's read |
| `applications/research_sweep.py` | the research-sweep topology | its Producers and Triggers | none | `substrate.agents.patterns`, building blocks | estimate in O-12's read |
| `applications/one_shot_runs.py` | `one_shot_runs`, the one-shot application runs | `start(name, inputs, await_completion)`, `start_composite`, `status(run_id)`, `is_live`: the role-model defaults (one loop, today twice at `routes_topology.py` 72-77, 261-266), the temp folder and record root, the worker thread (129-164), status from the tail (192-227), the composite (240-288); every run registered, synchronous or not (DM12); the linger (`applications.py` 143-160) | the live-run map (today `App.topology_runs`, `app_state.py` 37) | `applications/catalog.py`, `applications/builders.py`, `applications/pair_coding.py`, building blocks | 200 |
| `sessions.py` | the composition root | the wiring: which owner gets which collaborator, built once; this is its decision, and it holds no state by design | none | everything below | 120 |
| `session_removal.py` | deleting a session | the order: interrupt, take the turn lock, remove, run the end callbacks; any other order races a live turn | none of its own | `inputs/interrupt.py`, `turns/queue.py`, `registry/*` | 70 |

### 1.9 What the daemon calls (the seam with the daemon plan)

The daemon plan's section 1 (App's fields) and section 6 name owners and calls it expects from
this package. Each is placed here by what it is; the daemon plan's proposed paths
(`runs/ending.py`, `sessions/initials.py`, `sessions/open.py`, `inputs/cancel.py`,
`language/view_cache.py`) were proposals that this table settled; the daemon plan now uses these
names, so `sessions.py` (the composition root) has no `sessions/` package beside it. Sources are in the modular-refactor worktree, `substrate-ui/` unless named.

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `vocabulary/refusals.py` | the typed refusals a caller maps to a status | each refusal's class and fields: `UnknownSession`, `Stopping` (today `DaemonStopping`, `daemon/sessions/lifecycle.py` 87-88), `FieldRefused(field, reason)` and `CreateRefused(reason)` (today 400 strings in `routes_open.py` 40-166, `routes_edit.py` 71-232), `RootNotServed(reason)` (today 400/403/404 in `routes_events.py` 27-49), `Abandoned`, `Stopped` (the language View's outcomes); the registry's own (`NameCollision`, `SessionEndedMidTurn`, `SessionBusy`, `FreshSessionRequiresUserMessage`, `TornRecordOnResume`, `registry.py` 226-261) stay with their owners (O-5, O-7) | none | standard library | 70 |
| `registry/initials.py` | `session_initials`, one table of a session's initial fields | each field's type, whether it is fixed at create (`workspace`, `workspace_shape`, `seed`), its error text; `parse(body, creating)` checks the whole body before any write (DM14, DM16); today two lists in `routes_open.py` 40-166 and `routes_edit.py` 71-232, held equal by `test_session_patch_fields_parity_162.py` reading source text | none | `registry/manifest.py`, `vocabulary/controls.py`, `vocabulary/refusals.py`, `bundles/bundles.py` | 230 |
| `registry/catalog.py` (extended) | — | gains `resolve_record_root(session_id) -> Path`, raising `UnknownSession` (today `manifest.record_root` read at `routes_events.py` 90-92 and `routes_end.py` 143) | as above | as above | +10 |
| `records/served_root.py` | which record roots may be served | `served_root(path)`: resolve, is a folder, lies under the runs folder or the sessions folder (`routes_events.py` 27-49); the two folders come in as arguments | none | `vocabulary/refusals.py` | 45 |
| `inputs/turn.py` | the one turn Input | the context slice, the skill-name rule (`routes_turn.py` 29, 83-145), the driver-command rule, attachment resolution, the `UserMessage` build (170-201; the second copy at `routes_agent.py` 63-116 goes), queue admission and its release, the stopping check (`refuse_turn_while_stopping`, `lifecycle.py` 91-99) under the session lock | none beyond the record, through `turns/dispatcher.py` | `turns/*`, `records/context_slice.py`, `stopping.py` (passed in as a check, since `stopping` sits above), `vocabulary/*`, `inputs/attachments.py` | 200 |
| `inputs/cancel_wait.py` | a cancel and its landing | `cancel_and_wait(session_id, tier, record_root, max_wait)`: the interrupt, then a cursor read (not a whole-record re-read every 50 ms, `routes_end.py` 146-184) until a `ProducerCancelled` naming the instance, or any after the request when pending; a soft tier counts as landed | none | building blocks (`attach`), `inputs/interrupt.py` | 90 |
| `opening/open_session.py` | opening a session | `open(initials)`: validate through `registry/initials.py`, then mint the workspace last (DM15; today the folder is made at `routes_open.py` 76 before six checks), then `catalog.create` | the new session's folder, through `catalog.create` | `registry/*`, `workspace/folder.py`, `workspace/recent_workspaces.py` | 120 |
| `workspace/recent_workspaces.py` | `recent_workspaces` | remember (canonical form, cap 64, `daemon/sessions/workspaces.py` 20-169), list (171-244); the shape classes and the temp and fixture exclusions. The by-workspace query is a query over the session list and lives in `registry/status_buckets.py`, so this module imports nothing from `registry/` (workspace sits below registry in check 3.1) | `~/.substrate/recent-workspaces.json` | `workspace/folder.py` | 250 |
| `language/child_process.py` | the language child process | the child's command and entry (today `language_child.py`, 240 lines; `child_command` 72-74 names `Path(__file__)`, so it moves as a file), `LanguageChildren` (133) and its `stop_all` | the child table | `language/lines.py`, `substrate.language` | 240 |
| `language/views_cache.py` | `language_views` | `view(record_root, abandoned)`: recompute only when the record grew, one flight per (record root, size); the caller resolves the root (`catalog.resolve_record_root`, O-31), because `language` and `registry` are independent siblings in check 3.1 and may not import each other (`daemon/sessions/language.py` 15-107); returns the view or raises `Abandoned` or `Stopped`; the 0.25 s hung-up poll stays the daemon's (`LANGUAGE_WAIT_S`, 95, 110-117) and comes in as `abandoned` | the size-keyed cache, the flight map (today `App.language_cache`, `language_flights`, `language_children`, `app_state.py` 41-46) | `language/view.py`, `language/child_process.py` | 130 |
| `background_work.py` | `background_work` | a session's bash tasks and held runs by session id, their listing and stop, the children listing, and their stop at session end (`app_state.py` 31-32, 85-96; `routes_work.py` 10-74) | the task table and the run table (today `App.tasks`, `App.runs`) | agent library (`TaskTable`), `session_runs/run_table.py`, `registry/end_callbacks.py`, `runs/parent_links.py` | 90 |
| `run_listing.py` | the RunRecords under a RunRecord | one listing: delegate children and pair reviewers (`runs/parent_links.py` over the catalog) and held runs (`session_runs/run_table.py`), each as a `RunRecord` with its `ParentLink`; it replaces the separate `/children` and `/runs` answers (`routes_work.py` 10-74) that the controller's `RunListing` polls twice (controller section 5) | none | `registry/catalog.py`, `runs/*`, `session_runs/run_table.py`, `background_work.py` | 60 |
| `session_ending.py` | ending a session and its descendants | `end_with_descendants(session_id, source)`: descendants deepest first, each a hard interrupt then `SessionEndRequested` through `turn_sync` (`interrupt_then_end`, `lifecycle.py` 48-74), a fresh session marked ended without opening its record (`routes_end.py` 52-85); `delete_with_descendants` (`routes_edit.py` 31-41) calls `session_removal.py` for each; returns a result the route answers | none of its own | `inputs/interrupt.py`, `turns/dispatcher.py`, `registry/*`, `runs/parent_links.py`, `session_removal.py` | 130 |
| `stopping.py` | the process's stop, as orchestration sees it | `begin_stopping() -> bool`, true for the first caller only (the claim at `daemon/process.py` 132-138, without the hard-exit timer, which stays in the daemon's `quit.py`); `is_stopping()`; `end_all_runs(per_session_timeout, deadline)` with today's seven counts and the 30 s sweep (`lifecycle.py` 81, 102-170), stopping the language children and background tasks first | the stopping flag and its lock (today `App.shutdown_started`, `app_state.py` 39) | `session_ending.py`, `background_work.py`, `language/views_cache.py`, `registry/catalog.py` | 120 |

**Module count: 102 code modules** (4 + 3 + 8 + 8 + 19 + 16 + 10 + 21 + 13, counted row by row
in 1.1 to 1.9, the extended `registry/catalog.py` row not counted; the earlier total of 88 did
not match its own tables; one name per thing, agreed with the daemon plan's mapping: `drivers/responders.py` and
`drivers/ollama_probe.py` (the resolver split by decision), `drivers/cli_catalog.py`,
`drivers/roster.py`, `state_folders.py`, `records/catalog.py`, `records/views.py`,
`inputs/attachments.py`, `registry/status_buckets.py`, `opening/claude_code_transcript.py`,
`run_listing.py`, and `tools/run_topology.py` and `tools/listings.py` (ruling 19)), plus 18 empty
`__init__.py` (the package root and its 17 folders; `tools/` is new).
`sessions.py` replaces the 30-method `SessionRegistry` facade; the daemon calls each owner.

Three things leave orchestration by what they are: `ci.py` and `demo_topologies.py` are fixture
topologies (test harness); `session_errors.py` holds HTTP wire tags (daemon).

## 2. The mapping

"Move" keeps the code and its tests; "rewrite" names its card. 42 rows for 42 files.

| Path | Goes to | Kind and reason |
|---|---|---|
| `substrate/src/substrate/session/__init__.py` | nowhere | delete: a re-export hub (72–121) whose import-order priming (12–17) exists only for the `vocabulary.py`/`structs.py` cycle that O-2 removes |
| `substrate/src/substrate/session/application_registry.py` | `applications/catalog.py` | move (O-12); the `files("substrate.topologies.applications")` load (207–210) becomes a path beside the module; stale docstrings (46–58, 80–83, 128–130) cut |
| `substrate/src/substrate/session/bundles.py` | `bundles/bundles.py`; shipped `bundles/` folder with it | move (O-14); `_SHIPPED_APPLICATION_BUNDLES` (63) points at `applications/manifests/`; the no-op `substrate_home = substrate_home` (69) and the deletion note (352–359) go |
| `substrate/src/substrate/session/ci.py` | test harness: `substrate-ui/tests/fixtures/session_ci_topology.py`, with the `session`/`daily` CI records it generates | move: a scripted wrapper for a CI record, not the program; defect card O-27 first |
| `substrate/src/substrate/session/config.py` | `session/config.py` | move (O-10); the expand-phase history (5–17, 57–59) cut; `RunSpec` import from `session/run_report.py` |
| `substrate/src/substrate/session/context_slice.py` | `records/context_slice.py` | move (O-14), gains the seq-range parse now copied at `delegate.py` 92–98 and `session_prompt_producer.py` 240–247 |
| `substrate/src/substrate/session/context_windows.py` | `drivers/context_window.py` | move (O-13): a fact about a driver (ruling 4), joined by `transcript.py` 51–80 and 117–180 |
| `substrate/src/substrate/session/delegate.py` | 55–69, 85–107 (via `records/context_slice.py`), 219–521 → `delegation/delegate_tool.py`; 72–82, 126–216 → `delegation/child_session.py`; 110–123 → `runs/parent_links.py`; 50 → `delegation/delegate_tool.py` | move, split (O-14); `composite_of` (171) and `child_root` (182–215, 306, 423) become `ParentLink` in O-9 |
| `substrate/src/substrate/session/environment.py` | `prompts/baseline.py` | move (O-14); `model_id` (60–67) deleted in O-22 for `drivers/context_window.model_from_command` |
| `substrate/src/substrate/session/handoff.py` | `records/handoff_measure.py` | move (O-14): a View of a record |
| `substrate/src/substrate/session/interrupt_fragment_producer.py` | `prompts/interrupt_fragment.py` | move (O-13); docstring 11–15 lists precedences that `fragments.py` owns, cut |
| `substrate/src/substrate/session/language_lines.py` | `language/lines.py` | move (O-14); measures from `substrate.language` (ruling 3) |
| `substrate/src/substrate/session/language_producer.py` | `language/producer.py` | move (O-14); the late import (45) becomes a top import from `vocabulary/events.py` |
| `substrate/src/substrate/session/language_view.py` | `language/view.py` | move (O-14); `_FINAL_STOPS` (29, 45–46) replaced in O-23 |
| `substrate/src/substrate/session/mcp_channel.py` | `mcp_channel.py` | move (O-14); `SUBSTRATE_MCP_SERVER` and `calls_substrate_mcp` are defined here, moved from the agent library's stream module by agent library A5 (master ruling 4) |
| `substrate/src/substrate/session/model_class.py` | 29–34, 75–103 → `drivers/model_class.py`; 37–68 → `bundles/guidance_level.py` | move, split (O-13): classifying a model and picking a bundle are two decisions |
| `substrate/src/substrate/session/naming.py` | `names.py` | move (O-14) |
| `substrate/src/substrate/session/pair_coding_composite.py` | `applications/pair_coding.py` | move (O-12); `composite_of` (110) becomes `ParentLink` (O-9); docstring 11–23 history cut |
| `substrate/src/substrate/session/record.py` | `records/session_record.py` | move (O-14), joined by `turn_replies` (`vocabulary.py` 172–187) |
| `substrate/src/substrate/session/registry.py` | 97–115, 129–224, 2086–2175 → `registry/manifest.py`; 118–126, 323–339 → `registry/manifest_file.py`; 226–235, 522–555, 673–686, 1958–2010 → `registry/name_index.py`; 1669–1702, 2013–2083, 2184–2195 → `registry/record_status.py`; 359–427, 431–520, 557–598, 600–669 (removal half), 1016–1039 → `registry/catalog.py`; 706–945 → `registry/manifest_edits.py`; 1446–1451, 1659–1663, 1705–1710 → `registry/end_callbacks.py`; 292–314, 1637–1645 → `turns/handles.py`; 1233–1279, 1404–1411, 1424–1435 → `turns/queue.py`; 1796–1955 → `turns/threads.py`; 238–283, 317–320, 1061–1231 → `turns/dispatcher.py`; 947–1012 → `inputs/append.py`; 286–289, 1281–1363, 1713–1793 → `inputs/interrupt.py`; 600–669 (interrupt and lock half) → `session_removal.py`; 1366–1486 → `sessions.py`; 688–689, 1562–1563 → deleted (O-20) | rewrite by split (O-4 to O-8): the facade and its back-reference state (`self._reg`, 354–355, 703–704, 1056–1057) become owners holding their own fields |
| `substrate/src/substrate/session/roles.py` | `prompts/roles.py` | move (O-14) |
| `substrate/src/substrate/session/run.py` | `session/run_report.py` | move (O-10): what it is is a run session's report, a Producer the session topology registers, with the `RunSpec` that `SessionConfig` carries; a session's setting and its report belong with the session topology, not with the held-run table; defect card O-25 |
| `substrate/src/substrate/session/runs/__init__.py` | nowhere; `session_runs/__init__.py` empty | delete: a docstring of planning paths (3–6) |
| `substrate/src/substrate/session/runs/build.py` | `session_runs/build.py`; `started_next` (186–199) → `session_runs/run_tool.py` | move (O-14); `from .. import session_topology` (30) becomes `orchestration.session.topology` |
| `substrate/src/substrate/session/runs/hold.py` | 51–271 → `session_runs/run_table.py`; 274–346 → `session_runs/run_tool.py` | move, split (O-14); the owner key (88, 112) becomes the run's `ParentLink` in O-9 |
| `substrate/src/substrate/session/runs/review.py` | `session_runs/review.py`; `review_styles/` with it | move (O-14); `files("substrate.session.runs")` (43) becomes a path beside the module |
| `substrate/src/substrate/session/session_prompt_producer.py` | 48–60, 65–267, 340–352 → `prompts/fragments.py`; 270–337 → `prompts/continued_session.py`; 62, 355–458 → `prompts/session_prompt_producer.py` | move, split (O-13); `_pending_changes`' role moves out in O-17 |
| `substrate/src/substrate/session/skills.py` | `skills.py`; shipped `skills/` with it | move (O-14) |
| `substrate/src/substrate/session/structs.py` | `vocabulary/events.py` | move (O-2), with `Attachment` and `RunSession` (`vocabulary.py` 140–161); `FileWritten`'s and `InterruptRequested`'s comments (145–165) stop naming the daemon |
| `substrate/src/substrate/session/templates/__init__.py` | nowhere | delete: two licence lines |
| `substrate/src/substrate/session/templates/interpolate.py` | `bundles/template.py` | move (O-14) |
| `substrate/src/substrate/session/topology.py` | 122–134, 1116–1123, 1126–1236, 1400–1570, 1903–1953 → `session/topology.py`; 137–202, 783–960 → `session/driver_stream.py`; 204–251 → `prompts/notices.py`; 261–284, 403–736, 963–1026 → `session/model_step.py`; 287–380, 745–780 → `session/lifecycle.py`; 383–400 → `prompts/continued_session.py`; 1029–1109 → `session/views.py`; 1238–1398 → `session/trigger_inputs.py`; 1572–1901 → `session/triggers.py`; 739–742 → deleted (O-20); 1956–2028 → deleted (late imports and re-exports) | rewrite by split (O-10): the 20 closures over 35 locals (1140–1174) become functions over `SessionConfig`; `_tool_factory` (51) and `_named_to_positional` (823) come from the agent library's public names (5.1) |
| `substrate/src/substrate/session/transcript.py` | 51–80, 117–180 → `drivers/context_window.py`; 84–114, 183–243, 273–397, 512–585 → `prompts/model_prompt.py`; 81–82, 246–270, 399–509 → `prompts/history_window.py` | move, split (O-13): prompt order, history window and driver window are three decisions |
| `substrate/src/substrate/session/turn.py` | `session/turn_state.py` | move (O-10); defect card O-19 |
| `substrate/src/substrate/session/views.py` | `session/views.py`, joined by `topology.py` 1029–1109 | move (O-10); `producer_kind_from_lifecycle_payload` (40–48) deleted (O-20); stale docstring 303–304 cut |
| `substrate/src/substrate/session/vocabulary.py` | 39–135, 164–169, 459–566 → `vocabulary/kinds.py`; 217–252 → `vocabulary/events.py`; 140–161 → `vocabulary/events.py`; 254–326, 429–456, 558–560 → `vocabulary/prompt_sources.py`; 329–427 → `vocabulary/controls.py`; 172–187 → `records/session_record.py` | move, split (O-2); the late import block (190–215) goes because `events.py` no longer imports back |
| `substrate/src/substrate/session/workspace.py` | `workspace/git_rules.py` | move (O-14); defect card O-24; `make_detached_worktree` joins `__all__` |
| `substrate-ui/daemon/runs/applications.py` | 28–103, 129–140 → `applications/builders.py`; 106–126 → `applications/pair_coding.py`; 143–160 → `applications/one_shot_runs.py`; 21–25 → `applications/catalog.py` | move (O-12); `App` and `resolver` arguments become a driver resolver passed in (5.2); comment 106–109 corrected in O-15 |
| `substrate-ui/daemon/sessions/build.py` | 41–65, 102–148 → `opening/tool_set.py`; 68–218 → `opening/from_manifest.py`; 221–284 → `opening/run_starters.py` | rewrite (O-11): the daemon stops assembling sessions; `daemon.paths`, `daemon.drivers`, `daemon.workspace.target` (31–35) become arguments (5.2) |
| `substrate-ui/demo_topologies.py` | test harness: beside `gen_demo_records.py` | move: fixture topologies for demo records |
| `substrate-ui/session_errors.py` | daemon: the module that writes `/api/session/*` errors | move: wire tags are HTTP's; the re-export of `SESSION_ENDED_MID_DELEGATE` (24–26) becomes an import from `delegation/delegate_tool.py` |
| `substrate-ui/substrate_boundary.py` | nowhere | delete (O-16): each of its 100 importers (grep below) imports the owning module |

Rows: 42 of 42.

## 3. The checks

All run from `substrate-ui/`.

1. **import-linter**, in `.importlinter` (`root_packages = daemon orchestration`):

   ```ini
   [importlinter:contract:orchestration-below-daemon]
   name = orchestration imports no daemon, server or seam, and no substrate internals
   type = forbidden
   allow_indirect_imports = true
   source_modules = orchestration
   forbidden_modules =
       daemon
       server
       substrate_boundary
       substrate.session
       substrate.topologies
       substrate.assay
       substrate.cli
       substrate.testing
       substrate.kernel

   [importlinter:contract:orchestration-layers]
   name = orchestration: each part imports only the parts below it
   type = layers
   containers = orchestration
   layers =
       applications | sessions | stopping
       session_ending | run_listing
       background_work
       session_removal
       opening
       delegation | session_runs | tools
       session
       inputs
       turns
       registry | prompts | language | skills | mcp_channel
       bundles | records | workspace
       drivers
       runs
       vocabulary | names | state_folders
   ```

   The 1.9 owners sit at the top: `stopping` over `session_ending` and `run_listing`, which sit
   over `background_work` and `session_removal`. `tools` sits beside `delegation` and
   `session_runs`, below `opening`, which builds the tool set. `inputs/turn.py` gets the stopping check as a callable from `sessions.py`,
   since `stopping` is above `inputs`. `vocabulary/refusals.py` is in the bottom layer.

2. **Size and width**: `python scripts/check_file_size.py orchestration` exits 0 (no file at
   500 lines or more), and `ruff check --select E501 --line-length 100 orchestration`.
3. **One parent link**: `! grep -rnE 'composite_of|child_root|owner: str' orchestration` after O-9,
   except `runs/parent_links.py`, the read and the write of the manifest's key in `registry/manifest.py`
   (an older app that rewrites a manifest drops a key it does not know, sprint 223), and the `child_root`
   and `child_roots` that `delegation/delegate_tool.py` and `tools/run_topology.py` put in a tool's result,
   which old records hold, the page reads and both tools' descriptions name to the model.
4. **No string or private loads** (master section 7: `importlib.metadata` and `importlib.resources` are allowed): `! git ls-files -z 'orchestration/*.py' | xargs -0 grep -nE 'import_module\(|__import__|spec_from_file_location|from substrate[.a-z_]*\._|import _'` and `! git ls-files -z 'orchestration/*.py' | xargs -0 grep -nE 'importlib' | grep -vE 'importlib\.(metadata|resources)\b'`.
5. **No seam**: `test ! -e substrate_boundary.py && ! git ls-files -z '*.py' | xargs -0 grep -ln substrate_boundary`. Both greps read `git ls-files`, so build output (`dist-electron/…/app.asar.unpacked/`) and `runs/` are never scanned.
6. **No re-export hubs**: `! grep -lE '^(from|import) ' $(find orchestration -name __init__.py)`.
7. **No resume past a terminal event**: `pytest tests/orchestration/session/test_run_sequence.py` (O-3): a
   session ended, then sent a message, gives a record whose runs each hold at most one
   `RunFinalised`.
8. **Registration order**: `pytest tests/orchestration/session/test_session_topology_order.py` compares
   `producer_kinds` and `triggers` of the built manifest with today's lists, byte for byte.
9. **Defect tests**: each of O-19 to O-27 adds `tests/orchestration/<subject>/test_defect_<name>.py`, in the test folder of the module it fixes (`session/`, `session_runs/`, `background_work/`, `tools/`), red
   before its fix lands.
10. **Coverage**: `python process/planning/2026-12-10-master-refactor/coverage/check_coverage.py`.

## 4. The cards, in order

Each card has one owner of data; fields move before functions; the suites in `substrate/tests` and
`substrate-ui/tests` run on every card. Each card begins with a full read of the files it touches.

**O-1. The package and its contracts.** Create `orchestration/` with empty `__init__.py` files and
the contracts of 3.1. First read the import-linter documentation on external packages: a
`forbidden_modules` entry below the top level of a package that is not a root package (here
`substrate.kernel`, `substrate.session`) may error or check nothing. If so, add `substrate` to
`root_packages` or set `include_external_packages` as the docs require, and confirm that the
public names `runs/run_sequence.py` and `registry/record_status.py` use resolve outside
`substrate.kernel`. The forbidden contract carries `allow_indirect_imports = true` (import-linter
`contracts/forbidden.py` 31, 47, 96 in the installed version): B16 makes `substrate/__init__.py`
re-export kernel names, so every `import substrate` reaches `substrate.kernel` indirectly, and an
indirect check would fail every module. Direct imports of `substrate.kernel` stay forbidden. Gate: `lint-imports`, check 3.2.

**O-35. The session package moves whole (added 2026-12-12; after O-1, agent library A24 and building
blocks B19, before O-2).** O-2 to O-14 move the session package out of substrate a few files at a
time, the vocabulary first. The files left behind import it (`registry.py`, `topology.py` and 20 others),
and substrate may not import substrate-ui, so the first of those moves could not have passed.
`substrate/src/substrate/session/` therefore moves in one step to `orchestration/session/`, its data
folders and `substrate/tests/session/` with it (to `tests/orchestration/`), and O-2 to O-14 then split
it inside one repository; where they and section 2 say `substrate/src/substrate/session/`, read
`orchestration/session/`. Substrate tests 1-M6 and 2-M2 already say the package's first card moves
`session/`; the tests go in this card to the homes those plans give them. Built as sprints 199 (public
names) and 201 (the move). Imports of substrate become its public
names; a name that is not public yet is made public in substrate in this card. Move. Gate:
`lint-imports` in both repositories, the moved tests with the same ids, and no `substrate.session`
in either repository's tracked code.

**O-2. Vocabulary (fields).** `structs.py` → `vocabulary/events.py` with `Attachment`, `RunSession`;
`vocabulary.py` → `kinds.py`, `prompt_sources.py`, `controls.py`. Every Struct and enum unchanged.
The `vocabulary.py`/`structs.py` cycle (`vocabulary.py` 190; `__init__.py` 12–17) ends because
`events.py` holds the two payload parts and the kind sets built from its classes (`SESSION_KINDS`, 217–252), so no module imports `events.py` back: `kinds.py` holds names only. Needs 5.1. Gate: `scripts/gen_kinds.py --check`, the
session vocabulary tests.

**O-3. The run sequence.** `runs/run_record.py` is not made here: `ParentLink` comes with O-9 and
`RunRecord` (`record_root`, `starter`, `writable`, `parent: ParentLink | None`) with O-34 (stage 8, beside controller 21, its reader), each with
its first reader (amended 2026-12-13). Rewrite: `turn_sync`'s flip of an ended session to parked
and its resume past `RunFinalised` (`registry.py` 1118–1123) becomes "start the next run on this
record" through `runs/run_sequence.py`. Specs: ruling 6; the kernel's `RunFinalised` contract; the
termination note at `topology.py` 1939–1941, which already uses `finalise_on(SessionEnded)` to
avoid the trap; the trap the new run must not inherit is in the count-based recipes
(`threshold_count`) any topology on a continued record uses, because counts restore from the
whole record. Needs B8, B9. Gate: check 3.7, the turn tests.

**O-4. The manifest and its file.** `SessionStatus`, `WorkspaceShape`, `SessionManifest`,
`_check_controls`, `_manifest_to_dict`, `_manifest_from_dict`, `_replace` → `registry/manifest.py`;
`_atomic_write_json` → `manifest_file.py`; `_sessions_base_default` is deleted for
`state_folders.sessions_base`. The manifest gains `parent` in O-9. Gate: registry tests; today's manifests load.

**O-5. Name index, record status, catalog, end callbacks.** `_FlockedIndex`, `_flocked`,
`NameCollision`, `set_name`, `by_name`, `_read_by_name_index` → `name_index.py`; `_record_state`,
`_scan_record_status`, `_next_turn_index_from_record` → `record_status.py`; boot scan, create, get,
list, `has_session_dir`, removal, `_update_manifest`, with `_manifests` and `_manifest_write_lock`
as its own fields → `catalog.py`; `_on_session_end`, `register_on_session_end`,
`_stop_background_tasks` → `end_callbacks.py`; `list_children`, `descendants` → `parent_links.py`.
Gate: registry and boot-scan tests.

**O-6. Manifest edits.** `_SessionManifestStore`'s seven setters → `manifest_edits.py`, writing
through `catalog.update`. Runs as one sprint with O-8, which deletes the class the setters leave. Gate: the `PATCH /api/session` tests.

**O-7. Turns.** `TurnHandle`, `record_root_key`, `running_handle_at`, `_running_handles` →
`handles.py`; locks, depths, cap, turn indices → `queue.py`; `_run_run_sync` and `_run_resume_sync`
(1833–1955, identical but for the coroutine) become one function in `threads.py` with
`_stop_timed_out_turn`; `turn_sync` and its four exceptions → `dispatcher.py`. Gate: turn, queue,
timeout tests.

**O-8. Inputs and the composition.** First, in a commit of its own, every test that constructs
`SessionRegistry` (51 files) goes through `tests/orchestration/support/registry_build.py`, and
`harness/shakeout/fixtures/write_session_shapes.py` comes into this card from test harness 2a T2A-3.
`applications/pair_coding.py` is given the owners it needs: the contract makes it a sibling of
`sessions.py`. The three kinds of Input are the three modules of `inputs/`; `append_event` →
`append.py`; `interrupt`, `_cancel_step`, `_schedule_cancel`, `PENDING_INTERRUPT` →
`interrupt.py`; the delete's interrupt-and-lock half → `session_removal.py`; `sessions.py`
replaces `SessionRegistry`. The daemon's calls to the registry (18 files of `daemon/` and
`server.py` name it) move to `sessions.py`'s owners in this card, and `App.registry` becomes
`App.sessions`: daemon DM9.8 is this card's, because the class those calls use is gone when it
lands. Gate: interrupt, append, end and delete tests; `tests/test_server_composition_111.py`;
`lint-imports`; no `SessionRegistry` in either repository.

**O-9. One parent link (the tree stored three ways).** Rewrite. `composite_of` on the manifest,
the owner key of `RunTable` (`hold.py` 88, 112), and `child_root`/`child_roots` in the delegate's
result (`delegate.py` 306, 423) become one `ParentLink` on the child's `RunRecord`. Old records keep
`child_root`; readers accept it. Specs: master plan noun `ParentLink`; the delegate, pair-coding,
run-table and cascade tests. Gate: check 3.3.

**O-10. The session topology split.** Fields first: the View declarations and `_Vocab`
(`topology.py` 1029–1109) join `session/views.py`; `turn.py` → `turn_state.py`; `run.py` →
`run_report.py`. Then functions as section 2 lists. Rewrite: the closures over `config`'s 35 locals
become functions taking `SessionConfig` and View handles. Specs: check 3.8; the bundled CI record
replays to the same bytes; the session topology tests. Gate: those.

**O-11. The daemon stops building sessions.** Rewrite of `daemon/sessions/build.py` into
`opening/`. `build_session_topology_from_manifest` imports `drivers/responders.py` and `drivers/cli_versions.py`
directly (ruling 4) and the workspace expander from `workspace/folder.py` (O-28), and takes the
sessions folder and the run and task tables as arguments (5.2); the `session_topology(**kw)`
call (153–217) builds `SessionConfig` directly. Specs: session-open, build, review, MCP tool-list
tests. Gate: those; `! grep -rn session_topology daemon/sessions`.

**O-12. Applications.** `application_registry.py` → `catalog.py`; `fanout_review.py`,
`best_of_n_verified.py`, `research_sweep.py` → `applications/` (ruling 2); the manifests and bundle folders
(`code_review`, `best_of_n_verified`, `research_sweep`, `pair_coding`, `daily`) → 
`applications/manifests/`; `daemon/runs/applications.py` → `builders.py`, `pair_coding.py`,
`one_shot_runs.py`, which owns the live-run map now on `App.topology_runs` (its route-side half lands in O-29). Gate: `GET
/api/applications`, `POST /api/topology/<name>/run`; check 3.4.

**O-13. Prompts and drivers.** The daemon's drivers → `drivers/` (ruling 4): `cli_adapters.py` →
`cli_catalog.py`, `cli_versions.py`, `roster.py`, and `resolver.py` split by decision into
`responders.py` (30-163) and `ollama_probe.py` (166-270), with the three `/api/show` requests made
one; the daemon plan's mapping rows name the same paths;
`transcript.py`'s token count goes to the agent library (ruling 3), not here; `transcript.py`, `context_windows.py`, `model_class.py`,
`session_prompt_producer.py`, `interrupt_fragment_producer.py` split as section 2 lists. Moves.
Run in two parts. The drivers and `model_class.py` are sprint 203: `drivers` is below `session`, so
the classifier moves with its first caller there. The prompts, with `notices.py`, follow O-14.
Gate: prompt-composition golden tests, context-window tests.

**O-14. The rest of the moves.** One card per target folder: `bundles/`, `records/`, `language/`,
`delegation/`, `session_runs/`, `workspace/`, and `skills.py`, `names.py`, `mcp_channel.py`,
`prompts/roles.py`, `prompts/baseline.py`. Before O-13's prompts, which import the bundles, the
context slice, the roles and the baseline this card moves. Built as sprints 207 (records, language,
workspace), 208 (bundles, prompts, skills, names, the MCP channel) and one for `delegation/` and
`session_runs/`. That last one first gives `SessionConfig.runs` a type in `session/config.py` with the
one method the topology calls, `drain_ended`: `session/` sits below `session_runs/` and names
`RunTable` today. Gate: the tests of each folder moved.

**O-15. Defect: the pair-coding comment says the cascade runs both ways.** `applications.py`
107–109 says "ending or removing one cascades to the other"; the cascade walks
`descendants(parent)` only (`registry.py` 572–588). The comment in `applications/pair_coding.py`
states parent to child. Gate: diff review.

**O-16a. End of the seam, the tests (stage 6; added 2026-12-13).** 52 test files import `substrate_boundary`: 47 at the top of `tests/` (two of them the helpers `_reread.py` and `_serving.py`), four under `tests/orchestration/drivers/` and `tests/orchestration/test_modules_import_alone.py` (`git grep -l substrate_boundary -- tests`). After daemon DM0 they sit in `tests/daemon/`, `tests/daemon_support/`, `tests/orchestration/<folder>/` and `tests/tooling/`. Each folder is one commit, and each file imports the module that owns each name it uses: `substrate`, `substrate.agents`, `substrate.language`, `orchestration.<module>`, `command_line` or `daemon.<module>`. A test that patched a name through `server.api` was repointed by daemon DM22 before this card. `tests/tooling/test_import_contracts.py` keeps its import until O-16 rewrites it. The card waits on the daemon cards that write tests, so that none adds an import after it. Gate: `git grep -l substrate_boundary -- tests` prints only `tests/tooling/test_import_contracts.py`; the three test folders pass.

**O-16b. End of the seam, the daemon and the top-level modules (stage 6; added 2026-12-13).** What imports the boundary outside tests and the harness's gates: `daemon/exchange.py`, `daemon/paths.py`, `daemon/runs/routes_records.py`, six of `daemon/sessions/` and `daemon/workspace/routes_write.py` (each in the place daemon DM6, DM13, DM14 and DM18 leave it), `server.py`, `session_errors.py`, `demo_topologies.py`, `gen_demo_records.py` and the Python snippet of `harness/file_service_parity.ts` (line 4902). `daemon/workspace/routes_write.py` and that snippet are deleted in stage 7 (hosts and workspace H-9 and H-3), but ruling 18 deletes the file only after every caller outside orchestration has left it, so their import lines are repointed here. `release_python_home` comes from `daemon/process/interpreter_environment.py` (building blocks B17) and `daemon_client` from `command_line`. `daemon/sessions/lifecycle.py` is gone by O-37. Gate: `git grep -lP substrate_boundary -- daemon server.py session_errors.py demo_topologies.py gen_demo_records.py harness/file_service_parity.ts` prints nothing; `lint-imports`; the daemon suites.

**O-16. End of the seam: the file is deleted (stage 6; amended 2026-12-13).** The `session_topology(**settings)` wrapper (137–144) and the `api` namespace (147–219), lines of 2026-12-10, go with `substrate_boundary.py`. Its mentions leave `.coveragerc`, `.importlinter`, `.jscpd.json`, `setup.cfg`, `electron-builder.config.js` (two), `scripts/baselines/names.json`, the `substrate_boundary_files` rule of `scripts/check_shape.py` and the registry rows of `WORKING_AGREEMENT.md`. `tests/test_substrate_import_boundary.py`, at `tests/tooling/test_import_contracts.py` after DM0, becomes the contracts of section 3. The earlier text deleted `substrate/src/substrate/session/` with the file; nothing is tracked there since O-35. Waits on O-16a, O-16b and on ruling 18's cards (T2A-3, T2A-10, H2b-8, F9, F11). Gate: check 3.5, `lint-imports`, both suites.

**O-17. Defect: a manifest edit reaches the record only at the next turn (stage 7, after O-18;
amended 2026-12-13).** An edit to an ended session must start its next run, which O-18 allows; an edit
to a session with no record yet changes the manifest alone, as it does today. Today `set_controls`
says the model step writes `SessionChanged` (`registry.py` 903–905); in fact `session_prompt`
writes it when the next `UserMessage` arrives and `_pending_changes` sees a difference
(`topology.py` 1277–1286, 1589–1608). Rewrite: `inputs/manifest_edit.py` appends
`SessionChanged` through `inputs/append.py` when the edit lands; the change-run Trigger reads
recorded changes, not a comparison with the manifest. Specs: session vocabulary § V (K299); a new
test reads the record between a `PATCH` and the next turn.

**O-18. Defect: a save in an ended session misses the record (stage 7).** `append_event` refuses an ended
session (docstring at `registry.py` 963–964; the card locates the raise in its read). Rewrite of `inputs/append.py`: an external event on an ended Run
starts its next run (O-3) and is that run's first event after `RunStarted`; the run pauses. Specs:
ruling 6; the editor's save tests; `tests/orchestration/session/test_defect_ended_record_save.py`, red before the fix (check 9). O-18's commit removes `editor_save` (test harness 1 T16) and hosts and workspace H-13's case from `harness/gate_index.ts`'s `known_failing`. Depends on O-3, and lands after T16 rewrites `editor_save.ts`
(master section 8, defect table), and after hosts and workspace H-13, which lands its parity
case red first. O-18's commit removes H-13's `known_failing` entry.

**O-19. Defect: `TurnStateView` misses the tool's completion.** `advance` returns the phase to
`MODEL_STEP` on a tool's `ProducerCompleted` or `ProducerFailed` (`turn.py` 173–180), but the View
subscribes to neither kind (`views.py` 310–321), so the View stays at `TOOL` after every tool. No
Trigger reads `MODEL_STEP` today (`topology.py` 1392–1398 says why), so the fault is latent. Test:
fold a tool turn through the View and through `advance`; they differ. Fix: subscribe the two kinds.
Gate: the test; check 3.8; the CI record replays unchanged (subscriptions are not on the record —
confirm in the card's read).

**O-20. Dead code.** Module `_answers_reply` (`topology.py` 739–742, shadowed by 1382–1385 and
reading `ctx.event.payload`); `_write_by_name_index` (`registry.py` 688–689, 1562–1563; no caller,
and it writes `by-name.json` without the flock); `producer_kind_from_lifecycle_payload`
(`views.py` 40–48; no caller, a copy of `turn.py` 112–122); `substrate_home = substrate_home`
(`bundles.py` 69); `resolve_driver_context_tokens` (`drivers/context_window.py`), which only tests call
since sprint 212: the tests call `resolve_driver_context`. Gate: `grep` finds no caller; the suites.

**O-21. Defect: the seed warning ignores the session's headroom.** The warning fires above
`driver_context_tokens * 0.6` (`topology.py` 1502); the history budget uses
`config.driver_headroom_frac` (`config.py` 66; `topology.py` 1343). A session built with 0.8 warns
at 60%. Test, then use the config's fraction.

**O-22. Defect: two rules for the model a command names.** `environment.model_id` reads only
`--model X` (60–67); `context_windows.model_from_command` reads `--model X`, `--model=X` and `-m X`
(96–104). A Codex command with `-m gpt-5` records `model_id` as the driver name in the baseline.
Test, then `prompts/baseline.py` calls `model_from_command`.

**O-23. Defect: the final-reply rule in three places.** `record.is_final_reply` (40–52: any reply
not `tool_use`), `record.turn_pairings` (186: `end_turn` or `wrap_up`) and `language_view._FINAL_STOPS`
(29, 45–46) restate it. `language/view.py` calls `turn_pairings`' rule; the difference between the
two rules is named in `records/session_record.py` as two functions with distinct names. Test: the
view's lanes over a record with a `wrap_up` reply equal today's.

**O-24. Defect: a session's branch resets an existing branch.** `make_worktree` runs `git worktree
add -B <branch>` (`workspace.py` 107). `-B` resets a branch that exists to `HEAD`, so
`create(branch="feature")` on a repository whose `feature` is ahead of `HEAD` and not checked out
moves `feature` back and drops its commits from it. Test in a scratch repository; fix with `-b`
for a new branch and a plain checkout of an existing one. Verify the `-B` semantics against
`git help worktree` in the card.

**O-25. Defect: a run's report hides git failures.** `run._git` (55–58) runs without `check` and
returns empty output on failure, so `ReportWritten` lists no files and no commits for a worktree git
cannot read; `review._git` (48–51) uses `check=True`. Test with a removed worktree; the report
names the failure.

**O-26. Defect (plausible): an MCP call against an ending step raises.** `handle_jsonrpc` reads the
channel under the lock (145–146), then calls `run_coroutine_threadsafe` on its loop (159) outside
it; a loop closed in between raises `RuntimeError`, which reaches the daemon as a 500 instead of
the `-32000` error. Test with a closed loop; catch and answer `_NO_RUNNING_STEP`.

**O-27. Defect: `ci_session_topology(turns=())` raises `IndexError`.** The guard formats
`turns[-1]` when `turns` is empty (`ci.py` 94–97). Test, then name the empty case. Lands in the
test harness after the move.

**O-28. The Workspace package's folder (stage 5, before hosts and workspace H-9).** Fields first:
`WorkspaceEscapeError` (`daemon/workspace/target.py:36-37`) moves to `workspace/folder.py`. Functions
second: `resolve_workspace_arg` (12-27) and `workspace_target` (40-49) to `folder.py`. The daemon's
file listing (`listing.py:36-216`) does not move: it is a second copy of the service host's
`listing.ts`, and one rule in two languages is a fault. Its one use, a folder attachment's file list
(`attachments.py:134-150`), takes the list from the Input instead (window and editor W11 sends it),
and hosts and workspace H-9 deletes `listing.py`. This card is the orchestration side of the
workspace move (master stage 7 needs it); the hosts and workspace plan maps the two source files
and cites these two homes. Callers follow: `daemon/sessions/build.py`,
`routes_open.py`, `attachments.py:15-16`. The package sits beside `workspace/git_rules.py` (O-14).
This card creates the homes; hosts and workspace H-9 then deletes the daemon's remaining Workspace
copy. Gates: the attachment tests (`tests/test_turn_attachments_*.py`) and `editor_tree`, each alone;
a folder attachment test that sends its file list with the Input.

**O-29. App's tables to orchestration's owners (stage 5, before daemon DM9).** Fields first:
`App.tasks` and `App.runs` (`app_state.py` 31-32) and the end cleanups (85-96) → `background_work.py`;
`language_cache`, `language_flights`, `language_children` (41-46) → `language/views_cache.py`, with
`language_child.py` moved whole to `language/child_process.py`; `topology_runs` (37) →
`applications/one_shot_runs.py`; the recent-workspaces file → `workspace/recent_workspaces.py`.
Functions second: `routes_work.py` 10-74's logic, `daemon/sessions/language.py` 15-107,
`routes_topology.py` 72-77, 129-164, 192-227, 240-288 (one defaults loop), `workspaces.py` 20-244, and
`routes_catalog.py` 119-140 → `registry/status_buckets.by_workspace`. The daemon keeps calling through App until DM9 and DM11 replace each
field with the owner. Gates: `test_background_tasks_end_with_session.py`, the language route tests,
`test_one_shot_run_route.py`, `test_one_shot_status_route.py`, `test_recent_workspaces_temp_paths.py`.

**O-30. Stopping and ending (stage 5, before daemon DM10 and DM17).** Fields first: the stopping
flag (`App.shutdown_started`, `app_state.py` 39) → `stopping.py`, with `begin_stopping() -> bool`
(the claim at `process.py` 132-138 less its timer, which stays in the daemon's `quit.py`) and
`is_stopping()`. Functions: `interrupt_then_end` (`lifecycle.py` 48-74) and the end and delete
cascades (`routes_end.py` 52-85, `routes_edit.py` 31-41) → `session_ending.py`;
`shutdown_all_sessions` (102-170) → `stopping.end_all_runs`, its seven counts unchanged; the cancel
poll (`routes_end.py` 146-184) → `inputs/cancel_wait.py`, rewritten to read from a cursor. Specs:
`test_quit_sweep_bounds.py`, `test_quit_sweep_fresh_sessions.py`, `test_quit_ends_sessions.py`,
`test_stopping_refuses_queued_turn.py`, `test_end_cascades_to_children.py`,
`test_delete_cascades_to_children.py`, `test_interrupt_while_session_loads.py`. Gate: those.

~~**O-31. The daemon's call surface (stage 6, before daemon DM13 to DM18, which are its first callers;
amended 2026-12-13).** The `/exit` message that reaches the model before the session ends is a defect of the topology's Trigger, not of the builder: orchestration O-40. `registry/initials.py` is given the role check, since `prompts/` is its sibling.
`vocabulary/refusals.py` exists, with `Stopping` (`DaemonStopping` renamed) and the one-shot run refusals
(`f20e015f`); it gains `UnknownSession`, `FieldRefused`, `CreateRefused`, `RootNotServed`, `Abandoned` and
`Stopped` here (the language route catches `ChildAbandoned` today, which becomes `Abandoned`). Then
`registry/initials.py` (one table for `routes_open.py` 40-166 and `routes_edit.py` 71-232, whole-body check
before any write); `opening/open_session.py` (workspace made last); `inputs/turn.py` (the one `UserMessage`
builder, from `routes_turn.py` 83-145, 170-201 and `routes_agent.py` 63-116; it makes no stopping check: `ProgramStop.refuse_while_stopping` is made by `TurnDispatcher` itself, `turns/dispatcher.py:78-82`); `catalog.resolve_record_root`; `records/served_root.py`
(`routes_events.py` 27-49). None of these exists yet. The language route keeps `catalog.get`, since it reads
`manifest.language` as well as the root. Each raises a 1.9 refusal and no message the daemon must parse.
Specs: the DM13, DM14, DM15, DM16 and DM18 spec lists in the daemon plan, which also hold the defect tests.
Gate: those, and `tests/orchestration/registry/test_session_initials_fields.py`.~~ **Struck (sprint 234).** Five modules were to be written in the first wave and first called in the seventh, and the card's gate ran the DM13 to DM18 specs against routes that still held the old code in `routes_turn.py`, `routes_agent.py`, `routes_open.py` and `routes_edit.py`, so the gate could not fail; and `scripts/check_dead_code.py` (vulture over `orchestration`, not over `tests`) would stop the commit or take the functions into a baseline that only shrinks. Each part goes into the card that first calls it, which writes the module and the call in one commit: `inputs/turn.py`, `UnknownSession` and `Stopped` into daemon DM13; `registry/initials.py` with the role check and `FieldRefused` into DM14; `opening/open_session.py` and `CreateRefused` into DM15; `records/served_root.py`, `catalog.resolve_record_root` and `RootNotServed` into DM18; `Abandoned` into DM26, which serves the language view.

**O-32. The daemon's domain modules (stage 5, before daemon DM9.3 and DM13).** Moves, each to the
home of 1.3 to 1.6 that the daemon plan's mapping row names: `daemon/paths.py` 23-46 →
`state_folders.py`; `daemon/runs/records.py` 36-104, 133-202 → `records/catalog.py`, 205-284 →
`records/views.py`, 107-130 → `bundles/bundles.py`, 21-33 → `workspace/git_rules.py`;
`daemon/sessions/attachments.py` and `daemon/text_forms.py` 81-102 → `inputs/attachments.py`;
`daemon/sessions/catalog.py` → `registry/status_buckets.py`; `daemon/sessions/continuation.py` →
`opening/claude_code_transcript.py`. Fields first: the record-summary cache and its lock come with
`records/catalog.py`. Callers in the daemon follow. Gates: `test_records_list_and_bundles.py`,
`test_records_route_blobs.py`, `test_turn_attachments*.py`, `test_attachment_marks.py`,
`test_session_list.py`, `test_continue_from_claude_code.py`, `test_session_worktree.py`.

**O-33. The program's tools (stage 5, after agent library A24).** Agent library A24 moves the six
tools to `tools/run_topology.py` and `tools/listings.py` (ruling 19). This card makes
`opening/tool_set.py` import them, passes the application catalog and the registry in as arguments,
and corrects `list_records`' docstring (`substrate_tools.py:731-733` says `payload.topology`; the
code reads `payload.name`, 778). Gate: `lint-imports`; the three tool test files A24 moves.

**O-34. One listing of the RunRecords under a RunRecord (stage 8, with daemon DM27 and controller 21, its readers; moved 2026-12-13, sprint 234).** Rewrite.
`RunRecord` gains here the starter and whether a person may write, and a held run gives one: this listing is their first reader (amended 2026-12-13, sprint 223). A one-shot application run knows its record root and not who started it: `OneShotRuns.start` takes no parent today, and the route and the `run_topology` tool name none. It takes one here. `run_listing.py` lists a RunRecord's delegate children, pair reviewers and held runs as
`RunRecord` values with their `ParentLink`, from `runs/parent_links.py` and
`session_runs/run_table.py`. Bash tasks are not RunRecords and stay in `background_work.py`. Spec:
`tests/orchestration/session_runs/test_run_listing.py`: a session with one delegate child and one held run lists
both, each naming the session as parent. Needs O-9, O-29. Built so far: `RunRecord` holds `record_root` and `parent`; `OneShotRuns.start(name, inputs, await_completion, timeout_seconds)` takes no parent; `run_listing.py` does not exist, and `routes_work.py` still answers `/children` and `/runs` separately. Read against sprint 229's code (2026-12-13): the three files now carry a `refuse_while_stopping` argument (`one_shot_runs.py:105, 228`, `run_table.py:85, 125`, `background_work.py:23`), and nothing else this card names has moved: `OneShotRuns.start` (line 118) still takes no parent, `run_listing.py` does not exist, and `routes_work.py` still has `session_children` (line 29) and `session_runs` (line 42). Moved to stage 8 (sprint 234): the route DM27 makes had no reader in any card, since the controller plan said only that the polls "can become one read" (controller plan, section 5). DM27 now makes `RunListing` (`web/controller/run_record/run_listing.ts`, three polls of 3 s, 2 s and 500 ms) read it in the same commit and deletes `/children` and `/runs`; controller 21 needs DM27 for the `RunRecord` on the wire. `/tasks` stays a poll of its own: bash tasks are not RunRecords.

**O-36a. The program's owners are built in orchestration, once (stage 6, before daemon DM0 and the DM9 cards that remain; added 2026-12-13; split from O-36 on 2026-12-13).** `daemon/app_state.py` builds `Responders`, `OneShotRuns`, `ProgramStop` and `SessionOpening` and hands them to each other through lambdas (`daemon/app_state.py` lines 44, 48, 64, 72) and a `cast` (line 82), and `install_registry` (line 88) builds `Sessions` around a `functools.partial` of `topology_from_manifest`. That is a second composition root beside `sessions.py`. Fields first: `SessionOwners` is declared twice, in `opening/from_manifest.py:44` (five attributes) and `stopping.py:28` (two); `stopping.py` takes the catalog and `SessionEnding` it reads as arguments, and the one declaration stays where the opening reads it. `SessionOpening` drops its `context_cache` field (`from_manifest.py:60`) and reads `responders.context_cache`, which is where that cache lives. `OneShotRuns` drops its `tail_seq` argument (`one_shot_runs.py:103, 112, 298`) and reads the record's tail through `records/record_tail.py`, orchestration's since `9cb4b42c`. Functions second: `sessions.py` builds the owners once, in one order, each with every collaborator it uses; the one cycle, that the opening reads the session owners `Sessions` builds while `Sessions` takes the opening's factory, is closed by `Sessions` passing itself to the `SessionOpening` it builds. The daemon's callbacks stay arguments (`report_run_faulted`, `report_run_started`, `report_run_finished`, `report_session_created`, `report_model_probe_failed`, and the stopping refusal `_refuse_while_stopping` of sprint 229), since the signals and the stop are the daemon's. `daemon/app_state.py` calls the one builder in place of its own wiring and keeps `install_registry` and its field names until O-36, so the daemon runs between the two cards. Read against sprints 227 and 229 (2026-12-13): both are in the tree and the card stands as written. Spec: `tests/orchestration/session/test_session_owners.py` builds the owners and checks that each holds the one instance of what it shares. Gate: `git grep -nP 'class SessionOwners' -- orchestration` prints one line; `lint-imports`; the daemon and orchestration suites, unchanged.

**O-36. App holds the built owners, `daemon/app_state.py` becomes `daemon/application.py`, and `install_registry` is gone (stage 6, after O-36a and before daemon DM0; added 2026-12-13; split from O-36a on 2026-12-13).** Until `install_registry` runs, `App.sessions` is `None`: the branches that test `sessions is None` stand in several daemon files (`git grep -c 'sessions is None' -- daemon` lists them), and one test, `tests/test_reread_language_characterization.py:252`, pins the 503 `session registry not initialized` that those branches answer, which no running daemon can give, since the listeners start after the install. `App` is built from the owners O-36a builds and holds references to them; `daemon/app_state.py` becomes `daemon/application.py`; `install_registry` is gone; those branches and the 503 case go; and every test file that calls `app.install_registry(...)` (`git grep -c install_registry -- 'tests/*.py'` lists them with their calls) passes the sessions folder to `App` instead. Read against sprints 227 and 229 (2026-12-13): both are in the tree and the card stands as written. Spec: `test_composition_root.py` and those files. Gate: `git grep -nP 'install_registry' -- '*.py'` prints nothing; `grep -nP 'lambda|cast\(' daemon/application.py` prints nothing; `git grep -n 'sessions is None' -- daemon` prints nothing; `lint-imports`; the daemon and orchestration suites.

Amended 2026-12-13 before O-36 dispatch: after O-36a, the transitional install_registry method is in `orchestration/sessions.py` on `ProgramOwners`, so O-36 changes that owner to complete construction as well as replacing App's temporary inheritance with held references. Its existing composition spec is `tests/test_server_composition_111.py`, and the new owner-sharing and stopping specs follow the constructor change. The scope includes every actual Python caller; the server still claims the store and checks its socket before owner construction, and still sets auto_boot=False before its later background scan. Final caller audit includes tests/_quit_lock_holder.py and the remaining App type importers. Six complexity allowances decrease through the per-card orchestration-O36 entry; none grows. The two interrupt fixtures patch the public topology builder before App construction, preserving one registry rather than writing private dispatcher state.

**O-37. The turn queue's cap is read in orchestration (stage 6; added 2026-12-13).** `load_daemon_config` (`daemon/sessions/lifecycle.py` 23-45) reads `[session] turn_queue_cap` from `<state root>/config.toml`. The daemon plan's mapping row sent it to "orchestration's session configuration", and no card moved it; it is the one function left in that file. It goes to `turns/queue_cap.py`, the module that says where the cap `turns/queue.py` enforces comes from, and imports `substrate_home` and `describe_error` from `substrate`, not from `substrate_boundary`. `server.py` calls it and hands the number to `Sessions`. Tests 4 to 6 of `tests/test_server_session_queue_cap.py` (the three `test_config_*`) go to `tests/orchestration/turns/test_queue_cap.py`; tests 1 to 3 stay for DM0. The file `daemon/sessions/lifecycle.py` is empty and deleted. Gate: `tests/orchestration/turns/test_queue_cap.py` (the default, the file's value, a malformed file); `git grep -n load_daemon_config -- daemon` prints nothing; `lint-imports`.

**O-38. Every name in orchestration is a full word (stage 7, after O-16, O-17, O-18, daemon DM25 and test harness 2f F18; added 2026-12-13, moved 2026-12-13, sprint 234).** Orchestration code still changes in stage 7 (O-17, O-18, DM25), and a name corrected before is corrected again in the file they rewrite, so the layer is renamed once its last moving card has landed. F18 teaches `check_names.py` every binding first; `python3 scripts/check_names.py --count orchestration/` then prints the names to rename, which the baseline holds. Each becomes a full word, with its callers in `daemon/`, `server.py` and the tests following in the same commit, and its entry leaves `scripts/baselines/entries/orchestration-O-38.json`. The module docstrings that name a sprint or an earlier state go: five name a sprint (`bundles/bundles.py`, `bundles/guidance_level.py`, `drivers/model_class.py`, `language/child_process.py`, `session_runs/build.py`) and four more name what came before (`delegation/delegate_tool.py`, `inputs/cancel_wait.py`, `predicate_budget.py`, `stopping.py`), against principle 7; each says what its file is. `command_line/chat.py` prints that `/list applications` and `/run` are not shipped (lines 172-175, 190-192) while the daemon serves both (`handler.py:181` `POST /api/topology/<name>/run`, `handler.py:193` `GET /api/applications`); the two commands call those routes, and the notice at line 170 that `/list records` is not implemented is read against the daemon at the same time. Gate: `check_names.py` names no file under `orchestration/`; `git grep -niE 'sprint [0-9]+' -- orchestration` prints nothing; `lint-imports`; the orchestration suite.

**O-39. Every name in `tests/orchestration/` is a full word (stage 7, after O-38, B20 and A27; added 2026-12-13).** `python3 scripts/check_names.py --count tests/orchestration/` prints the names. The suite collects the same test ids under the same file names; the entries leave `scripts/baselines/entries/orchestration-O-39.json`. Gate: `check_names.py` names no file under `tests/orchestration/`.

**O-40. Defect: a message that ends the session reaches the model (test, then fix; stage 6; added 2026-12-13, widened 2026-12-13 by sprint 234).** Three paths start the model on a message that ends the session, at the cost of one model call each. (1) `model_on_message_trigger` (`orchestration/session/triggers.py:250-262`) fires on every `UserMessage` that is not continued, has no skill and has no pending change, and it does not read the text; `end_on_exit_trigger` (275-285) fires on the same message when its text is `/exit` (`END_ON_EXIT_SENTINEL`, `vocabulary/kinds.py:32`). In the recorded fixture `tests/orchestration/fixtures/records/session/ci_mode.record/`, seq 37 is the `/exit` `UserMessage`, seq 38 and 39 fire `model` and `session_end`, seq 41 to 45 are the model's producer, its `PromptComposed` and its `ModelReply` (`stub[0]:7f98419b365b`), and seq 47 is `SessionEnded`. (2) With a setting changed first, `session_prompt_change_trigger` (68-78) composes the prompt and `model_on_prompt_trigger` (120-132) starts the model when the prompt completes, with a `when` that reads the phase and the turn count and not the message: `/length short`, then `/exit`. (3) `end_on_turn_cap_trigger` (291-302) ends the session on message `max_turns + 1`, and `model_on_message_trigger` fires on that same message; `model_on_skill_trigger` (135-143) does the same for a skill message past the cap. The fix is one predicate, `orchestration/session/ending_message.py`: `ends_session(context, max_turns)` is true when the message is not continued and its text is `/exit` or its turn number is past the cap. `end_on_exit_trigger` and `end_on_turn_cap_trigger` read it, and `model_on_message_trigger`, `model_on_prompt_trigger` and `model_on_skill_trigger` fire only when it is false, so a Trigger added later reads the same answer. The topology is the one place that knows what ends a session; every route and script that sends the word reaches it. The fix removes seq 38 and 41 to 45 from the fixture, so the card regenerates `ci_mode.record` with `scripts/gen_ci_records.py` and reads the diff. In the app `/exit` opens a dialog (`web/surface/input/input_draft.ts:176`), so the person who meets the defect is the command line's `chat`. Spec first: `tests/orchestration/session/test_session_exit_no_model_call.py` runs three sessions, one whose last turn is `/exit`, one whose last two are `/length short` and `/exit`, and one whose last message is number `max_turns + 1`, and expects in each no `ModelReply` and no `model` producer after that `UserMessage`, and `SessionEnded` with `user_exit` or `turn_cap`; all three fail before the fix. Gate: `test_session_scripted_record.py`, `test_scripted_session_declaration.py`, `test_session_producers.py`; `substrate replay --level 2` on the regenerated record identical.

## 5. What this layer needs, and where the read contradicts the master plan

### 5.1 Needs from other layers

1. **Agent library.** Public names for `ToolCall`, `ToolResult`, `FinalAnswer`, `ToolCallOrigin`,
   the tool Producer factory (today private `_tool_factory`, `topology.py` 51) and the named-to-
   positional argument mapping (today private `_named_to_positional`, `topology.py` 823);
   `StreamingResponder`, `ToolCallingResponder`, `VisionCapable`, `DeterministicResponder`,
   `ModelIntrospection`, the stream item types, `joined_prompt`,
   `CLAUDE_STREAM_JSON`, `full_suite`, `TaskTable`, `TaskStatus`, `suite_describe`,
   `ollama_tools`, `parse_tool_call`, the tool-name constants. The toolkit
   (`topologies/tool_loop/substrate_tools.py`) splits by ruling 19: `inspect_record` stays in the
   agent library (`agents/tools/record_tools.py`); the six program tools come to `tools/`
   (agent library A24 moves them; `opening/tool_set.py` imports them). Order: before O-2.
2. **Daemon.** Nothing for drivers: by ruling 4 the CLI catalog, the resolver, MCP flags and
   config writer, the Ollama probe, the roster and `cli_versions.py` are orchestration's, and O-13
   moves them into `drivers/`; the daemon plan's mapping rows name the same paths. The workspace
   expander (`daemon.workspace.target.resolve_workspace_arg`, `build.py` 35, 85–88) is a workspace
   rule and comes to `workspace/folder.py` in O-28. The sessions folder is `state_folders.py`'s. The daemon's `SessionRegistry` calls move to `sessions.py`'s owners in O-8, and the daemon
   takes `session_errors.py`.
3. **Building blocks.** `ExternalEvent`; `append_at_rest`, `Runtime`, `inject_event`,
   `current_record_root`, `read_record`, `read_range`, `read_first_envelope`, `has_torn_tail`,
   `resolve_blob_payload`, `Record`, `BlobStore`, `replay`, the termination recipes, `View`,
   `Producer`, `Trigger`, `Topology`, `Fragment`, the lifecycle kind constants and `RunStatus`, all
   public. B8 and B9 (a new run on a finalised record) for O-3 and O-18.
4. **Text measures (ruling 3).** `parse`, `profile`, `words`, `relation`, `drift`, `catalog`,
   `PREPROCESSING`, `MIN_WORDS_*` from `substrate.language`; `count_tokens` and `CLAUDE_FACTOR`
   from the agent library. The program-specific names go to `language/settings.py`.
5. **Patterns and applications (rulings 1, 2).** `DEFAULT_ROLES` from `substrate.agents.patterns`;
   the pattern modules land in stage 4, before O-12 moves the three application topologies.
6. **Test harness.** Homes for `ci.py` with the `session`/`daily` CI records, and for
   `demo_topologies.py`.
7. **Surface.** `composite_of`, `childSid`, `runRoot` and `app.runs` keys become `ParentLink` and
   `RunRecord` fields on the wire after O-9; `run_listing.py` (O-34) gives the controller one
   listing of the RunRecords under a RunRecord.

### 5.2 Where the full read contradicts the master plan

1. **"Run" names three things.** Ruling 6 says "a record is a sequence of runs" and "`RunFinalised`
   ends a run": the kernel's run, `RunStarted` to `RunFinalised`. Section 4's `Run` is "a run with a
   record root, its starter … and its parent link": one per record root. The code adds a third: a
   topology run a session holds (`RunTable`, `HeldRun`, `TopologyRunStarted`, the `run` tool,
   `RunOutcome`, `hold.py` 51–64, `structs.py` 270–282), which has its own record root and an owner
   and so is a `Run` with a `ParentLink`. Under ruling 6 one `Run` (record root) holds many kernel
   runs. Settled by master section 4: `run` is the kernel's run and `RunRecord` is the record root;
   this plan uses `RunRecord` (`runs/run_record.py`, O-3).
2. **Ruling 6 changes behaviour the code already has by an earlier ruling.** `turn_sync` already
   accepts a turn on an ended session, by "Architect ruling 2026-09-25" (`registry.py` 1118–1123):
   it flips the manifest to parked and resumes past `RunFinalised`. Ruling 6 replaces that path, not
   an absent one; O-3 records the supersession. The session topology already avoids the count trap
   (`finalise_on(SessionEnded)`, `topology.py` 1939–1941); the trap B8/B9 must close is in
   count-based recipes on a continued record. Master ruling 6 cites the same lines as the trap.
3. **Ruling 4, taken whole.** It names the CLI adapter table, version pins, probes and the
   resolver, which this plan now places in `drivers/` (O-13). Its list also names the
   context-window chain and documented table (`context_windows.py`, `transcript.py` 51–180) and the
   model class (`model_class.py` 29–103). Both go to `drivers/`, not `prompts/` as the earlier draft
   had them.
4. **Ruling 2's list omits two manifests.** `substrate/topologies/applications/` holds
   `code_review.manifest.toml` (whose builder makes `fanout_review_topology`, `applications.py`
   28–46, under the wire name `code_review`) and `daily.manifest.toml`, which ruling 2 does not
   name. This plan moves all five manifests (O-12) and keeps the wire name `code_review`.
5. **Section 7's "nothing imports a name starting `_`"** is broken in this part in four places the
   rulings do not mention: `_tool_factory` (`topology.py` 51), `_named_to_positional` (823),
   `_record_state` and `_scan_record_status` exported by the seam (`substrate_boundary.py`
   112–113, 288–289). The first two need agent-library public names (5.1); the last two become
   `registry/record_status.py`'s public functions.
6. **The importer count.** The earlier draft and O-16 said 104 importers of
   `substrate_boundary.py`; `grep -rlE '^\s*(from|import) substrate_boundary' substrate-ui
   --include=*.py | grep -v _deprecated | wc -l` gives 100 on this branch.
7. **The CI records cannot stay in substrate.** `ci.py` 67–70 says the committed `session` and
   `daily` records fingerprint its factory. When the session topology leaves substrate (stage 5),
   substrate can no longer regenerate those records, so they move with `ci.py` to substrate-ui's
   test harness; section 3 of the master plan keeps examples in substrate, but these two records
   are of the program's topology, not an example's.
8. **Paths other plans give this package that this plan does not take.** Substrate tests part 1
   (row for `test_context_window_chain_294.py`, card R5) sends the context-window tests to
   `prompts/context_window.py`; ruling 4 and section 1.5 place the chain at
   `drivers/context_window.py`, so that plan's row should read `drivers/`. The building-blocks plan
   moves `topologies/applications/__init__.py` to `applications/__init__.py`; that file is a
   re-export hub of three topology names (22-31), and check 3.6 keeps every `__init__.py` here
   empty, so its imports go and each caller imports the module; its three CI factories
   (`topologies/__init__.py` 95-160) are fixtures and follow `ci.py` to the test harness.
   Substrate tests part 2's `support/registry_build.py` is a test module under
   `substrate-ui/tests/orchestration/support/`, not part of this package; it imports `sessions.py`
   and `registry/*` public names only.
