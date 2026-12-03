# OVERVIEW — the architecture as it stands on 2026-12-02 (round 2)

*Supersedes `OVERVIEW-2026-12-02-current-architecture.md`, now in `superseded/`, which covered the transport and the read path and little else. This round is the whole system: the two repositories, the four processes, the kernel's run model, the session topology, the session lifecycle, the record format, the renderer's layers, the server's surface, the model adapters, the data on disk, observability, packaging and verification. Everything here was read from the code or measured on this machine on 2026-12-02; each section names its files and lines. Where a count comes from a recorded run rather than today's measurement, the entry says so. Companion documents in this folder say what should change; this one says only what is.*

## 0. The system in one paragraph

Substrate is a runtime that executes a *topology*, a declared set of producers wired by triggers, and writes everything that happens to an append-only, replayable *record*. The daily product is one topology, the *session*: a tool-using model loop that pauses between a user's turns. substrate-ui is the desktop window onto sessions: an Electron app whose renderer draws a projection of each session's record, talks to a Python server that hosts the kernel in-process, and reaches models through that server, which calls Ollama over HTTP or drives a coding CLI as a subprocess. Two repositories: `substrate` (the kernel, a Python package) and `substrate-ui` (the server, the Electron shell, the window, the gates). One module, `substrate-ui/substrate_boundary.py`, is the only place the window's code imports the kernel.

## 1. Processes and lifecycle

```
                 open .app / deep link                 spawn(exe, [server.py, --port, 0], detached)
  launchd ─────────────────────────▶ Electron main ──────────────────────────────────────▶ Python server
                                     electron/main.ts                                      server.py + substrate (in-process)
                                       │   ▲  stdout "server bound port=<n>"                 │
                                       │   │  stdout/stderr relayed as [server]/[server-stderr]│ per model call
                                       │   │  exit → webContents.send("server:dead")           ▼
                                       │ new BrowserWindow(sandbox, contextIsolation,     ┌──────────────────────────────────┐
                                       │   preload.js); loadURL(http://127.0.0.1:<n>/…)   │ Ollama daemon  HTTP <ollama_base_url>│
                                       ▼                                                 │ claude / codex / cursor-agent CLI  │
                                 Chromium renderer                                       │   (async subprocess, stdin prompt) │
                                 web/dist/reveal.html → web/reveal.ts → React            │ bash (tool), git (workspace),      │
                                   │  fetch + EventSource, same origin                   │ sips, headless Chrome (images)     │
                                   └───────────────────────────────────────────────────▶ └──────────────────────────────────┘
                                   │  ipcRenderer: native:signals (window records), menu:*, deep-link, server:dead
```

**Boot.** `main.ts` takes the single-instance lock keyed on the install's user-data directory (902), registers the install's URL scheme (894), spawns the server (`spawnServer`, 560–640) and waits for the port line, then `createWindow(BOOT)` (1000) and installs the menu (1002). The server (`server.py` `main`, 7095–7340) loads the application manifests (`load_manifests`, `GET /api/applications`), binds TCP on an ephemeral port and a Unix socket at `$SUBSTRATE_HOME/daemon.sock` (7146–7187), prints the port line, starts the boot scan on a thread (7188) and the parent-pid watchdog (7329), and serves. The boot scan (`SessionRegistry.boot_scan`, `session_registry.py` 343) walks every session directory and reclassifies each manifest's status against its record's last frame: `RunFinalised` → ended, `TerminationMatched(pause-await-input)` → parked, anything else → interrupted. It publishes each entry compare-and-set so a request landing mid-scan is never overwritten.

**Environment main gives the server** (`main.ts` 600–612): `SUBSTRATE_PARENT_PID` (the watchdog exits the server when main dies), `SUBSTRATE_BOOT_ID` and `SUBSTRATE_TRACE_DIR` (the trace folder the server writes `server.jsonl` into), `PYTHONUNBUFFERED`, `PYTHONDONTWRITEBYTECODE`, the install's store variables, and `PYTHONHOME` when packaged. Packaged, the interpreter is `Contents/Resources/python/bin/python3` and the script `Contents/Resources/app.asar.unpacked/server.py`; in source mode `uv run python server.py` from `../substrate`.

**Quit.** `before-quit`/`will-quit` SIGTERM the server's process group, SIGKILL after a grace (`main.ts` 551–554); the server's SIGTERM handler (7273) runs `_shutdown_all_sessions`, which injects `SessionEndRequested(source=daemon_shutdown)` into every running or parked session so each writes `SessionEnded` and `RunFinalised` and its manifest becomes ended (654–660). Main's last trace record is `APP_QUIT_COMPLETED`; the next boot reads the prior boot's last record to detect an unclean exit (260–290).

**Server death.** On the child's exit main emits `SERVER_EXITED` with the last stderr line's exception type and sends `server:dead` to every window (646–658); the window shows the failure (UI sprint 102).

**Windows.** One at boot; `File › New Window` and a Dock activate with no window open create more (`createWindow`, 711; 1002–1004). Each window is a renderer with its own panes.

**Two installs.** `electron/identity.json` holds two records: Substrate (`com.greenrosesystems.substrate`, store `.substrate`, scheme `substrate`) and Substrate Next (`…substrate.next`, `.substrate-next`, `substrate-next`). `electron-builder.config.js` picks one by `SUBSTRATE_INSTALL`; the lock, logs, store and scheme follow the record, so both run side by side (gate `two_installs.ts`).

## 2. The Electron main process

