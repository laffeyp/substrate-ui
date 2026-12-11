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

The package is the program's domain: sessions as Runs on records, the Inputs into them, the edge
from a Run to the Run that started it, the topology a session runs, its prompts, tools, bundles and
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
| `runs/run.py` | `Run`, `ParentLink`, `Starter` | what a Run is: record root, starter, whether a person may write, parent link | none (frozen values) | standard library | 100 |
| `runs/run_sequence.py` | a record as a sequence of runs | how a record holding several `RunFinalised` is read and continued: the next run on the same record (ruling 6) | none; reads the record | building blocks, `runs/run.py` | 150 |
| `runs/parent_links.py` | the tree of Runs | children, ancestors, descendants deepest first, tree size | none; reads the catalog it is given | `runs/run.py` | 110 |

### 1.3 Registry: the catalog of sessions

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `registry/manifest.py` | `SessionManifest`, `SessionStatus`, `WorkspaceShape` | the manifest's fields, its dict form, the control check | none | `runs/run.py`, `vocabulary/controls.py` | 250 |
| `registry/manifest_file.py` | the manifest on disk | atomic JSON write and read of `<sessions>/<id>/manifest.json` | the manifest files | `registry/manifest.py` | 80 |
| `registry/name_index.py` | the name index | the flocked `by-name.json`, collisions, rename | `<sessions>/by-name.json`, its lock file | `registry/manifest_file.py` | 180 |
| `registry/record_status.py` | a record's status | empty, has envelopes or torn; parked, interrupted or ended from the tail; next turn index | none | building blocks, `registry/manifest.py`, `runs/run_sequence.py` | 150 |
| `registry/catalog.py` | the catalog of sessions | boot scan, create, get, list, remove, the read-modify-write of one manifest | the in-memory manifest map and its write lock; session folders | `registry/manifest_file.py`, `registry/name_index.py`, `registry/record_status.py`, `workspace/git_rules.py` | 380 |
| `registry/manifest_edits.py` | the settings a person may change | which fields change and each check (tools, per-turn, driver params, bundle, controls, language, driver) | the manifest, through `catalog.py` | `registry/catalog.py`, `bundles/bundles.py` | 240 |
| `registry/end_callbacks.py` | what stops when a session leaves | the ordered callbacks that stop a session's tasks and runs | the callback list | standard library | 40 |

### 1.4 Turns and Inputs

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `turns/handles.py` | `TurnHandle`, the running turns | which turn runs for which session and record root | the running-handle map | building blocks | 80 |
| `turns/queue.py` | the turn queue | per-session lock, queue depth and cap, next turn index | lock, depth and turn-index maps | `registry/record_status.py` | 120 |
| `turns/threads.py` | the worker thread of a turn | running `Runtime.run` or `resume` on its own loop; the timed-out stop | none beyond the handle it fills | building blocks, `turns/handles.py` | 150 |
| `turns/dispatcher.py` | a turn on a session | first turn versus later, torn refusal, status flips, the topology factory; its four exceptions | the manifest's status, through `catalog.py` | `turns/*`, `registry/*`, `runs/run_sequence.py` | 240 |
| `inputs/append.py` | an external event on a Run | at rest, live, the wait between; an ended Run starts its next run (O-18) | the record (external events) | building blocks, `turns/handles.py`, `turns/queue.py`, `registry/catalog.py` | 170 |
| `inputs/interrupt.py` | soft and hard interrupt | which live Producer is cancelled, the soft `InterruptRequested`, the pending interrupt | none beyond the record and the cancel | building blocks, `turns/handles.py`, `vocabulary/events.py` | 230 |
| `inputs/manifest_edit.py` | a manifest edit as an Input | the order: the edit, then its `SessionChanged` on the record, as one step (O-17) | none of its own | `registry/manifest_edits.py`, `inputs/append.py` | 110 |

