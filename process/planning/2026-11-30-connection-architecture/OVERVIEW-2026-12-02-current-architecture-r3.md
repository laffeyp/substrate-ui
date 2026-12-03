# OVERVIEW — the architecture as it stands on 2026-12-02 (round 3)

*Supersedes `OVERVIEW-2026-12-02-current-architecture-r2.md` (now in `superseded/`), whose diagrams were hand-drawn text. This round carries the same facts, read from the code on 2026-12-02 and cited by file and line, and draws them in the standard notations a software engineer uses, each as a Mermaid diagram that GitHub renders in place and `mermaid-cli` renders to SVG: a C4 System Context and a C4 Container diagram (Simon Brown's C4 model); a UML deployment diagram; UML component diagrams for the renderer and the server; a UML state machine for the session lifecycle; a flowchart for the session topology's producers and triggers and one for the kernel's append cycle; an entity–relationship diagram for the data on disk; a UML class diagram for the model adapters; a UML sequence diagram for one turn; a data-flow diagram for observability; and a flowchart for the build pipeline. Companion documents in this folder say what should change; this one says only what is.*

## 1. System context (C4 level 1)

```mermaid
C4Context
  title Substrate — system context, 2026-12-02
  Person(user, "The Architect", "Works in one or more sessions, each on a workspace")
  System(app, "Substrate (the app)", "Electron window + Python server hosting the Substrate kernel. Runs tool-using model sessions and keeps a replayable record of each.")
  System_Ext(ollama, "Ollama daemon", "Local and :cloud models over HTTP, default 127.0.0.1:11434")
  System_Ext(clis, "Coding CLIs", "claude, codex, cursor-agent: subprocesses that run their own agent loop")
  System_Ext(ws, "Workspace", "A folder, made a git repository if it is not one; worktrees for isolated sessions")
  System_Ext(web, "The web", "web_fetch, fetch_url_image via headless Chrome")
  Rel(user, app, "types turns, reads the transcript, edits files")
  Rel(app, ollama, "chat, tags, show", "HTTP")
  Rel(app, clis, "one subprocess per model call", "stdin, JSON stream, MCP")
  Rel(app, ws, "reads, writes, diffs, bash", "file system, git")
  Rel(app, web, "fetches", "HTTP")
```

Sources: `server.py` 1834–1853 (the roster from Ollama `/api/tags` and `KNOWN_CLI_ADAPTERS` 1173: `claude`, `codex`, `cursor-agent`); `adapters/models.py` 265–278, 712–860; `topologies/workspace.py`; `topologies/tool_loop/tools.py` (`full_suite()` called today).

## 2. Containers (C4 level 2)

```mermaid
C4Container
  title Substrate — containers and protocols, 2026-12-02
  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
  Person(user, "The Architect")
  System_Ext(ollama, "Ollama daemon", "HTTP, 127.0.0.1:11434")
  System_Ext(clis, "Coding CLIs", "claude, codex, cursor-agent")
  System_Boundary(app, "Substrate.app (a second install, Substrate Next, runs beside it)") {
    Container(main, "Electron main", "Node 24.21.0, electron/main.ts", "spawns the server, opens windows, relays menu and deep links, writes the trace")
    Container(renderer, "Renderer", "Chromium, React 18.3.1, web/", "draws panes; one SessionController per pane; owns every fetch and EventSource")
    Container(server, "Python server", "CPython 3.14, stdlib http.server, server.py", "HTTP + SSE API; builds and runs session topologies; hosts the kernel in-process")
    Container(kernel, "Substrate kernel", "Python package, ../substrate", "Runtime, Bus, record writer, session topology, adapters, language")
    ContainerDb(store, "Store", "$SUBSTRATE_HOME", "sessions/{id}/manifest.json and record/, by-name.json, daemon.sock")
    ContainerDb(traces, "Traces", "~/Library/Logs/{Product}/traces/{boot_id}/", "main.jsonl, window-{id}.jsonl, server.jsonl")
  }
  Rel(user, renderer, "uses")
  Rel_R(main, renderer, "window + preload bridge", "Electron IPC")
  Rel_D(main, server, "spawn, port readback, SIGTERM", "child_process")
  Rel_D(renderer, server, "29 fetch + 5 EventSource sites", "HTTP/1.1 + SSE, one origin")
  Rel_R(server, kernel, "substrate_boundary.py", "in-process")
  Rel_D(kernel, store, "append, follow, read", "file system")
  Rel_D(server, traces, "server.jsonl", "append")
  Rel_U(kernel, ollama, "OllamaResponder", "HTTP")
  Rel_U(kernel, clis, "CliResponder", "subprocess")
```

Not drawn, to keep the edges legible: main writes `main.jsonl` and `window-{id}.jsonl` to the traces; the server reads and writes manifests in the store and listens on `daemon.sock` there; a CLI driver calls the session's tools back over JSON-RPC at `/api/session/{id}/mcp` on the server. Sources: `electron/main.ts` 560–640 (spawn), 724–741 and 879 (window), 336–344 (IPC); `electron/preload.ts` 57–81; `web/vm/client.ts`; `server.py` 118–195 (listeners), 5021 and 195–241 (MCP); `substrate_boundary.py`; `tests/test_substrate_import_boundary.py`.

## 3. Deployment (UML deployment diagram)

```mermaid
flowchart TB
  subgraph mac["«device» macOS, Apple silicon"]
    subgraph bundle["«artifact» /Applications/Substrate.app"]
      exe["Contents/MacOS/Substrate\n«executionEnvironment» Electron 44.4.5"]
      asar["Contents/Resources/app.asar\ndist-main/ (main.js, preload.js), web/dist/"]
      unpacked["Contents/Resources/app.asar.unpacked/\nserver.py, substrate_boundary.py, session_errors.py, demo_topologies.py"]
      py["Contents/Resources/python/\n«executionEnvironment» CPython 3.14.4 + kernel wheel + stdlib zip"]
      native["Contents/Frameworks/python-native/\n.so extension modules"]
      plist["Contents/Info.plist\nCFBundleVersion, SubstrateUICommit, SubstrateKernelCommit, SubstrateKernelVersion"]
    end
    subgraph home["«node» user home"]
      store["~/.substrate/  (Next: ~/.substrate-next, dev: ~/.substrate-dev)\nsessions/, daemon.sock, skills/, prompts/, runs/"]
      logs["~/Library/Logs/Substrate/\nsubstrate.log, traces/{boot_id}/"]
      appsupport["~/Library/Application Support/Substrate/\nuser data, single-instance lock"]
    end
    ollama["«process» Ollama daemon :11434"]
    cliexe["«artifact» claude, codex, cursor-agent on PATH"]
  end
  exe -->|"spawn python3 server.py --port 0"| py
  py -->|"imports"| unpacked
  exe -->|"loadURL http://127.0.0.1:port/"| asar
  py --> store
  exe --> logs
  py --> logs
  exe --> appsupport
  py -->|"HTTP"| ollama
  py -->|"subprocess"| cliexe
```

Sources: `electron-builder.config.js` 54–176 (`files`, `asarUnpack`, `extraResources`, `extraInfo`); `electron/main.ts` 569–582 (packaged paths), 387 and 902 (user data, lock); `scripts/fetch-python-runtime.sh` header; `RUNBOOK-2026-11-12-project-r10.md` §2. Source mode differs in one node: main runs `uv run python server.py --port 0` from `../substrate` and the window loads `web/dist/` served by that server.

## 4. The renderer (UML component diagram)

```mermaid
flowchart LR
  subgraph vm["web/vm — the Presentation Model (no DOM, no framework)"]
    reg["PaneRegistry\npane id → controller"]
    ctl["SessionController ×N\nSnapshot · actions · the fold\n2,414 lines"]
    client["SubstrateClient port\nBrowserSubstrateClient = fetch + EventSource"]
    types["types.ts · *.gen.ts\nSnapshot, envelope kinds, controls, statuses, measures, signals"]
    sdd["instrumentation/sdd.ts\nemit(Signal) → native:signals"]
  end
  subgraph app["web/app — React 18.3.1"]
    App["App.tsx\npanes, focus, view, page"]
    views["PanesView · TopBar · InputBar · ActivityLine\nFooter · FindBar · Dialogs · FirstRun · ContextMenu"]
    meta["MetaView + lenses\nStream · Structure · Scene · Io · Language · SideGraph"]
    pages["RecordsPage · AssayPage · StudioPage"]
    editor["editor/\nEditorView · FileTree · Search · Centre (CodeMirror 6)\nLinesView · BytesView · QuickOpen · links"]
    state["state/ stores\nchrome, context_menu, dialogs, editor, find, first_run, input_bar,\nlanguage, meta, panes, picker, records, settings(localStorage), shell, stream, studio, top_bar"]
    derive["derive/ · keymap.ts\npanes, look, terminal_type, search, control_notes, app_inputs"]
  end
  subgraph reveal["web/reveal — pure functions and the transcript"]
    transcript["transcript/\nTranscript · Row · ModelReply · ThinkingCard · ToolCard · ToolText\nProgressStream · AuthPromptCard · useController · useScrollAnchor"]
    pure["markdown · timeline · language_lens · settings_tail\ntool_format · session_status · follow_bottom · scroll_stick"]
  end
  entry["web/reveal.ts\nentry: registry, window.__vm, render App"] --> reg
  entry --> App
  reg --> ctl
  ctl --> client
  ctl --> types
  App --> views
  App --> meta
  App --> pages
  App --> editor
  App --> state
  App --> derive
  views --> transcript
  transcript -->|"useSyncExternalStore"| ctl
  meta --> pure
  editor -->|"own fetch + EventSource"| server
  client -->|"fetch · EventSource"| server[("Python server\n127.0.0.1:port")]
  sdd -->|"IPC"| main[("Electron main")]
  ctl --> sdd
  App --> sdd
```

Sources: `web/reveal.ts` 13–38; `web/app/App.tsx` header and 276; `web/vm/session_controller.ts` 1–12 and 70–119; `web/vm/pane_registry.ts` header; `web/app/state/*.ts` headers; `web/app/editor/FileTree.tsx` 91, `Search.tsx` 107; `web/reveal/transcript/*`; `web/vm/instrumentation/sdd.ts` 57–90. Persistence in the renderer is one `localStorage` key (`state/settings.ts` 76–83: theme, type size, key binding, look, selection matches, scheme, tool view, terminal type); it never reaches the server. The page's CSP (`web/reveal.html` 13) allows only `'self'` for scripts, styles and connections.

**The fold.** `KIND_DISPOSITION` (`session_controller.ts` 70–115) classifies every envelope kind. Rendered: `SessionStarted`, `UserMessage`, `ModelReply`, `ModelThinking`, `FinalAnswer`, `ToolCall`, `ToolProgress`, `ToolResult`, `HarnessToolCall`, `HarnessToolResult`, `Park`, `Returned`, `SessionEnded`, `SessionWarning`, `SessionChanged`, `TranscriptCompacted`, `BackgroundTaskEnded`, `TopologyRunStarted`, `TopologyRunEnded`, `ReportWritten`, `InputBuildFailed`, `RunFinalised`, `PredicateQuarantined`, `ProducerEmittedInvalidEvent`. Ignored: `PromptFragment`, `PromptComposed`, `LanguageProfile`, `LanguageDrift`, `FileWritten`, `InterruptRequested`, `SessionEndRequested`, `RunStarted`, `TriggerFired`, `ProducerStarted`, `ProducerCompleted`, `ProducerFailed`, `ProducerCancelled`. Envelopes queue and drain once per animation frame; duplicate seqs drop synchronously.

## 5. The server (UML component diagram)

```mermaid
flowchart LR
  subgraph listeners["Listeners (one request thread per connection)"]
    tcp["AppHTTPServer\nThreadingHTTPServer 127.0.0.1:ephemeral"]
    uds["_UnixHTTPServer\n$SUBSTRATE_HOME/daemon.sock"]
  end
  subgraph handler["Handler (server.py, 7,346 lines)"]
    guard["_host_ok (Host) · _origin_ok (Origin)\nbody cap 413 · API_REFUSED per area · SERVER_FAULTED"]
    sess["Sessions\nPOST /api/session · /turn · /interrupt · /end\nGET · PATCH · DELETE /api/session/{id}"]
    streams["Record streams (SSE)\n/api/session/{id}/events · /api/records/by-path/events"]
    editorapi["Editor\n/files · /files/list · /files/find · /file (GET, PUT) · /lines · /bytes · /diff\n/search · /search/replace · /files/watch (SSE)"]
    tasks["Tasks · runs · children\n/tasks · /runs · /children"]
    lang["Language\n/language"]
    mcp["MCP\n/api/session/{id}/mcp (JSON-RPC)"]
    models["Models and CLIs\n/api/models · /api/bundles · /api/cli/{name}/status|logout|pty/* (pty stream SSE)"]
    topo["Topologies\n/api/topology/{name}/run · /status · /api/applications · /api/agent"]
    recs["Records, diff, assays, workspaces\n/api/records · /api/runs/clear · /api/diff · /api/worktree_diff · /api/assays · /api/workspaces"]
    static["Static\n/ → web/dist/reveal.html"]
  end
  subgraph appstate["App (dataclass, lines 136–175)"]
    registry["registry: SessionRegistry"]
    caches["language_cache · responder_cache · model_thinking_cache\nversion_cache · record_summary_cache · assay_cache"]
    pty["cli_pty_sessions + lock"]
    apps["applications · topology_runs · mcp_base"]
  end
  subgraph threads["Threads"]
    boot["boot_scan"]
    drains["cli-pty-<sid> drains"]
    bg["background topology runs"]
    sw["shutdown-waiter"]
    wd["ppid watchdog"]
  end
  trace["_Trace → server.jsonl\nSignal.* from signals_gen"]
  boundary["substrate_boundary.py (246 lines)\nthe one import of substrate"]
  kernel[("substrate kernel")]
  tcp --> guard
  uds --> guard
  guard --> sess & streams & editorapi & tasks & lang & mcp & models & topo & recs & static
  sess & streams & lang & tasks & topo & recs --> registry
  handler --> caches
  models --> pty
  topo --> apps
  handler --> trace
  registry --> boundary
  lang --> boundary
  topo --> boundary
  boundary --> kernel
```

Sources: `server.py` 118–195, 136–175, 472–493 (refusal areas: TURN, FILES, CHILDREN, LANGUAGE, MCP, RUNS, TASKS, SESSION, WORKSPACE, CLI, RECORDS, ASSAYS, TOPOLOGY, MODELS, BUNDLES, AGENT, DIFF), 512–584, 4232–4300, 4322–4410, 6682–6951, 7027–7040, 7095–7340. Handler lines: `_session_create` 4552, `_session_turn` 4805, `_session_interrupt` 5635, `_session_end` 5036, `_session_patch` 6466, `_session_events` 5959, `_record_events_by_path` 5847, `_session_files_watch` 5144, `_session_language` 5912, `_session_mcp` 5021, `_cli_pty_stream_endpoint` 4450, `_topology_run` 6061, `_agent` 6336. Four handlers hold their thread for the connection's life: the two record streams, the workspace watch and the pty stream.

## 6. Session lifecycle (UML state machine)

```mermaid
stateDiagram-v2
  [*] --> parked: POST /api/session (create: manifest, record root, git repository, shape flat | worktree | isolate)
  parked --> running: POST /turn (try_enqueue_turn, per-session lock, TURN_ACCEPTED, session_topology, Runtime.resume)
  running --> parked: Returned, Park, TerminationMatched(pause-await-input)
  running --> running: a second message waits on the lock (up to turn_queue_cap)
  running --> parked: POST /interrupt (cancel_producer, ProducerCancelled, Returned interrupted)
  running --> ended: /exit, POST /end, turn cap, daemon shutdown (SessionEndRequested, SessionEnded, RunFinalised)
  parked --> ended: POST /end (one turn, RunFinalised)
  ended --> parked: POST /turn on an ended session (turn_sync flips ended to parked, same record)
  interrupted --> parked: next turn resumes
  parked --> parked: PATCH driver, bundle, per_turn, tools, driver_params, language, controls (manifest, SessionChanged)
  ended --> [*]: DELETE /api/session/{id}
  note right of interrupted
    boot_scan classifies each manifest from its record's last frame
    RunFinalised: ended
    TerminationMatched(pause): parked
    anything else: interrupted
  end note
```

Sources: `topologies/session_registry.py` 86–98 (`SessionStatus`), 343 (`boot_scan`), 415–458 (`create`), 676–896 (`set_*`), 1035 (`turn_sync`), 1202 (`try_enqueue_turn`), 1248 (`interrupt`); `topologies/workspace.py`; `server.py` 4919–4949, 5036, 5635, 5813, 6466, 654–660 (`_shutdown_all_sessions`); `server.py` 6036 (the comment on resumable ended sessions).

## 7. The session topology (flowchart of producers and triggers)

```mermaid
flowchart TD
  UM(["UserMessage (turn N)"])
  SP["session_prompt\nfirst turn: PromptFragment × sources, SessionWarning?"]
  SK["skill_fragment\n/skill → PromptFragment(skill)"]
  M["model\nPromptComposed → ModelThinking* → ModelReply(stop_reason)"]
  T["tool\nToolProgress* → ToolResult"]
  L["language (manifest.language)\nLanguageProfile × texts → LanguageDrift*"]
  R["return\nReturned(reason) → Park → pause"]
  IF["interrupt_fragment\nPromptFragment(interrupt, precedence 95)"]
  SE["session_end\nSessionEnded → RunFinalised"]
  SS["session_started (once at open)\nSessionStarted(baseline, driver, controls …)"]
  UM -->|"T_SESSION_PROMPT_ON_USER_MESSAGE_CHANGE"| SP
  UM -->|"T_SKILL_FRAGMENT_ON_USER_MESSAGE"| SK
  UM -->|"T_MODEL_ON_USER_MESSAGE"| M
  SP -->|"T_MODEL_ON_SESSION_PROMPT_CHANGE"| M
  SK -->|"T_MODEL_ON_SKILL_FRAGMENT"| M
  M -->|"stop_reason = tool_use · T_TOOL_ON_TOOL_CALL"| T
  T -->|"T_MODEL_ON_TOOL_RESULT · step+1 < turn_max_steps (200)"| M
  T -->|"T_MODEL_WRAP_UP_ON_TOOL_RESULT · at the cap, final=True"| M
  M -->|"end_turn | wrap_up · T_LANGUAGE_ON_REPLY (language on)"| L
  M -->|"end_turn | wrap_up · T_RETURN_ON_REPLY (language off)"| R
  L -->|"T_RETURN_ON_LANGUAGE"| R
  M -->|"model error · T_RETURN_ON_MODEL_ERROR"| R
  M -->|"cancelled · T_RETURN_ON_INTERRUPT"| R
  IR(["InterruptRequested (Shift+Esc)"]) -->|"T_INTERRUPT_FRAGMENT_ON_INTERRUPT_REQUEST"| IF
  IF --> M
  EX(["/exit · SessionEndRequested · turn cap"]) -->|"T_END_ON_EXIT · T_END_ON_END_REQUEST · T_END_ON_TURN_CAP"| SE
  R -.->|"pause_await_input: resume on the next UserMessage"| UM
```

Ten producers (`topologies/session/__init__.py` 1531–1680), nineteen triggers (1146–1164), termination `any_of(pause_await_input(on Returned, resume on UserMessage), finalise_on(SessionEnded))`. Built per turn from `SessionConfig` (`config.py`, 32 fields: `driver`, `driver_name`, `driver_context_tokens`, `seed`, `tools`, `session_id`, `workspace_path`, `per_turn`, `max_turns` 200, `turn_max_steps` 200, `workspace_shape`, `bundle`, `parent_session_id`, `parent_seq_at_call`, `script`, `driver_headroom_frac` 0.6, `first_turn_user_message`, `role`, `role_repo_root`, `parent_context`, `baseline`, `cache_layout`, `memory`, `model_class`, `mcp`, `driver_context_source`, `length`, `tone`, `handoff`, `language`, `run`, `continued_session`).

**The prompt** (`transcript.py` `compose_model_prompt` 569; `plan_history` 450): head (seed, fragments by precedence), the kept turns with the current one last, any interrupt fragment, background-task notices; the model step appends tool results, the tool list and directives and records the text as `PromptComposed`. Fragment sources (`PromptSource`): `role`, `bundle_methodology`, `bundle_style`, `baseline`, `memory`, `skill`, `parent_context`, `continued_session`, `tools_suite`, `control`, `per_turn`, `user_message`, `interrupt`. Roles and skills resolve `<repo>/.substrate/…` → `~/.substrate/…` → the package. The history window keeps the most recent turns within `driver_context_tokens × 0.6 − head`, counted with the published Claude tokenizer (`token_count.py`); a cut writes `TranscriptCompacted`.

**Tool modes** (`__init__.py` 599–611): `none`; `native` (a `ToolCallingResponder`, Ollama's tool API); `mcp` (a streaming harness driver calls the session's tools back through `/api/session/<id>/mcp`, `mcp_channel.py`); `text`. Tools from `full_suite()`: `add`, `mul`, `read_file`, `list_dir`, `glob`, `grep`, `web_fetch`, `edit_file`, `write_file`, `bash`, `bash_output`, `bash_stop`, `bash_tasks`, `read_image`, `fetch_url_image`; the session adds `skill`, `delegate` (`tool_loop/delegate.py`), `build` and `review` (`runs/`). Bash background tasks follow Claude Code's shape (`tool_loop/background.py`); `BackgroundTaskEnded` lands on the record. Controls: `length` ∈ terse|normal|full, `tone` ∈ blunt|neutral|formal|dry, `handoff` ∈ rare|normal|eager (`vocabulary.py` 344–367).

## 8. The kernel's append cycle (flowchart)

```mermaid
flowchart LR
  subgraph rt["Runtime (kernel/runtime.py) — one asyncio loop; lifecycle, locking, termination"]
    sup["ProducerSupervisor\nproducer tasks, wall-clock and event-count budgets, cancellation"]
    subgraph bus["Bus (kernel/bus.py) — the single writer"]
      inbox["credit-gated inbox\n(lifecycle messages bypass credits)"]
      s1["1 validate / resolve"]
      s2["2 seq + append\nframe = canonical JSON + crc32\npayload > 64 KiB → blob claim check"]
      s3["3 update Views"]
      s4["4 stage Routes"]
      s5["5 evaluate Predicates / fire Triggers\n100 µs budget, quarantine after 3"]
      s6["6 drain control queue FIFO"]
      inbox --> s1 --> s2 --> s3 --> s4 --> s5 --> s6
    end
    term["TerminationPolicy\nthreshold_count · finalise_on · all_completed · cancel_all_others\nquiescence · pause_await_input · any_of · all_of"]
  end
  producers["Producer bodies (async generators)\nemit events"] --> inbox
  s5 -->|"starts producers"| sup
  sup --> producers
  s6 --> term
  s2 --> rec[("Record on disk\nevents-NNNNNN.open.jsonl · blobs/sha256 · manifest.json · sidecar/")]
  rec -.->|"LiveRecord follower, poll 100 ms, read-only"| readers["api.attach · api.read_record · api.read_range\nprojections: graph, inspect, narrate, replay"]
```

Sources: `kernel/runtime.py` 1–60 and 146–828; `kernel/bus.py` 1–45 and 97–116 (`build_envelope`: `seq, kind, schema, producer, t, payload`); `kernel/supervisor.py`; `kernel/triggers.py` (`PerEvent`, `PerKey`, `WhileTrue`, `Once`, `WallClock`); `kernel/policies.py`; `declaration.py` (`Producer`, `Trigger`, `View`, `Route`, `Slot`, `Initial`, `Fragment`, `Topology`); `constants.py` 26–33 (`SEGMENT_MAX_BYTES` 64 MiB, `FRAME_MAX_BYTES` 1 MiB, `BLOB_THRESHOLD_BYTES` 64 KiB, `BUDGET_US` 100, `HYSTERESIS_K` 3, `POLL_INTERVAL_MS` 100) and 71–82 (the twelve reserved lifecycle kinds `substrate.RunStarted` … `substrate.RunFinalised`); `record/record.py`, `framing.py`, `blobstore.py`, `live.py`, `sidecar.py`; `conformance/conformance.py` (17 checks); `topologies/bundled.py`.

## 9. Data on disk (entity–relationship diagram)

```mermaid
erDiagram
  STORE ||--o{ SESSION : "sessions/"
  STORE ||--|| BY_NAME_INDEX : "sessions/by-name.json"
  STORE ||--o| DAEMON_SOCK : "daemon.sock"
  SESSION ||--|| SESSION_MANIFEST : "manifest.json"
  SESSION ||--|| RECORD : "record/"
  SESSION ||--o| WORKTREE : "sessions/wt/{id} (shape worktree)"
  SESSION }o--o| SESSION : "parent_session_id (delegate child)"
  RECORD ||--|| RECORD_MANIFEST : "manifest.json (advisory)"
  RECORD ||--|{ SEGMENT : "events-NNNNNN[.open].jsonl"
  RECORD ||--|| BLOBSTORE : "blobs/sha256/"
  RECORD ||--o| SIDECAR : "sidecar/"
  SEGMENT ||--|{ FRAME : "one JSON line each"
  FRAME }o--o| BLOB : "payload = claim check when > 64 KiB"
  BLOBSTORE ||--o{ BLOB : "{2 hex}/{64 hex}"
  LOGS ||--o{ BOOT_TRACE : "traces/{boot_id}/"
  BOOT_TRACE ||--|| MAIN_JSONL : ""
  BOOT_TRACE ||--o{ WINDOW_JSONL : "window-<id>.jsonl"
  BOOT_TRACE ||--|| SERVER_JSONL : ""
  SESSION_MANIFEST {
    string session_id "s_{24 hex}"
    string name
    float created_at
    string driver
    json driver_params "think, max_tokens, num_ctx, timeout"
    string workspace
    string workspace_shape "flat | worktree | isolate"
    string record_root
    string status "running | parked | interrupted | ended"
    string bundle
    string seed
    tuple tools
    string role
    string per_turn
    string length
    string tone
    string handoff
    bool language
    string composite_of
  }
  RECORD_MANIFEST {
    string hot_segment
    list sealed_segments
    string run_id "ULID"
    string replay_ceiling
  }
  FRAME {
    int seq
    string kind
    string schema
    json producer
    float t
    json payload
    string crc "crc32, 8 hex"
  }
  BLOB {
    string sha256
    int bytes
  }
  TRACE_LINE {
    string boot_id
    string process "main | window | server"
    int proc_seq
    float wall
    int window_id
    string name "a Signal tag"
    json payload
  }
  MAIN_JSONL ||--|{ TRACE_LINE : ""
  WINDOW_JSONL ||--|{ TRACE_LINE : ""
  SERVER_JSONL ||--|{ TRACE_LINE : ""
```

Sources: `topologies/session_registry.py` 122–160 (`SessionManifest`), 371 and 444 (`wt/`); the installed session's `manifest.json` and `record/manifest.json`, read today; `record/record.py` 1–30 (layout), `framing.py`, `blobstore.py` 34–39; `electron/main.ts` 27–40 (trace line context). The installed record `s_5c3366c20c6443a88dc2e3ec` today: 559 MB, 12,303 frames, 1,073 blob files, 581 `PromptComposed` (all blobbed), 699 `LanguageProfile`, 51 `UserMessage` (none blobbed); raw read 0.25 s, resolved 1.27 s.

## 10. Model adapters (UML class diagram)

```mermaid
classDiagram
  class Responder {
    <<protocol>>
    +respond(request: ModelRequest) ModelResponse
  }
  class ToolCallingResponder {
    <<protocol>>
    +achat_tools_metered(...)
  }
  class StreamingResponder {
    <<protocol>>
    +astream(prompt, system)
    +stream_format
  }
  class VisionCapable {
    <<protocol>>
    +vision_capable() bool
  }
  class ModelIntrospection {
    <<protocol>>
  }
  class DriverMetadata {
    <<protocol>>
  }
  class OllamaResponder {
    -_think: bool = False
    +thinking: bool
    +respond()
    +astream_chat()  «unused by the session»
    +streamed_reply()
    "POST /api/chat, stream False, think self._think, num_ctx, images"
  }
  class CliResponder {
    "async subprocess: claude | codex | cursor-agent; prompt on stdin"
    +arespond()
    -_subprocess_env()
    -_spawnable(argv)
  }
  class DeterministicResponder {
    "scripted replies for CI and harness pins"
  }
  class EnsembleResponder {
    "round-robin over N responders"
  }
  class RateLimited {
    "provider capacity wrapper (rate_limit.py)"
  }
  class ClaudeStreamParser
  class CodexJsonParser
  class ModelRequest {
    +prompt
    +system
    +images: tuple
  }
  class ModelResponse {
    +text
    +thinking: str
    +usage: ModelUsage
  }
  Responder <|.. OllamaResponder
  Responder <|.. CliResponder
  Responder <|.. DeterministicResponder
  Responder <|.. EnsembleResponder
  ToolCallingResponder <|.. OllamaResponder
  VisionCapable <|.. OllamaResponder
  ModelIntrospection <|.. OllamaResponder
  StreamingResponder <|.. CliResponder
  DriverMetadata <|.. CliResponder
  EnsembleResponder o-- Responder
  RateLimited o-- Responder
  CliResponder --> ClaudeStreamParser : parses stdout
  CliResponder --> CodexJsonParser : parses stdout
  Responder ..> ModelRequest
  Responder ..> ModelResponse
```

Sources: `adapters/models.py` 90–197 (the Protocols), 278–386 (`OllamaResponder`; `"stream": False` at 385, `"think": self._think` at 386), 524–607 (`astream_chat`, `_thinking`), 712–860 (`CliResponder`); `adapters/harness_streams.py` 105–192; `adapters/ensemble.py`; `adapters/rate_limit.py`; `adapters/__init__.py` 54–68 (`DriverFamily`: `deterministic`, `ollama`; `DriverParamKey`: `think`, `max_tokens`, `num_ctx`, `timeout`); `server.py` 382–395 (the think probe through `/api/show`). The kernel's own CLI reaches the daemon through `_daemon.py`: the Unix socket first, TCP `127.0.0.1:8765` as fallback.

## 11. One turn (UML sequence diagram)

```mermaid
sequenceDiagram
  autonumber
  actor U as Architect
  participant R as Renderer pane (SessionController)
  participant S as server.py (request thread)
  participant K as Kernel (Runtime, in-process)
  participant D as Driver (Ollama / CLI)
  participant F as Record on disk
  participant E as SSE /events (held per pane)
  U->>R: types text, Enter
  R->>R: local echo row · TURN_SUBMITTED
  R->>S: POST /api/session/{id}/turn {text, attachments?}
  S->>S: _origin_ok, _host_ok, body cap
  S->>S: try_enqueue_turn → admitted (position)
  S->>S: wait on the session's threading.Lock
  S->>F: _next_turn_index_from_record(resolve_blobs=True) — whole-record read
  S->>S: TURN_ACCEPTED
  S->>K: session_topology(SessionConfig from manifest) · turn_sync → Runtime.resume (fresh event loop)
  K->>F: UserMessage
  K->>K: triggers fire · model producer composes the prompt (history window)
  K->>F: PromptComposed (blob if > 64 KiB)
  K->>D: POST /api/chat (stream False) or spawn CLI (stdin prompt)
  D-->>K: reply (content, thinking, tool calls) / JSON stream
  K->>F: ModelThinking?, ModelReply(stop_reason)
  loop while stop_reason = tool_use and step < 200
    K->>F: ToolCall
    K->>K: tool producer runs the tool (bash, read_file, …)
    K->>F: ToolProgress*, ToolResult
    K->>D: next model call
    D-->>K: reply
    K->>F: ModelReply
  end
  opt manifest.language
    K->>F: LanguageProfile × texts, LanguageDrift*
  end
  K->>F: Returned(reason), Park, TerminationMatched(pause-await-input)
  K-->>S: RunResult
  S->>S: manifest status → parked
  S-->>R: {status, final_seq}
  F-->>E: follower read_new() every 0.2 s (attach resolve_blobs=True)
  E-->>R: id: seq / data: envelope, each frame as it lands
  R->>R: seenSeqs → queue → rAF drain → fold → snapshot
  R->>U: rows draw · TURN_ACK when the UserMessage lands
  R->>S: GET /language (200 ms after Returned)
  S->>F: language_view over the whole record
  S-->>R: lanes, shifts, changes
```

Sources: `web/vm/session_controller.ts` (`sendTurn`, `handleEnvelope` 1647, `refreshLanguage` 786–808, `attachStream` 1612); `server.py` 4805–4960 (`_session_turn`, `try_enqueue_turn` 4919, `TURN_ACCEPTED` 4947), 5959–6060 (`_session_events`), 5912 (`_session_language`); `topologies/session_registry.py` 1035 (`turn_sync`), 2016–2026; `topologies/session/__init__.py` (the model and tool producers); `adapters/models.py` 385.

## 12. Observability (data-flow diagram)

```mermaid
flowchart LR
  vocab[("web/vm/signals/versions/current.json\nv0.76 · 167 tags (164 live) · locked 2026-11-20")]
  gen["scripts/gen_kinds.py"]
  ts["web/vm/signals.gen.ts"]
  py["signals_gen.py"]
  vocab --> gen --> ts & py
  subgraph emitters
    W["Renderer · 122 tags\nsdd.ts emit() → microtask batch"]
    M["Electron main · 21 tags\ntraceEmit()"]
    S["Python server · 24 tags\n_Trace.emit()"]
  end
  ts --> W
  py --> S
  W -->|"native:signals IPC"| M
  M --> wj[("window-<id>.jsonl")]
  M --> mj[("main.jsonl")]
  S --> sj[("server.jsonl")]
  S -->|"stdout loss totals"| M
  M -->|"TRACE_LOST"| mj
  chk["Runtime checker in the window\nINVARIANT_BROKEN (T1…T6 …)"] --> W
  gates["harness/shakeout gates\ntrace_files · trace_reader · invariant_signals · *_signals"] --> wj & mj & sj
  reader["scripts/read_trace.py"] --> wj & mj & sj
  parity["pre-commit: typecheck · vocabulary parity (every emitted tag locked, every live tag emitted) · status-literal gate"] --> vocab
  rec[("the session record\nthe fourth stream; the only one the product reads back")]
```

Categories: editor 37, server 21, app 20, window 14, pane 13, session 8, transcript 7, turn 6, stream 5, spec 5, runs 5, picker 4, trace 4, driver 3, records 3, cli 3, bundle 2, workspace 2, slash 2, assays 2, topology 1. Each tag carries `category`, `stratum`, `payload`, `optional_payload`, `field_types`, `note`, `emit_site`. Every trace line carries `boot_id`, `process`, `proc_seq`, `wall`, `window_id`; writes are appends to an open descriptor; no file has a size cap. Sources: `current.json` (counted today), `electron/main.ts` 27–60 and 119, `web/vm/instrumentation/sdd.ts` 57–90, `server.py` 512–584, `harness/shakeout/invariant_signals.ts` header.

## 13. Build, packaging and release (flowchart)

```mermaid
flowchart TD
  src["source trees\nsubstrate-ui + ../substrate HEAD"]
  build["npm run build\ntsc --noEmit · tsc -p harness · tsc -p electron → dist-main/\nmypy server.py · eslint web/ · vite build → web/dist/"]
  runtime["npm run pack:runtime = scripts/fetch-python-runtime.sh\npython-build-standalone 3.14.4 → build/python\nkernel wheel from ../substrate HEAD (never PyPI) · stdlib zipped\n dirty kernel tree → VERIFICATION_BUILD"]
  eb["electron-builder --mac (electron-builder.config.js)\nidentity record (SUBSTRATE_INSTALL) · files · asarUnpack (*.py) · extraResources (python, python-native)\nhardened runtime + entitlements · buildVersion = epoch seconds\nInfo.plist: SubstrateUICommit, SubstrateKernelCommit, SubstrateKernelVersion, SubstrateKernelReleasable"]
  dev["pack:dev / pack:next\n-c.mac.identity=null -c.mac.notarize=false\n→ dist-electron/mac-arm64/Substrate.app · dist-electron-next/.../Substrate Next.app"]
  dist["dist / release.sh\nsign with the Developer ID · notarize (--notarize) · codesign --verify --deep --strict"]
  gates["gates against the built bundle\npackaged_app_smoke · shakeout:packaged (axes A, B, C) · lifecycle_gates\ntranscript_follow · tasks_gate · resume_ended_session · two_installs"]
  install["install (runbook ch. 5 / 5A; release.sh --install)\nosascript quit · mv old bundle → ~/.Trash · ditto → /Applications · xattr -dr quarantine · open with launchd env"]
  src --> build --> eb
  src --> runtime --> eb
  eb --> dev --> gates
  eb --> dist --> gates
  gates --> install
```

Sources: `package.json` scripts; `electron-builder.config.js` 45–176; `scripts/release.sh` 1–30 (seven stages); `scripts/fetch-python-runtime.sh` 1–20; `RUNBOOK-2026-11-12-project-r10.md` chapters 5, 5A, 6.

## 14. Verification

| Layer | What runs | Count |
| --- | --- | --- |
| Kernel | `uv run python -m pytest` over `../substrate/tests` (298 entries); golden-master replay of 19 bundled records; `mypy --strict`; ruff | 1,995 passed / 14 skipped on 2026-11-30 |
| Server | `npm run test:py`: pytest over `tests/` (100 entries), the kernel through the boundary | 445 passed / 5 skipped on 2026-11-29 |
| Window units | `npm run test:unit`: the parity gate, then `tsx --test` over 60 spec files | 274 pass on 2026-11-30 |
| Controller | `harness/vm_smoke.ts` against the harness's own server | 12 steps |
| Shakeout | `harness/shakeout/run.ts`: axis A controller flows on an ephemeral server; axis B real-model tool flows; axis C Electron flows, each spawning its own Electron and server | per run |
| Electron gates | `npm run gates:electron`: axis C, `lifecycle_gates`, `transcript_follow`, `tasks_gate`, the chained gates; 171 files under `harness/shakeout/`, Playwright launching the app with its own `SUBSTRATE_HOME` and user-data dir (`lib/electron.ts`) | exit 0 on 2026-11-30 |
| Packaged | `packaged_app_smoke`, `shakeout:packaged`, `two_installs`, `long_session_open` (37,603 rows), `renderer_crash_recovery`, `csp_holds` against the bundle | runbook steps 10–17a |
| Pre-commit | typecheck, vocabulary parity, status-literal gate | every commit |

## 15. The two repositories

```mermaid
flowchart LR
  subgraph k["substrate (the kernel, pyproject 1.1.2)"]
    k1["src/substrate/\napi · kernel · record · projections · adapters · language · assay\nconformance · declaration · _daemon · cli · templates · reference"]
    k2["src/substrate/topologies/\nsession · tool_loop · session_registry · runs · applications · bundled · workspace\n+ 18 research topologies (best_of_n, fanout_review, pair_coding, debate, swebench_*, …)"]
    k3["tests/ (298) · process/ (BLACKBOARD, KIT_DIARY, WORKING_AGREEMENT, planning/)"]
  end
  subgraph u["substrate-ui (the app)"]
    u1["server.py · substrate_boundary.py · session_errors.py · demo_topologies.py"]
    u2["electron/ main.ts · menu.ts · preload.ts · identity.json"]
    u3["web/ reveal.html · reveal.ts · vm/ · app/ · reveal/ · dist/"]
    u4["harness/ shakeout/ (171) · vm_smoke.ts · pixel/ · fixtures/"]
    u5["tests/ (100) · scripts/ (release.sh, fetch-python-runtime.sh, gen_kinds.py, read_trace.py, sync-kernel.sh)"]
    u6["process/ BLACKBOARD · KIT_DIARY · WORKING_AGREEMENT · planning/ · sprints/\nelectron-builder.config.js · package.json · RUNBOOK-2026-11-12-project-r10.md"]
  end
  u1 -->|"substrate_boundary.py imports"| k1
  u1 --> k2
  u5 -->|"gen_kinds.py reads vocabularies"| k2
```

Stack: Electron 44.4.5 on Node 24.21.0; TypeScript, React 18.3.1, Vite 5, CodeMirror 6; Python 3.14 (bundled CPython 3.14.4 when packaged, `uv` in source mode), stdlib `http.server`, `msgspec`, `rfc8785`, `ulid`; Ollama; the `claude`, `codex` and `cursor-agent` CLIs.

## 16. Sources

Read on 2026-12-02. substrate-ui: `electron/main.ts` (1–60, 260–290, 336–344, 387–403, 519–660, 711–790, 879–1004, 1052–1075), `electron/preload.ts`, `electron/menu.ts`, `electron/identity.json`, `electron-builder.config.js`, `package.json`, `scripts/release.sh`, `scripts/fetch-python-runtime.sh`, `web/reveal.html`, `web/reveal.ts`, `web/app/App.tsx`, `web/app/state/*.ts`, `web/app/editor/*.tsx`, `web/app/*.tsx`, `web/vm/*.ts`, `web/vm/instrumentation/sdd.ts`, `web/vm/signals/versions/current.json`, `web/reveal/transcript/*`, `server.py` (1–23, 118–195, 472–584, 654–660, 1173–1191, 1834–1853, 3738–3743, 4232–4300, 4322–4410, 4439–4610, 4805–4960, 5021–5959, 6001–6061, 6210–6336, 6466, 6682–6951, 7027–7040, 7095–7340), `substrate_boundary.py`, `harness/shakeout/*.ts`, `harness/vm_smoke.ts`, `tests/`. substrate: `src/substrate/api.py`, `app.py`, `_daemon.py`, `constants.py`, `declaration.py`, `kernel/{runtime,bus,topology,triggers,policies,supervisor}.py`, `record/{record,framing,blobstore,live,sidecar}.py`, `projections/`, `conformance/conformance.py`, `adapters/{__init__,models,harness_streams,ensemble,rate_limit}.py`, `language/{__init__,catalog,drift}.py`, `assay/__init__.py`, `topologies/session/{__init__,config,vocabulary,transcript,context_windows,token_count,handoff,skills,roles,model_class,mcp_channel,environment,interrupt_fragment_producer,session_prompt_producer,turn,record,views,context_slice,language_producer,language_lines,language_view}.py`, `topologies/session_registry.py`, `topologies/tool_loop/{__init__,tools,background,agency,delegate}.py`, `topologies/runs/{build,review,hold}.py`, `topologies/{bundled,workspace}.py`, `topologies/applications/registry.py`, `tests/`. On disk: `~/.substrate`, the record `s_5c3366c20c6443a88dc2e3ec`, `~/Library/Logs/Substrate/traces`. Notations: C4 model (Brown), UML 2.5 (OMG), Yourdon/DeMarco data-flow, Chen/crow's-foot ER. Renderer: Mermaid via `mmdc` 12.2.0 on this machine; GitHub renders the same blocks in place.