| Concern | Where | What |
| --- | --- | --- |
| Server child | `spawnServer` 560–640 | spawn, port readback, stdout/stderr relay, `SERVER_SPAWNED`/`SERVER_BOUND`/`SERVER_EXITED`, trace-loss accounting from the server's stdout reports |
| Window | `createWindow` 711–790, 879 | `titleBarStyle: hiddenInset`; `webPreferences: { preload, contextIsolation: true, sandbox: true, nodeIntegration: false }`; `loadURL("http://127.0.0.1:<port>/?atom-transcript=1&electron=1")` |
| Preload bridge | `preload.ts` 57–81 | `window.native`: `platform`, `isElectron`, `onMenuCommand`, `onDeepLink`, `closeWindow`, `pickFolder`, `openRecordDialog`, `signal`, `signalBatch` |
| IPC in | `main.ts` 336–344, 1052–1075 | `native:signal`, `native:signals` (window records → `window-<id>.jsonl`), `native:close-window`, `native:open-record`, `native:pick-folder` |
| IPC out | `webContents.send` | `menu:<command>` (from `menu.ts`), `deep-link`, `server:dead` |
| Deep links | 894–906 | `substrate://session/<id>`; `open-url` on macOS, `second-instance` argv elsewhere |
| Trace sink | header 27–60; `traceEmit` | `~/Library/Logs/<Product>/traces/<boot_id>/{main.jsonl, window-<id>.jsonl, server.jsonl}`; every line carries `boot_id`, `process`, `proc_seq`, `wall`, `window_id`; losses counted and written as `TRACE_LOST`; no size cap |
| HTTP of its own | 680 | one `http.get` liveness probe at startup |

The bridge carries no application data. Every read and write the window makes goes over HTTP to the server.

## 3. The renderer

```
  web/reveal.ts  entry: PaneRegistry({ makeClient: () => new BrowserSubstrateClient() }); window.__vm; render <App/>
   │
   ├─ web/vm/            the Presentation Model (Fowler) — no DOM, no framework
   │    session_controller.ts (2,414 lines)  one per pane: Snapshot, actions, the fold over envelopes
   │    pane_registry.ts                      pane id → controller; the active pane's proxy
   │    client.ts                             SubstrateClient port; BrowserSubstrateClient = fetch + EventSource
   │    types.ts                              Snapshot, TranscriptRow, LanguageView, RecordEnvelope, …
   │    *.gen.ts                              generated from the kernel: envelope kinds, controls, statuses, language measures, signals
   │    instrumentation/sdd.ts                emit(Signal.X, payload) → batched native:signals
   │    tools/check-vocabulary-parity.ts      the parity gate (npm run signals)
   │
   ├─ web/app/           React 18.3.1 — App.tsx owns panes, focus, the open view and page
   │    PanesView, TopBar, InputBar, ActivityLine, Footer, FindBar, Dialogs, FirstRun, ContextMenu
   │    MetaView + lenses: StreamLens, StructureLens, SceneLens, IoLens, LanguageLens, SideGraph
   │    pages: RecordsPage, AssayPage, StudioPage
   │    editor/: EditorView, FileTree, Search, Centre (CodeMirror 6), LinesView, BytesView, QuickOpen, links
   │    state/: chrome, context_menu, dialogs, editor, find, first_run, input_bar, language, meta, panes, picker,
   │            records, settings (localStorage), shell, stream, studio, top_bar   — stores App writes after each render
   │    derive/: panes (split/close/weights), look, terminal_type, search, control_notes, app_inputs
   │    keymap.ts: which action a key takes, given focus and what is open
   │
   └─ web/reveal/        pure functions and the transcript
        transcript/: Transcript, Row, ModelReply, ThinkingCard, ToolCard, ToolText, ProgressStream, AuthPromptCard,
                     useController (useSyncExternalStore adapter), useScrollAnchor, attachments, ansi
        markdown, timeline, language_lens, settings_tail, tool_format, session_status, follow_bottom, scroll_stick
```

**One controller per pane.** `SessionController` holds a `Snapshot` (`types.ts` 213–292): session identity and settings (`sessionId`, `driver`, `bundleSlug`, `length`, `tone`, `handoff`, `think`, `workspacePath`, `workspaceShape`), the folded `transcript: TranscriptRow[]`, `turnIndex`, `parkReason`, `turnFailure`, `backgroundTasks`, `runs`, the language view and its flags, rosters (`driverRoster`, `driverGroups`, `cliVersions`, `bundleRoster`, `liveSessions`, `recentWorkspaces`), `connection`, `topologyGraph`, `rawEnvelopes`, `progressByCallId`, `envelopeCount`. Views subscribe through `useController`; actions (`sendTurn`, `interrupt`, `end`, `setThink`, `setLanguage`, the slash commands) call the client.

**The fold.** Every envelope the stream delivers is classified by `KIND_DISPOSITION` (`session_controller.ts` 70–115). Rendered: `SessionStarted`, `UserMessage`, `ModelReply`, `ModelThinking`, `FinalAnswer`, `ToolCall`, `ToolProgress`, `ToolResult`, `HarnessToolCall`, `HarnessToolResult`, `Park`, `Returned`, `SessionEnded`, `SessionWarning`, `SessionChanged`, `TranscriptCompacted`, `BackgroundTaskEnded`, `TopologyRunStarted`, `TopologyRunEnded`, `ReportWritten`, `InputBuildFailed`, `RunFinalised`, `PredicateQuarantined`, `ProducerEmittedInvalidEvent`. Ignored: `PromptFragment`, `PromptComposed`, `LanguageProfile`, `LanguageDrift`, `FileWritten`, `InterruptRequested`, `SessionEndRequested`, `RunStarted`, `TriggerFired`, `ProducerStarted`, `ProducerCompleted`, `ProducerFailed`, `ProducerCancelled`. Envelopes are queued and drained once per animation frame (sprint 524); duplicate seqs are dropped synchronously (`seenSeqs`).