### 1.5 Drivers (ruling 4), bundles, prompts

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `drivers/resolver.py` | a session's driver | which Responder a driver name, params, workspace and session select; the MCP flags and config file (today `daemon/drivers/resolver.py`) | the MCP config files it writes | agent library, `drivers/cli_versions.py` | estimate in O-13's read |
| `drivers/cli_versions.py` | a CLI's pinned version | the CLI adapter table, version pins and probes, the cache-layout refusal (today `daemon/drivers/cli_versions.py`) | the probe cache | standard library | estimate in O-13's read |
| `drivers/context_window.py` | a driver's context window | the five sources in order, the documented table, the model id a command names, the 60 s cache | the cache entries | agent library | 240 |
| `drivers/model_class.py` | a model's class | harness agent, large, medium, small from CLI-ness and parameter size; the `-small` variant | none | standard library | 70 |
| `bundles/bundles.py` | a guidance bundle | the on-disk shape, the C3 `extends` chain, shipped versus user, legacy names | none | `names.py` | 330 |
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
| `mcp_channel.py` | the MCP channel | JSON-RPC for four methods; a call waits for the model step | the channel map | agent library | 175 |
| `workspace/git_rules.py` | the workspace's git rules | init with a first commit, worktrees, detached worktrees, the read-only diff, the per-path lock | the workspace's `.git` | standard library | 150 |
| `workspace/folder.py` | Workspace | the folder a client names (`~/.substrate/sandbox` under the state root, other `~` to the user's home, absolute only; `daemon/workspace/target.py:12-27`) and holding a path inside it (`workspace_target`, 40-49; `WorkspaceEscapeError`, 36-37) | none | `substrate` (`substrate_home`) | 60 |
| `workspace/walk.py` | Workspace walk | which files are in the Workspace for an Input's `@`-attachments (`daemon/sessions/attachments.py:116, 140`): the walk, its ignore rules and skipped folders, and the temp prefix it skips (`daemon/workspace/listing.py:36-216`, `target.py:54`); a named port of the service host's `ignore_rules.ts` and `listing.ts`, which are the reference | none | `workspace/folder.py` | 210 |
| `records/session_record.py` | `SessionRecord`, `Turn` | the reply rule, turns, `turn_replies`, `turn_pairings` | none | building blocks, `vocabulary/*` | 210 |
| `records/context_slice.py` | a text slice of a record | which events in a seq range, at what cap; the slice request's parse | none | building blocks, `records/session_record.py` | 130 |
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
| `opening/tool_set.py` | a session's tools | the full suite narrowed to the allow-list, the bash companions, plus the toolkit, delegate, build, review, run and skill | none | agent library, `delegation/*`, `session_runs/*`, `skills.py`, the toolkit (5.1) | 150 |
| `opening/from_manifest.py` | a manifest as a `SessionConfig` | which manifest field feeds which setting; the workspace expansion; the continued session file | none | `registry/manifest.py`, `session/*`, `opening/tool_set.py`, `drivers/*`, `prompts/baseline.py` | 170 |
| `opening/run_starters.py` | starting a held run for a session | the run's driver per worktree, its folders and ids | none | `session_runs/*`, `drivers/*` | 90 |
| `delegation/child_session.py` | a delegate child | what a child inherits, its `ParentLink`, its first turn, failure classes, the cancel hook | a child's catalog entry, through `catalog.create` | `registry/catalog.py`, `turns/dispatcher.py`, `inputs/interrupt.py`, `records/*` | 160 |
| `delegation/delegate_tool.py` | the `delegate` tool | arguments, caps, standing session, fan-out, schema | the per-tool spawn count | `delegation/child_session.py`, `runs/parent_links.py`, agent library | 360 |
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
| `applications/application_runs.py` | the one-shot application runs | the live-run map and its linger | the live-run map (today `App.topology_runs`) | standard library | 50 |
| `sessions.py` | the composition root | the wiring: which owner gets which collaborator, built once; this is its decision, and it holds no state by design | none | everything below | 120 |
| `session_removal.py` | deleting a session | the order: interrupt, take the turn lock, remove, run the end callbacks; any other order races a live turn | none of its own | `inputs/interrupt.py`, `turns/queue.py`, `registry/*` | 70 |

**Module count: 76 code modules** (4 + 3 + 7 + 7 + 16 + 11 + 10 + 18), plus 17 empty `__init__.py`
(the package root and its 16 folders).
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
| `substrate/src/substrate/session/mcp_channel.py` | `mcp_channel.py` | move (O-14); `SUBSTRATE_MCP_SERVER` from the agent library's public names |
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
| `substrate-ui/daemon/runs/applications.py` | 28–103, 129–140 → `applications/builders.py`; 106–126 → `applications/pair_coding.py`; 143–160 → `applications/application_runs.py`; 21–25 → `applications/catalog.py` | move (O-12); `App` and `resolver` arguments become a driver resolver passed in (5.2); comment 106–109 corrected in O-15 |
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
       applications | sessions | session_removal
       opening
       delegation | session_runs
       session
       inputs
       turns
       registry | prompts | language | skills | mcp_channel
       bundles | records | workspace
       drivers
       runs
       vocabulary | names
   ```

2. **Size and width**: `python ../scripts/check_file_size.py orchestration` exits 0 (no file at
   500 lines or more), and `ruff check --select E501 --line-length 100 orchestration`.
3. **One parent link**: `! grep -rnE 'composite_of|child_root|owner: str' orchestration` after O-9,
   except `runs/parent_links.py` and the legacy read in `registry/manifest.py`.
4. **No string or private loads**: `! grep -rnE 'import_module\(|importlib|__import__|from substrate[.a-z_]*\._|import _' orchestration`.
5. **No seam**: `test ! -e substrate_boundary.py && ! grep -rln substrate_boundary --include=*.py .`
6. **No re-export hubs**: `! grep -lE '^(from|import) ' $(find orchestration -name __init__.py)`.
7. **No resume past a terminal event**: `pytest tests/orchestration/test_run_sequence.py` (O-3): a
   session ended, then sent a message, gives a record whose runs each hold at most one
   `RunFinalised`.
8. **Registration order**: `pytest tests/orchestration/test_session_topology_order.py` compares
   `producer_kinds` and `triggers` of the built manifest with today's lists, byte for byte.
9. **Defect tests**: each of O-19 to O-27 adds `tests/orchestration/test_defect_<name>.py`, red
   before its fix lands.
10. **Coverage**: `python process/planning/2026-12-10-master-refactor/check_coverage.py`.

## 4. The cards, in order

Each card has one owner of data; fields move before functions; the suites in `substrate/tests` and
`substrate-ui/tests` run on every card. Each card begins with a full read of the files it touches.

**O-1. The package and its contracts.** Create `orchestration/` with empty `__init__.py` files and
the contracts of 3.1. First read the import-linter documentation on external packages: a
`forbidden_modules` entry below the top level of a package that is not a root package (here
`substrate.kernel`, `substrate.session`) may error or check nothing. If so, add `substrate` to
`root_packages` or set `include_external_packages` as the docs require, and confirm that the
public names `runs/run_sequence.py` and `registry/record_status.py` use resolve outside
`substrate.kernel`. Gate: `lint-imports`, check 3.2.

**O-2. Vocabulary (fields).** `structs.py` → `vocabulary/events.py` with `Attachment`, `RunSession`;
`vocabulary.py` → `kinds.py`, `prompt_sources.py`, `controls.py`. Every Struct and enum unchanged.
The `vocabulary.py`/`structs.py` cycle (`vocabulary.py` 190; `__init__.py` 12–17) ends because
`events.py` holds the two payload parts and the kind sets built from its classes (`SESSION_KINDS`, 217–252), so no module imports `events.py` back: `kinds.py` holds names only. Needs 5.1. Gate: `scripts/gen_kinds.py --check`, the
session vocabulary tests.

**O-3. `Run`, `ParentLink`, run sequence.** Fields: `runs/run.py` (`record_root`, `starter`,
`writable`, `parent: ParentLink | None`). Rewrite: `turn_sync`'s flip of an ended session to parked
and its resume past `RunFinalised` (`registry.py` 1118–1123) becomes "start the next run on this
record" through `runs/run_sequence.py`. Specs: ruling 6; the kernel's `RunFinalised` contract; the
termination note at `topology.py` 1939–1941, which already uses `finalise_on(SessionEnded)` to
avoid the trap; the trap the new run must not inherit is in the count-based recipes
(`threshold_count`) any topology on a continued record uses, because counts restore from the
whole record. Needs B8, B9. Gate: check 3.7, the turn tests.

**O-4. The manifest and its file.** `SessionStatus`, `WorkspaceShape`, `SessionManifest`,
`_check_controls`, `_manifest_to_dict`, `_manifest_from_dict`, `_replace` → `registry/manifest.py`;
`_atomic_write_json`, `_sessions_base_default` → `manifest_file.py`. The manifest gains `parent`
beside `composite_of`, read from either. Gate: registry tests; today's manifests load.

**O-5. Name index, record status, catalog, end callbacks.** `_FlockedIndex`, `_flocked`,
`NameCollision`, `set_name`, `by_name`, `_read_by_name_index` → `name_index.py`; `_record_state`,
`_scan_record_status`, `_next_turn_index_from_record` → `record_status.py`; boot scan, create, get,
list, `has_session_dir`, removal, `_update_manifest`, with `_manifests` and `_manifest_write_lock`
as its own fields → `catalog.py`; `_on_session_end`, `register_on_session_end`,
`_stop_background_tasks` → `end_callbacks.py`; `list_children`, `descendants` → `parent_links.py`.
Gate: registry and boot-scan tests.

**O-6. Manifest edits.** `_SessionManifestStore`'s seven setters → `manifest_edits.py`, writing
through `catalog.update`. Gate: the `PATCH /api/session` tests.

**O-7. Turns.** `TurnHandle`, `record_root_key`, `running_handle_at`, `_running_handles` →
`handles.py`; locks, depths, cap, turn indices → `queue.py`; `_run_run_sync` and `_run_resume_sync`
(1833–1955, identical but for the coroutine) become one function in `threads.py` with
`_stop_timed_out_turn`; `turn_sync` and its four exceptions → `dispatcher.py`. Gate: turn, queue,
timeout tests.

**O-8. Inputs and the composition.** The three kinds of Input are the three modules of `inputs/`; `append_event` →
`append.py`; `interrupt`, `_cancel_step`, `_schedule_cancel`, `PENDING_INTERRUPT` →
`interrupt.py`; the delete's interrupt-and-lock half → `session_removal.py`; `sessions.py`
replaces `SessionRegistry`. The daemon's calls rewire with its cards (5.2). Gate: interrupt,
append, end and delete tests; `lint-imports`.

**O-9. One parent link (the tree stored three ways).** Rewrite. `composite_of` on the manifest,
the owner key of `RunTable` (`hold.py` 88, 112), and `child_root`/`child_roots` in the delegate's
result (`delegate.py` 306, 423) become one `ParentLink` on the child's `Run`. Old records keep
`child_root`; readers accept it. Specs: master plan noun `ParentLink`; the delegate, pair-coding,
run-table and cascade tests. Gate: check 3.3.

**O-10. The session topology split.** Fields first: the View declarations and `_Vocab`
(`topology.py` 1029–1109) join `session/views.py`; `turn.py` → `turn_state.py`; `run.py` →
`run_report.py`. Then functions as section 2 lists. Rewrite: the closures over `config`'s 35 locals
become functions taking `SessionConfig` and View handles. Specs: check 3.8; the bundled CI record
replays to the same bytes; the session topology tests. Gate: those.

**O-11. The daemon stops building sessions.** Rewrite of `daemon/sessions/build.py` into
`opening/`. `build_session_topology_from_manifest` imports `drivers/resolver.py` and `drivers/cli_versions.py`
directly (ruling 4), and takes the sessions folder, the run and task tables and the workspace
expander as arguments (5.2); the expander stays an argument until the hosts-and-workspace plan
gives it a home below orchestration; the `session_topology(**kw)`
call (153–217) builds `SessionConfig` directly. Specs: session-open, build, review, MCP tool-list
tests. Gate: those; `! grep -rn session_topology daemon/sessions`.

**O-12. Applications.** `application_registry.py` → `catalog.py`; `fanout_review.py`,
`best_of_n_verified.py`, `research_sweep.py` → `applications/` (ruling 2); the manifests and bundle folders
(`code_review`, `best_of_n_verified`, `research_sweep`, `pair_coding`, `daily`) → 
`applications/manifests/`; `daemon/runs/applications.py` → `builders.py`, `pair_coding.py`,
`application_runs.py`, which owns the live-run map now on `App.topology_runs`. Gate: `GET
/api/applications`, `POST /api/topology/<name>/run`; check 3.4.

**O-13. Prompts and drivers.** `daemon/drivers/resolver.py` and `cli_versions.py` → `drivers/` (ruling 4);
`transcript.py`'s token count goes to the agent library (ruling 3), not here; `transcript.py`, `context_windows.py`, `model_class.py`,
`session_prompt_producer.py`, `interrupt_fragment_producer.py` split as section 2 lists. Moves.
Gate: prompt-composition golden tests, context-window tests.

**O-14. The rest of the moves.** One card per target folder: `bundles/`, `records/`, `language/`,
`delegation/`, `session_runs/`, `workspace/`, and `skills.py`, `names.py`, `mcp_channel.py`,
`prompts/roles.py`, `prompts/baseline.py`. Gate: the suites.

**O-15. Defect: the pair-coding comment says the cascade runs both ways.** `applications.py`
107–109 says "ending or removing one cascades to the other"; the cascade walks
`descendants(parent)` only (`registry.py` 572–588). The comment in `applications/pair_coding.py`
states parent to child. Gate: diff review.

**O-16. End of the seam.** Each of the 100 importers of `substrate_boundary.py` imports the owning
module. The `session_topology(**settings)` wrapper (137–144) and the `api` namespace (147–219) go.
The file is deleted, and `substrate/src/substrate/session/` with it. Waits on ruling 18's cards
(T2A-3, T2A-10, H2b-8, F9, F11) and on the daemon's stage-6 rewiring (O-8), so it cannot close
in stage 5 as master section 8 lists it. Gate: check 3.5,
`lint-imports`, both suites.

**O-17. Defect: a manifest edit reaches the record only at the next turn.** Today `set_controls`
says the model step writes `SessionChanged` (`registry.py` 903–905); in fact `session_prompt`
writes it when the next `UserMessage` arrives and `_pending_changes` sees a difference
(`topology.py` 1277–1286, 1589–1608). Rewrite: `inputs/manifest_edit.py` appends
`SessionChanged` through `inputs/append.py` when the edit lands; the change-run Trigger reads
recorded changes, not a comparison with the manifest. Specs: session vocabulary § V (K299); a new
test reads the record between a `PATCH` and the next turn.

**O-18. Defect: a save in an ended session misses the record.** `append_event` refuses an ended
session (docstring at `registry.py` 963–964; the card locates the raise in its read). Rewrite of `inputs/append.py`: an external event on an ended Run
starts its next run (O-3) and is that run's first event after `RunStarted`; the run pauses. Specs:
ruling 6; the editor's save tests. Depends on O-3, and lands after T16 rewrites `editor_save.ts`
(master section 8, defect table).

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
(`bundles.py` 69). Gate: `grep` finds no caller; the suites.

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

**O-28. The Workspace package's folder and walk (stage 5, before hosts and workspace H-9).** Fields
first: `WorkspaceEscapeError` (`daemon/workspace/target.py:36-37`) and `WRITE_TEMP_PREFIX` (54) move to
`workspace/folder.py` and `workspace/walk.py`. Functions second: `resolve_workspace_arg` (12-27) and
`workspace_target` (40-49) to `folder.py`; `_glob_regex`, `_Glob`, `_ignore_rules`, `_ignored`,
`_globs`, `workspace_files` and the walk's constants (`listing.py:36-216`) to `walk.py`, with
`SearchQueryError` (48-49) renamed `GlobError`. Callers follow: `daemon/sessions/build.py`,
`routes_open.py`, `attachments.py:15-16`. The package sits beside `workspace/git_rules.py` (O-14).
This card creates the homes; hosts and workspace H-9 then deletes the daemon's remaining Workspace
copy. Gates: the attachment tests (`tests/test_turn_attachments_*.py`) and `editor_tree`, each alone;
the walk's case table shared with `listing.ts` (hosts and workspace plan) equal on both sides.

## 5. What this layer needs, and where the read contradicts the master plan

### 5.1 Needs from other layers

1. **Agent library.** Public names for `ToolCall`, `ToolResult`, `FinalAnswer`, `ToolCallOrigin`,
   the tool Producer factory (today private `_tool_factory`, `topology.py` 51) and the named-to-
   positional argument mapping (today private `_named_to_positional`, `topology.py` 823);
   `StreamingResponder`, `ToolCallingResponder`, `VisionCapable`, `DeterministicResponder`,
   `ModelIntrospection`, the stream item types, `joined_prompt`, `SUBSTRATE_MCP_SERVER`,
   `CLAUDE_STREAM_JSON`, `full_suite`, `TaskTable`, `TaskStatus`, `suite_describe`,
   `ollama_tools`, `parse_tool_call`, the tool-name constants. The toolkit
   (`topologies/tool_loop/substrate_tools.py`) is the program's: it comes to orchestration
   (`opening/tool_set.py` imports it); the agent-library plan maps the file. Order: before O-2.
2. **Daemon.** Nothing for drivers: by ruling 4 the resolver, MCP flags and config writer and
   `cli_versions.py` (today imported at `build.py` 31–34) are orchestration's, and O-13 moves them
   into `drivers/`; the daemon plan drops its rows for them. The workspace expander
   (`daemon.workspace.target.resolve_workspace_arg`, `build.py` 35, 85–88) is a workspace rule and
   should come to `workspace/`; the hosts-and-workspace plan decides. The sessions folder comes in
   as a path. The daemon rewires its `SessionRegistry` calls to `sessions.py`'s owners (O-8) and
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
   `Run` fields on the wire after O-9.

### 5.2 Where the full read contradicts the master plan

1. **"Run" names three things.** Ruling 6 says "a record is a sequence of runs" and "`RunFinalised`
   ends a run": the kernel's run, `RunStarted` to `RunFinalised`. Section 4's `Run` is "a run with a
   record root, its starter … and its parent link": one per record root. The code adds a third: a
   topology run a session holds (`RunTable`, `HeldRun`, `TopologyRunStarted`, the `run` tool,
   `RunOutcome`, `hold.py` 51–64, `structs.py` 270–282), which has its own record root and an owner
   and so is a `Run` with a `ParentLink`. Under ruling 6 one `Run` (record root) holds many kernel
   runs. The plan needs one of the two renamed before O-3; this layer plan uses "kernel run" for the
   segment until the master plan rules.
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