**Connections.** 29 `fetch` sites and 5 `new EventSource` sites under `web/` (grep, 2026-12-02): the controller's record stream per pane, the by-path record stream for a delegate's record, FileTree's and Search's workspace watches, the CLI sign-in pty stream. All to the one origin the page was loaded from. The page's CSP (`web/reveal.html` 13): `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'`.

**Persistence in the renderer.** One `localStorage` key (`state/settings.ts` 76–83) holds theme, type size, editor key binding, look, selection-match setting, scheme, tool view and terminal type. These never reach the server or a record. Everything else the window shows is derived from the server's answers and the record.

## 4. The Python server

```
  server.py (7,346 lines, one module)
  ├─ listeners   AppHTTPServer(ThreadingHTTPServer) 127.0.0.1:<ephemeral>   |   _UnixHTTPServer $SUBSTRATE_HOME/daemon.sock
  ├─ App         registry: SessionRegistry · applications · topology_runs · language_cache · responder_cache ·
  │              model_thinking_cache · version_cache · cli_pty_sessions · record_summary_cache · assay_cache · mcp_base
  ├─ Handler     one thread per connection (stdlib); do_GET / do_POST / do_PATCH / do_DELETE dispatch by path
  ├─ _Trace      server.jsonl; Signal.* from signals_gen (the same vocabulary as the window and main)
  ├─ threads     boot_scan · cli-pty-<sid> drain · background topology runs · shutdown-waiter · ppid watchdog
  ├─ defences    _host_ok (Host must name this server: DNS-rebinding), _origin_ok (Origin on state-changing methods: CSRF),
  │              body cap (_MAX_BODY_BYTES → 413), API_REFUSED on every 4xx/5xx with its area, SERVER_FAULTED on exceptions
  └─ substrate_boundary.py (246 lines)   the one `import substrate`; tests/test_substrate_import_boundary.py holds the line
```

**Routes**, from the dispatch at 4322–4410 (POST), 6682–6951 (GET), `_session_patch` 6466, `_session_delete` 5813:

| Family | Routes | Handler, line | Notes |
| --- | --- | --- | --- |
| Sessions | `POST /api/session` | `_session_create` 4552 | body `driver`, `name?`, `workspace?`, `workspace_shape?`, `seed?`, `bundle?`, `continue_from?`; 409 on a name collision |
| | `POST /api/session/<id>/turn` | `_session_turn` 4805 | body `text`, `attachments?`; `try_enqueue_turn` (4919) → per-session lock → `TURN_ACCEPTED` (4947) → `turn_sync`; the kernel runs on the request thread |
| | `POST …/interrupt` | `_session_interrupt` 5635 | `Runtime.cancel_producer`; waits up to `max_wait_ms` for `ProducerCancelled` to land |
| | `POST …/end` | `_session_end` 5036 | injects `SessionEndRequested` |
| | `PATCH /api/session/<id>` | `_session_patch` 6466 | `driver`, `name`, `tools`, `per_turn`, `bundle`, `driver_params`, `language`, controls; `workspace`, `workspace_shape`, `seed` fixed at create |
| | `GET /api/session`, `/api/session/<id>`, `/by-name/<n>`, `/api/sessions/by-workspace`; `DELETE /api/session/<id>` | 5750, 5762, 5800, 6892, 5813 | the list is bucketed live/parked/ended/interrupted |
| Record streams | `GET /api/session/<id>/events?since_seq=` | `_session_events` 5959 | SSE; `id: <seq>` per frame; `Last-Event-ID` honoured; `event: end` on a `RunFinalised` past the cursor; 15 s keep-alive comment; attaches `resolve_blobs=True` |
| | `GET /api/records/by-path/events?path=` | `_record_events_by_path` 5847 | SSE for a record by filesystem path (delegate descent); ends on any `RunFinalised` |
| Editor | `GET …/files?dir=`, `/files/list`, `/files/find?q=`, `/file?path=`, `PUT /file`, `/lines`, `/bytes`, `/diff`, `POST /search`, `/search/replace` | 5248, 5365, 5385, 5459, 5219, 5194, 5278, 5407 | writes carry `base_sha256`; `/diff` is the workspace against main |
| Workspace watch | `GET …/files/watch` | `_session_files_watch` 5144 | SSE; `ready` carries the file count and `truncated`; re-walk every `WATCH_POLL_S` 0.5 s up to `WATCH_MAX_FILES` 20,000 |
| Tasks, runs, children | `GET …/tasks`, `POST …/tasks/<t>/stop`; `GET …/runs`, `POST …/runs/<r>/stop`; `GET …/children` | 5567, 5576, 5614, 5621, 5593 | bash background tasks; topology runs the session started; delegate children |
| Language | `GET …/language` | `_session_language` 5912 | kill-switch gate, size-keyed cache, `language_view` over the whole record |
| MCP | `POST …/mcp` | `_session_mcp` 5021 | JSON-RPC `tools/list`, `tools/call` for a harness driver's MCP client; `mcp_base` 195, URL 241 |
| Models, CLIs | `GET /api/models`, `/api/bundles`; `GET /api/cli/<name>/status`, `POST …/logout`; `POST …/pty/start`, `…/pty/stdin/<sid>`, `…/pty/close/<sid>`, `GET …/pty/stream/<sid>` | `_agent_models` 1834; 4439–4537 | roster = Ollama `/api/tags` ∪ installed CLIs (`KNOWN_CLI_ADAPTERS`: `claude`, `codex`, `cursor-agent`) ∪ `deterministic`; the pty stream is SSE |
| Topologies | `POST /api/topology/<name>/run`, `GET …/status?run_id=`, `GET /api/applications`, `/api/agent` | 6061, 6210, 6280, 6336 | one-shot and composite applications from `*.manifest.toml`; `/api/agent` is the find-or-create compat bridge |
| Records, diff, assays, workspaces | `GET /api/records`, `/api/records/<…>`, `POST /api/runs/clear`, `/api/diff`, `/api/worktree_diff`, `/api/assays`, `/api/assay/<…>`, `GET/POST /api/workspaces` | 6830–6951, 7005, 4380, 4386 | the records inspector reads whole records |
| Static | `/` → `web/dist/reveal.html`; else `web/dist/<path>` | `_static`, `_static_root` 7027–7040 | `WEB = web/dist` when built, else `web/` |

Four handlers hold their request thread for the connection's life: the two record streams, the workspace watch and the pty stream.

**Refusal areas.** Every `/api` 4xx/5xx emits `API_REFUSED` with an area from the table at 472–493: TURN, FILES, CHILDREN, LANGUAGE, MCP, RUNS, TASKS, SESSION, WORKSPACE, CLI, RECORDS, ASSAYS, TOPOLOGY, MODELS, BUNDLES, AGENT, DIFF.

## 5. The session lifecycle

```
                POST /api/session                           turn (POST /turn → turn_sync)
  (none) ──────────────────────────▶ parked ◀──────────────────────────────┐
                                       │  Runtime.resume                   │ Returned → TerminationMatched(pause-await-input)
                                       ▼                                   │
                                     running ──────────────────────────────┘
                                       │  SessionEndRequested (/end, /exit, daemon shutdown, turn cap)
                                       │  → SessionEnded → RunFinalised
                                       ▼
                                     ended ───── POST /turn on an ended session → turn_sync flips ended → parked and resumes
                                                 (the record holds one RunFinalised per earlier end)
  boot_scan: record tail RunFinalised → ended · TerminationMatched(pause) → parked · otherwise → interrupted
```

**Create** (`SessionRegistry.create`, `session_registry.py` 415–458): a session id `s_<24 hex>`, a directory under `sessions/`, a manifest, a record root. The workspace becomes a git repository unless `make_repository=False` (`workspace.py`: `git init` and a first commit on a folder not inside one). `workspace_shape` ∈ {`flat`, `worktree`, `isolate`}: a worktree session gets `sessions/wt/<session_id>` on its own branch. `continue_from: {tool: claude_code, path}` imports a Claude Code session file's turns since its last compaction as the earliest history (runbook 5B).

**Turn** (`_SessionTurnDispatcher.turn_sync`, 1035): under the per-session `threading.Lock`, rebuild the topology from the manifest (`session_topology(SessionConfig)`), drive one `Runtime.resume` in a fresh event loop on the request thread, write the status transition. A second message during a turn waits on the lock (`try_enqueue_turn` admits up to `turn_queue_cap`); its `UserMessage` lands when the running turn ends.

**Interrupt** (`interrupt`, 1248): `Runtime.cancel_producer` on the live model or tool producer; `ProducerCancelled` lands; the `return` producer writes `Returned(reason=interrupted)`; Shift+Esc instead injects `InterruptRequested`, which the `interrupt_fragment` producer turns into a prompt fragment for the next model step.

**Settings mid-session.** `set_driver`, `set_driver_params`, `set_bundle`, `set_controls`, `set_tools`, `set_per_turn`, `set_language`, `set_name` (676–896) write the manifest; the next turn's topology reads the new value; a `SessionChanged` frame records `driver`, `bundle`, `per_turn` and `date` changes on the record.

## 6. The session topology

```
   UserMessage (turn N)
        │ T_SESSION_PROMPT_ON_USER_MESSAGE_CHANGE (first turn)        session_prompt ──▶ PromptFragment × sources, SessionWarning?
        │ T_SKILL_FRAGMENT_ON_USER_MESSAGE (/skill)                   skill_fragment  ──▶ PromptFragment(skill)
        │ T_MODEL_ON_USER_MESSAGE / T_MODEL_ON_SESSION_PROMPT_CHANGE
        ▼
      model ──▶ PromptComposed ──▶ [ModelThinking]* ──▶ ModelReply(stop_reason)
        │ tool_use                                        │ end_turn | wrap_up
        ▼ T_TOOL_ON_TOOL_CALL                             ▼ T_LANGUAGE_ON_REPLY (manifest.language) | T_RETURN_ON_REPLY
      tool ──▶ ToolProgress* ──▶ ToolResult             language ──▶ LanguageProfile × texts, LanguageDrift*
        │ T_MODEL_ON_TOOL_RESULT  (step+1 < turn_max_steps = 200)        │ T_RETURN_ON_LANGUAGE
        │ T_MODEL_WRAP_UP_ON_TOOL_RESULT (at the cap; final=True)         ▼
        └──────────────▶ model …                                      return ──▶ Returned(reason) ──▶ Park ──▶ pause
   InterruptRequested ─ T_INTERRUPT_FRAGMENT_ON_INTERRUPT_REQUEST ─▶ interrupt_fragment ──▶ PromptFragment(interrupt, precedence 95)
   model error ─ T_RETURN_ON_MODEL_ERROR; cancel ─ T_RETURN_ON_INTERRUPT
   /exit · SessionEndRequested · turn cap ─ T_END_ON_EXIT / T_END_ON_END_REQUEST / T_END_ON_TURN_CAP ─▶ session_end ──▶ SessionEnded ──▶ RunFinalised
   session_started runs once at open: SessionStarted(baseline, driver, workspace_shape, controls …)
```

Ten producers (`session/__init__.py` 1531–1680), nineteen triggers (1146–1164), termination `any_of(pause_await_input(on Returned, resume on UserMessage), finalise_on(SessionEnded))` (module docstring). Built per turn from `SessionConfig` (`config.py`): `driver`, `driver_name`, `driver_context_tokens`, `seed`, `tools`, `session_id`, `workspace_path`, `per_turn`, `max_turns` 200, `turn_max_steps` 200, `workspace_shape`, `bundle`, `parent_session_id`, `parent_seq_at_call`, `script`, `driver_headroom_frac` 0.6, `first_turn_user_message`, `role`, `role_repo_root`, `parent_context`, `baseline`, `cache_layout`, `memory`, `model_class`, `mcp`, `driver_context_source`, `length`, `tone`, `handoff`, `language`, `run`, `continued_session`.

**The prompt** (`transcript.py` `compose_model_prompt`, 569): the head (seed and the session's fragments by precedence), the kept turns with the current one last, any interrupt fragment, background-task notices; the model step appends tool results, the tool list and directives and records the final text as `PromptComposed`. Fragment sources (`PromptSource`): `role`, `bundle_methodology`, `bundle_style`, `baseline` (the environment at open: workspace, git, platform, driver, date, the project's context file), `memory`, `skill`, `parent_context`, `continued_session`, `tools_suite`, `control` (length and tone texts), `per_turn`, `user_message`, `interrupt`. Roles and skills resolve through layers: `<repo>/.substrate/{prompts,skills}` → `~/.substrate/…` → the package's shipped set. The **history window** (`plan_history`, 450) keeps the most recent turns whose token cost fits `driver_context_tokens × 0.6 − head`; a cut writes `TranscriptCompacted`; tokens are counted with the published Claude tokenizer so a count is the same live and on replay (`token_count.py`). `model_class.py` sets the guidance level by driver class (`harness_agent`, `large`, …).

**Tool modes** (599–611): `none` without tools; `native` when the driver is a `ToolCallingResponder` (Ollama's tool-calling API); `mcp` when the driver streams and `mcp` is set (a harness CLI calls the session's tools back through `/api/session/<id>/mcp`, `mcp_channel.py`); `text` otherwise (the tool list and a JSON directive in the prompt). Tools: `full_suite()` returns `add`, `mul`, `read_file`, `list_dir`, `glob`, `grep`, `web_fetch`, `edit_file`, `write_file`, `bash`, `bash_output`, `bash_stop`, `bash_tasks`, `read_image`, `fetch_url_image`; the session adds `skill` and `delegate` (`tool_loop/delegate.py`) and, through runs, `build` and `review`. The bash tool's background tasks (`tool_loop/background.py`) follow Claude Code's shape: a task id at once, output to a file, read and stop by id, a timed-out foreground command moves to the background; `BackgroundTaskEnded` on the record and `/tasks` for the window.

**Delegation and runs.** `delegate` opens a child session (`parent_session_id`, `parent_seq_at_call`), drives a turn through `turn_sync`, folds the reply back; the window opens the child in a pane beside its caller (`delegate_pane.ts`). `build` and `review` (`runs/build.py`, `review.py`) run a session in its own worktree on a worker thread held by `RunTable` (`runs/hold.py`); `TopologyRunStarted`/`TopologyRunEnded` land on the caller's record and `/runs` lists and stops them.

**Controls.** `Control` ∈ {`length`, `tone`, `handoff`} with positions `terse|normal|full`, `blunt|neutral|formal|dry`, `rare|normal|eager` (`vocabulary.py` 344–367); set by slash command or PATCH, written to the manifest, rendered as fragments.

## 7. The kernel

```
   Topology (declaration.py: Producer[In,Out], Trigger[E,In], View[T], Route, Slot, Initial, Fragment)
        │ Registration (topology.py): producer kinds, views, triggers, routes, initials, termination
        ▼
   Runtime.run / resume (kernel/runtime.py)      one asyncio loop · owns lifecycle, locking, termination
        ├─ Bus (kernel/bus.py)                   the single writer · credit-gated inbox · the six-step append cycle:
        │     1 validate/resolve  2 seq+append  3 update Views  4 stage Routes  5 evaluate Predicates / fire Triggers  6 drain control queue
        ├─ ProducerSupervisor (supervisor.py)    producer tasks, wall-clock and event-count budgets, cancellation
        └─ Record (record/record.py)             segments · manifest.json (advisory) · blobs/sha256 · sidecar/
   Triggers (triggers.py): PerEvent · PerKey · WhileTrue · Once · WallClock          Policies (policies.py): threshold_count ·
   finalise_on · all_completed · cancel_all_others · quiescence · pause_await_input · any_of · all_of
```

**The envelope** (`bus.py` `build_envelope`, 97–116): `{seq, kind, schema, producer, t, payload}` in canonical key order, plus `crc` on disk. One event is one frame is one JSON line (`framing.py`): CRC32 as eight hex digits over the canonical bytes without `crc`; recovery proves each line and cuts at the first torn or mismatched one. Reserved lifecycle kinds (`constants.py` 71–82): `substrate.RunStarted`, `TriggerFired`, `InputBuildFailed`, `ProducerStarted`, `ProducerEmittedInvalidEvent`, `ProducerCompleted`, `ProducerFailed`, `ProducerCancelled`, `InjectionApplied`, `PredicateQuarantined`, `TerminationMatched`, `RunFinalised`. Limits: `FRAME_MAX_BYTES` 1 MiB; `BLOB_THRESHOLD_BYTES` 64 KiB, above which a payload goes to `blobs/sha256/<2>/<64>` and the frame carries `{"$blob", "bytes"}`; `SEGMENT_MAX_BYTES` 64 MiB rolls the hot `.open` segment to a sealed one; `POLL_INTERVAL_MS` 100 for the live follower; a predicate budget of 100 µs with quarantine after 3 consecutive violations. Fsync policies `NoFsync`, `Interval(100 ms)`, `Always`. Sidecars (`diagnostics.jsonl`, `writer_stats.jsonl`) are off-bus and leave the record bit-identical.

**Reading.** `api.read_record(root, resolve_blobs)` whole; `api.read_range(root, a, b)` a seq range; `api.attach(root, resolve_blobs)` a `LiveRecord` follower that never opens a file for writing and never takes the bus lock (`record/live.py`). Projections (`projections/`): `graph`, `inspect`, `narrate`, `replay`. The 17-check conformance suite (`conformance/`) is the release gate; `topologies/bundled.py` ships deterministic CI configs of every bundled topology, and the golden-master tests replay their records byte for byte.

**Topologies shipped beside the session** (`topologies/`): `tool_loop` (the bare agent loop the session is built on), `best_of_n`, `best_of_n_verified`, `fanout_review`, `pair_coding`, `research_sweep`, `code_review`, `code_evolution`, `coding_flow`, `recursive_decomposition`, `adversarial_pair`, `debate`, `natural_conversation` (two variants), `daily`, `game_of_life` (two), `prisoners_dilemma`, `intel_asymmetry`, `swebench_repair`, `swebench_solver`, and `applications/` (manifests the daemon serves at `/api/applications` and runs at `/api/topology/<name>/run`). `assay/` benchmarks a topology's outcome against an external oracle; `tool_loop/agency.py` scores the trajectory, not the artifact.

## 8. Model adapters

| Adapter | Transport | Notes (`adapters/models.py`) |
| --- | --- | --- |
| `OllamaResponder` 278 | HTTP to `ollama_base_url()` (`OLLAMA_BASE_URL` or `127.0.0.1:11434`), `/api/chat` | single-shot (`"stream": False`, 385); `"think": self._think` (default `False`; the server probes `/api/show` and sets `think=True` for a capable model unless `driver_params.think` says otherwise, `server.py` 382–395); `num_ctx`, `max_tokens`, `timeout`; `images` for a `VisionCapable` model; tool calling through Ollama's API (`ToolCallingResponder`); `astream_chat` exists (524) and no session path calls it |
| `CliResponder` 712 | async subprocess: `claude`, `codex`, `cursor-agent`; prompt on stdin, the CLI's JSON stream on stdout | `ClaudeStreamParser`, `CodexJsonParser` (`harness_streams.py`) yield tool call, tool result, reply text, usage; the model step writes `HarnessToolCall`/`HarnessToolResult`; context window resolved live → CLI config → documented table (`context_windows.py`); MCP back-channel for the session's tools |
| `DeterministicResponder` 197 | none | scripted replies for CI and the harness pins |
| `EnsembleResponder` | wraps N responders | round-robin for best-of-N |
| `rate_limit.py` | wraps a responder | provider capacity limits |

`DriverFamily`: `deterministic`, `ollama` (`adapters/__init__.py` 54–55); `DriverParamKey`: `think`, `max_tokens`, `num_ctx`, `timeout`. The kernel's own CLI reaches the daemon through `_daemon.py`: the Unix socket first, TCP `127.0.0.1:8765` as fallback.

## 9. The record on disk, and everything else on disk

```
  $SUBSTRATE_HOME/                           ~/.substrate · ~/.substrate-next · ~/.substrate-dev
  ├─ daemon.sock
  ├─ sessions/
  │   ├─ by-name.json                        name → session id, under a flock
  │   ├─ wt/<session_id>/                    worktree sessions' checkouts
  │   └─ s_<24 hex>/
  │       ├─ manifest.json                   session_id, name, created_at, driver, driver_params, workspace, workspace_shape,
  │       │                                  record_root, status, bundle, seed, tools, role, per_turn, length, tone, handoff,
  │       │                                  language, composite_of
  │       └─ record/
  │           ├─ manifest.json               {hot_segment, sealed_segments[], run_id (ULID), replay_ceiling}
  │           ├─ events-000001.open.jsonl    frames: {seq, kind, schema, producer, t, payload, crc}
  │           ├─ blobs/sha256/<2>/<64>       payloads over 64 KiB (1,073 files on the installed record)
  │           └─ sidecar/                    empty on the installed record
  ├─ skills/<name>/SKILL.md · prompts/<role>.md     the user layer of the resolvers
  ├─ runs/ · topologies/ · sandbox/ · memory/ · bash/ · ci-fixtures/ · recent-workspaces.json
  ~/Library/Logs/<Product>/substrate.log, traces/<boot_id>/{main.jsonl, window-<id>.jsonl, server.jsonl}
  ~/Library/Application Support/<Product>/     Electron's user data; the single-instance lock
  <workspace>/.substrate/{prompts,skills}/      the repository layer of the resolvers
  renderer localStorage                         one key: the window's settings
```

The installed daily-driver record `s_5c3366c20c6443a88dc2e3ec` today: 559 MB, 12,303 frames, 581 `PromptComposed` (all blobbed), 699 `LanguageProfile`, 51 `UserMessage` (none blobbed), 576 `ModelReply`; raw read 0.25 s, resolved 1.27 s.

## 10. One turn, end to end

```
 renderer (pane)                     server (request thread)                           kernel                              record / model
 ───────────────                     ───────────────────────                           ──────                              ──────────────
 InputBar ⏎ → controller.sendTurn    POST /api/session/<id>/turn {text, attachments?}
   local echo row; TURN_SUBMITTED    _origin_ok, _host_ok, body cap
                                     try_enqueue_turn → admitted (position)            waits on the session's threading.Lock
                                     next_turn_index → _next_turn_index_from_record(resolve_blobs=True)   ← whole-record read
                                     TURN_ACCEPTED
                                     session_topology(SessionConfig from manifest)
                                     turn_sync → Runtime.resume (fresh event loop)      UserMessage appended ───────────────▶ frame
                                                                                        triggers fire; model producer:
                                                                                          compose prompt (history window)  ▶ PromptComposed (blob if >64 KiB)
                                                                                          driver call (Ollama HTTP / CLI subprocess) ─────────▶ model
                                                                                          ModelThinking?, ModelReply       ▶ frames
                                                                                        tool producer per ToolCall         ▶ ToolProgress*, ToolResult
                                                                                        … up to 200 steps; wrap-up at the cap
                                                                                        language producer (if on)          ▶ LanguageProfile*, LanguageDrift*
                                                                                        return → Returned; Park; TerminationMatched(pause)
                                     manifest status → parked; response {status, final_seq}
 ◀── SSE /events (held per pane) ◀── _session_events: attach(resolve_blobs=True).read_new() every 0.2 s ◀──────────── follower polls the hot segment
   handleEnvelope → seenSeqs → queue → rAF drain → fold → snapshot → React
   TURN_ACK when the UserMessage lands; refreshLanguage 200 ms after Returned → GET /language
```

The POST's response carries the acceptance and the final seq; the window learns everything in between from the record stream. The three traces (`main.jsonl`, `window-<id>.jsonl`, `server.jsonl`) record the window's and the server's side of the same turn under one vocabulary.

## 11. Observability

**One vocabulary, three emitters.** `web/vm/signals/versions/current.json` (v0.76, locked 2026-11-20): 167 tags, 164 live; by category: editor 37, server 21, app 20, window 14, pane 13, session 8, transcript 7, turn 6, stream 5, spec 5, runs 5, picker 4, trace 4, driver 3, records 3, cli 3, bundle 2, workspace 2, slash 2, assays 2, topology 1; by emit site: 122 in `web/`, 21 in `electron/`, 24 in `server.py`. Each tag carries `category`, `stratum`, `payload`, `optional_payload`, `field_types`, `note`, `emit_site`. `scripts/gen_kinds.py` writes `web/vm/signals.gen.ts` and `signals_gen.py`; the pre-commit hook runs typecheck, the vocabulary parity gate (every emitted tag locked, every locked tag emitted) and a status-literal gate. The renderer's emitter batches records per microtask into one `native:signals` IPC (`sdd.ts` 57–90); main appends them to `window-<id>.jsonl`; the server writes `server.jsonl`; losses are counted and surfaced as `TRACE_LOST`.

**The runtime checker.** The window evaluates invariants on its own signal stream and emits `INVARIANT_BROKEN` (gate `invariant_signals.ts`); T6, the acknowledgment-within-10-s rule, is the one the queued-message case breaks by design.

**Reading it back.** `scripts/read_trace.py` over a boot's folder; `harness/shakeout/trace_reader.ts` and `trace_files.ts` gate the files' shape and the loss accounting.

## 12. Build, packaging and release

```
  npm run build      tsc --noEmit · tsc -p harness · tsc -p electron → dist-main/ · mypy server.py · eslint web/ · vite build → web/dist/
  npm run pack:runtime   scripts/fetch-python-runtime.sh: python-build-standalone 3.14.4 → build/python; the kernel wheel built from
                         ../substrate HEAD (never PyPI); stdlib zipped; .so extensions kept; a dirty kernel tree marks VERIFICATION_BUILD
  npm run pack:dev | pack:next | dist    electron-builder --mac (identity null and no notarize for dev/next; signed + notarized for dist)
  scripts/release.sh [--notarize] [--install]   1 clean trees · 2 tests · 3 runtime · 4 electron-builder · 5 codesign --verify · 6 gates
                                                 against the built bundle · 7 install (quit, trash the old bundle, copy, verify in place)
```

`electron-builder.config.js`: `appId`/`productName` from the identity record; `files` include `dist-main/`, `web/dist/`, `server.py` and its sibling modules, `electron/identity.json`; `asarUnpack` pulls the Python sources to `Contents/Resources/app.asar.unpacked/`; `extraResources` place `build/python` at `Contents/Resources/python` and `build/python-native` at `Contents/Frameworks/python-native`; hardened runtime with `build/entitlements.mac.plist`; `identity` the team's Developer ID and `notarize: true` for releases; `buildVersion` is the epoch second; `Info.plist` gains `SubstrateUICommit`, `SubstrateKernelCommit`, `SubstrateKernelVersion`, `SubstrateKernelReleasable`. The runbook (`RUNBOOK-2026-11-12-project-r10.md`) chains build, gates, quit, trash, install, launch for each install.

## 13. Verification

| Layer | What runs | Count |
| --- | --- | --- |
| Kernel | `uv run python -m pytest` in `../substrate/tests` (298 entries); golden-master replay of 19 bundled records; `mypy --strict`; ruff | 1,995 passed / 14 skipped on 2026-11-30 |
| Server | `npm run test:py`: pytest over `tests/` (100 entries) with the kernel through the boundary | 445 passed / 5 skipped on 2026-11-29 |
| Window units | `npm run test:unit`: the parity gate, then `tsx --test` over 60 spec files in `web/reveal/__tests__` and `web/app/__tests__` | 274 pass on 2026-11-30 |
| Controller | `harness/vm_smoke.ts` against the harness's own server | 12 steps |
| Shakeout | `harness/shakeout/run.ts`: axis A controller flows against an ephemeral server; axis B real-model tool flows; axis C Electron flows, each run spawning its own Electron and server | per run |
| Electron gates | `npm run gates:electron`: axis C, then `lifecycle_gates`, `transcript_follow`, `tasks_gate`, and the chained gates, 171 files under `harness/shakeout/`, launched with Playwright against the app with their own `SUBSTRATE_HOME` and user-data dir (`lib/electron.ts`) | exit 0 on 2026-11-30 |
| Packaged | `packaged_app_smoke.ts`, `shakeout:packaged`, `two_installs.ts`, `long_session_open.ts` (37,603 rows), `renderer_crash_recovery.ts`, `csp_holds.ts` against the built bundle | runbook steps 10–17a |
| Pre-commit | typecheck, vocabulary parity, status-literal gate | every commit |

## 14. The two repositories

```
  substrate/                                   substrate-ui/
  ├─ src/substrate/  api · kernel · record ·    ├─ server.py · substrate_boundary.py · session_errors.py · demo_topologies.py
  │   projections · adapters · language ·       ├─ electron/  main.ts · menu.ts · preload.ts · identity.json
  │   assay · conformance · topologies ·        ├─ web/  reveal.html · reveal.ts · vm/ · app/ · reveal/ · dist/
  │   templates · reference · _daemon · cli     ├─ harness/  shakeout/ (171) · vm_smoke.ts · pixel/ · fixtures/
  ├─ tests/ (298)                               ├─ tests/ (100) · scripts/ (release.sh, fetch-python-runtime.sh, gen_kinds.py, read_trace.py, sync-kernel.sh)
  ├─ process/  BLACKBOARD · KIT_DIARY ·         ├─ process/  BLACKBOARD · KIT_DIARY · WORKING_AGREEMENT · planning/ · sprints/ · archive/
  │   WORKING_AGREEMENT · planning/             ├─ electron-builder.config.js · package.json · RUNBOOK-2026-11-12-project-r10.md
  └─ pyproject.toml (kernel 1.1.2)              └─ build/ (icon, entitlements, python runtime) · dist-electron*/ · runs/packaged/
```

Stack: Electron 44.4.5 on Node 24.21.0; TypeScript, React 18.3.1, Vite 5, CodeMirror 6; Python 3.14 (bundled CPython 3.14.4 when packaged, `uv` in source mode), stdlib `http.server`, `msgspec`, `rfc8785`, `ulid`; Ollama; the `claude`, `codex` and `cursor-agent` CLIs.

## 15. Sources

Read on 2026-12-02. substrate-ui: `electron/main.ts` (1–60, 260–290, 336–344, 387–403, 519–660, 711–790, 879–1004, 1052–1075), `electron/preload.ts`, `electron/menu.ts`, `electron/identity.json`, `electron-builder.config.js`, `package.json`, `scripts/release.sh`, `scripts/fetch-python-runtime.sh`, `web/reveal.html`, `web/reveal.ts`, `web/app/App.tsx`, `web/app/state/*.ts`, `web/app/editor/*.tsx`, `web/app/*.tsx`, `web/vm/*.ts`, `web/vm/instrumentation/sdd.ts`, `web/vm/signals/versions/current.json`, `web/reveal/transcript/*`, `server.py` (1–23, 118–195, 472–584, 654–660, 1173–1191, 1834–1853, 3738–3743, 4232–4300, 4322–4410, 4439–4610, 4805–4960, 5021–5959, 6001–6061, 6210–6336, 6466, 6682–6951, 7027–7040, 7095–7340), `substrate_boundary.py`, `harness/shakeout/*.ts`, `harness/vm_smoke.ts`, `tests/`. substrate: `src/substrate/api.py`, `app.py`, `_daemon.py`, `constants.py`, `declaration.py`, `kernel/{runtime,bus,topology,triggers,policies,supervisor}.py`, `record/{record,framing,blobstore,live,sidecar}.py`, `projections/`, `conformance/conformance.py`, `adapters/{__init__,models,harness_streams,ensemble,rate_limit}.py`, `language/{__init__,catalog,drift}.py`, `assay/__init__.py`, `topologies/session/{__init__,config,vocabulary,transcript,context_windows,token_count,handoff,skills,roles,model_class,mcp_channel,environment,interrupt_fragment_producer,session_prompt_producer,turn,record,views,context_slice,language_producer,language_lines,language_view}.py`, `topologies/session_registry.py`, `topologies/tool_loop/{__init__,tools,background,agency,delegate}.py`, `topologies/runs/{build,review,hold}.py`, `topologies/{bundled,workspace}.py`, `topologies/applications/registry.py`, `tests/`. On disk: `~/.substrate`, the record `s_5c3366c20c6443a88dc2e3ec`, `~/Library/Logs/Substrate/traces`. Recorded counts: BLACKBOARD entries of 2026-11-29 and 2026-11-30 for the test totals.
