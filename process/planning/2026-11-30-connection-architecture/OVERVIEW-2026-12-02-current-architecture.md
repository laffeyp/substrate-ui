# OVERVIEW — the architecture as it stands on 2026-12-02

*What runs, what starts what, what talks to what over which channel, and where the bytes live. Every box and arrow below names the file and line it was read from on 2026-12-02; nothing is inferred from documentation older than the code. Companion to `DESIGN-2026-12-02-app-architecture-r2.md`, which says what has to change; this document says only what is. Diagrams are plain text so they render anywhere the markdown does.*

## 1. Processes

```
                    launches                            spawns (child_process.spawn, detached)
  macOS launchd ───────────▶ Electron main ─────────────────────────────────────────▶ Python server
  (open .app)                electron/main.ts                                         server.py
                                 │                                                        │
                                 │ new BrowserWindow                                      │ imports, in-process
                                 │ (contextIsolation, sandbox,                            ▼
                                 │  nodeIntegration:false, preload.js)              substrate kernel
                                 ▼                                                  ../substrate/src/substrate
                           Chromium renderer                                              │
                           web/dist/reveal.html → web/reveal.ts → React                   │ spawns per model call
                                                                                          ▼
                                                                          ┌──────────────────────────────┐
                                                                          │ Ollama (HTTP, default :11434) │
                                                                          │ claude / codex CLI subprocess │
                                                                          │ bash, git worktree, sips, Chrome│
                                                                          └──────────────────────────────┘
```

Three processes of the app's own, one of them hosting the kernel as a library. The renderer never spawns anything and never touches the file system; it reaches everything through the server's HTTP origin.

**Main starts the server** (`main.ts` 560–640, `spawnServer`). Packaged: `Contents/Resources/python/bin/python3 Contents/Resources/app.asar.unpacked/server.py --port 0`, with `PYTHONHOME` set. Source: `uv run python server.py --port 0` in `../substrate`. The environment carries `SUBSTRATE_PARENT_PID` (the server's watchdog exits when main dies, `server.py` 7287–7329), `SUBSTRATE_BOOT_ID` and `SUBSTRATE_TRACE_DIR` (where the server writes its trace), `PYTHONUNBUFFERED`, `PYTHONDONTWRITEBYTECODE`, and the install's store (`SUBSTRATE_HOME`). Main reads the server's stdout for the line `server bound port=<n>` and relays stdout as `[server]` and stderr as `[server-stderr]` into its own log; on exit it sends `server:dead` to every window.

**Main opens the window** (`main.ts` 724–741, 879): `titleBarStyle: hiddenInset`, `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, preload `dist-main/preload.js`; then `win.loadURL("http://127.0.0.1:<port>/?atom-transcript=1&electron=1")`. The page is served by the Python server, which serves `web/dist/` statically (`server.py` 3738–3743, 7033–7040). The renderer is therefore same-origin with every API it calls.

**Two installs** coexist by identity (`electron/identity.json`): Substrate (`com.greenrosesystems.substrate`, store `~/.substrate`, scheme `substrate://`) and Substrate Next (`…substrate.next`, `~/.substrate-next`, `substrate-next://`). Each takes the single-instance lock keyed on its own user-data directory (`main.ts` 902) and registers its own URL scheme (`main.ts` 894).

## 2. The Electron main process

```
  electron/main.ts
  ├─ spawnServer()            child: python server.py --port 0; stdout→port readback, [server]/[server-stderr] relay
  ├─ BrowserWindow            one window; loadURL(http://127.0.0.1:<port>/…)
  ├─ ipcMain                  native:signal, native:signals (window records → window-<id>.jsonl)
  │                           native:close-window, native:open-record, native:pick-folder
  ├─ app.on("open-url")       substrate://session/<id> deep links (macOS); second-instance on other OSes
  ├─ Menu                     electron/menu.ts → "menu command" messages to the renderer
  ├─ http.get liveness probe  one 500 ms GET / at startup (the only HTTP call main makes)
  └─ trace                    ~/Library/Logs/<Product>/traces/<boot_id>/main.jsonl, window-<id>.jsonl
```

The preload (`electron/preload.ts` 57–81) exposes `window.native` with: `platform`, `isElectron`, `onMenuCommand`, `onDeepLink`, `closeWindow`, `pickFolder`, `openRecordDialog`, `signal`, `signalBatch`. Nothing on the bridge carries application data; the renderer's reads and writes all go over HTTP to the server.

## 3. The renderer

```
  web/reveal.ts  (entry)
    │  new PaneRegistry({ makeClient: () => new BrowserSubstrateClient() })        reveal.ts 38
    │  window.__vm = registry; ReactDOM.render(<App/>)
    ▼
  web/app/App.tsx ──── panes[] ── each pane owns one SessionController          App.tsx 276
    │                                      │
    │  React views                         │  web/vm/session_controller.ts (2,414 lines)
    │  TopBar, PanesView, InputBar,        │   snapshot (Snapshot type) ← fold over record envelopes
    │  ActivityLine, StreamLens,           │   sendTurn / interrupt / end / PATCH settings  → fetchJson
    │  StructureLens, SceneLens, IoLens,   │   attachStream → client.streamRecord(sessionId, lastSeq)
    │  LanguageLens, MetaView,             │   refreshLanguage / refreshTasks / refreshRuns / refreshChildren
    │  RecordsPage, AssayPage, StudioPage, │
    │  Dialogs, FirstRun, editor/*         ▼
    │                              web/vm/client.ts  BrowserSubstrateClient
    │                                fetchJson(path)            → fetch(same origin)
    │                                streamRecord(id, since)    → new EventSource(/api/session/<id>/events?since_seq=)
    │                                streamRecordByPath(root)   → new EventSource(/api/records/by-path/events?path=)
    │
    ├─ web/app/editor/   FileTree, Search, Centre, LinesView, BytesView, QuickOpen, links
    │                     own fetches to /api/session/<id>/files|file|diff|search|…
    │                     own EventSources: FileTree.tsx 91 and Search.tsx 107 → /files/watch
    ├─ web/reveal/transcript/AuthPromptCard.tsx   EventSource → /api/cli/<cli>/pty/stream/<sid>
    ├─ web/app/state/    stores: panes, settings, records, language, stream, shell, context_menu
    ├─ web/app/derive/   pure derivations: panes layout, look, terminal_type, search, control_notes, app_inputs
    ├─ web/reveal/       pure functions: markdown, timeline, language_lens, settings_tail, tool_format, scroll
    └─ web/vm/instrumentation/sdd.ts   emit(Signal…) → window.native.signalBatch(records) → main → window-<id>.jsonl
```

Generated files bind the renderer to the kernel's vocabularies: `web/vm/signals.gen.ts` (the window's signal vocabulary, from `web/vm/signals/versions/current.json`, v0.76, 167 tags), `envelope_kinds.gen.ts`, `controls.gen.ts`, `statuses.gen.ts`, `language_measures.gen.ts` (written by `scripts/gen_kinds.py`; the build fails if they are stale, runbook step 3).

Connections the renderer holds to the one origin `127.0.0.1:<port>`: 29 `fetch` call sites and 5 `EventSource` sites (`grep` over `web/`, 2026-12-02). Every long-lived one is a Server-Sent Events stream.

## 4. The Python server

```
  server.py (7,346 lines)
  ├─ AppHTTPServer(ThreadingHTTPServer)  127.0.0.1:<port>                 server.py 189
  ├─ _UnixHTTPServer                     $SUBSTRATE_HOME/daemon.sock        server.py 118, 7146–7187
  ├─ App (dataclass, 136–175)            registry: SessionRegistry, applications, topology_runs,
  │                                      language_cache, responder_cache, cli_pty_sessions, record_summary_cache, …
  ├─ _Trace (512)                        server.jsonl in $SUBSTRATE_TRACE_DIR; emits Signal.* from signals_gen
  ├─ threads                             boot_scan (7188), cli-pty-<sid> drains (1776), background topology runs (6190),
  │                                      shutdown-waiter (7272), ppid watchdog (7329), one request thread per connection
  └─ substrate_boundary.py (246 lines)   the ONLY module that imports substrate (cards 540–543; tests/test_substrate_import_boundary.py)
```

Route families, from the dispatch at `server.py` 4322–4410 (POST) and 6682–6951 (GET):

| Family | Routes | Shape |
| --- | --- | --- |
| Sessions | `POST /api/session`; `/api/session/<id>/{turn,end,interrupt}`; `GET /api/session`, `/api/session/<id>`, `/by-name/<name>`, `/api/sessions/by-workspace`; `PATCH /api/session/<id>` | request/response; the turn POST runs the kernel under a per-session lock |
| Record streams | `GET /api/session/<id>/events?since_seq=` (`_session_events`, 6001); `GET /api/records/by-path/events` (`_record_events_by_path`, 5887) | SSE, `id: <seq>` per frame, `event: end` on `RunFinalised` |
| Records | `GET /api/records`, `/api/records/<…>`, `/api/runs/clear`, `/api/worktree_diff`, `/api/diff` | request/response, whole-record reads |
| Editor | `GET/PUT /api/session/<id>/file`, `/files`, `/files/list`, `/files/find`, `/lines`, `/bytes`, `/diff`, `POST /search`, `/search/replace` | request/response |
| Workspace watch | `GET /api/session/<id>/files/watch` (`_session_files_watch`, 5154) | SSE; re-walks the tree every 0.5 s, cap 20,000 files |
| Language | `GET /api/session/<id>/language` (`_session_language`, 5912) | request/response; `language_view` over the whole record |
| Models and CLIs | `GET /api/models`, `/api/bundles`; `/api/cli/<name>/{status,logout}`; `/api/cli/<name>/pty/{start,stdin/<sid>,close/<sid>}`; `GET /api/cli/<name>/pty/stream/<sid>` (`_cli_pty_stream_endpoint`, 4459) | the pty stream is SSE |
| Topologies | `POST /api/topology/<name>/run`, `GET …/status`, `/api/applications`, `/api/agent` | background thread per run |
| MCP | `/api/session/<id>/mcp` (`handle_jsonrpc`; base at 195, URL at 241) | JSON-RPC; the back-channel CLI drivers call the session's tools through |
| Assays, workspaces | `/api/assays`, `/api/assay/<…>`, `/api/workspaces` | request/response |
| Static | `/` → `web/dist/reveal.html`; everything else under `web/dist/` | files |

Four SSE handlers hold a request thread for the connection's life: the two record streams, the workspace watch, and the CLI pty stream.

## 5. The kernel, as the server uses it

```
  ../substrate/src/substrate
  ├─ api.py          the public surface (F-API-1): read_record, attach, read_range, Runtime, PerEvent, policies, constants
  ├─ kernel/         bus.py (Bus, envelopes), runtime.py, triggers.py (PerEvent, PerKey, WhileTrue, Once, WallClock),
  │                  policies.py (TerminationPolicy: threshold_count, quiescence, pause_await_input, any_of, …),
  │                  supervisor.py (ProducerSupervisor), composition.py (embedded_substrate)
  ├─ record/         record.py (segments, manifest.json), framing.py, blobstore.py (blobs/sha256/..), live.py (LiveRecord follower),
  │                  sidecar.py, locking.py
  ├─ projections/    graph, inspect, narrate, replay
  ├─ adapters/       models.py: OllamaResponder, CliResponder, DeterministicResponder; Protocols ToolCallingResponder,
  │                  StreamingResponder, VisionCapable; harness_streams.py: ClaudeStreamParser, CodexJsonParser; ensemble.py
  ├─ language/       catalog, drift (Page-Hinkley), measures, lexicons
  ├─ topologies/     session/ (the one the app runs), tool_loop/ (the tool suite), session_registry.py (SessionRegistry,
  │                  SessionManifest), applications/, runs/, and the bundled research topologies
  └─ app.py          what the server imports through substrate_boundary: build, SessionRegistry, language_view, workspace, …
```

**The session topology** (`topologies/session/__init__.py`, built per turn from `SessionConfig` and the manifest) is ten producers wired by nineteen named triggers:

```
  UserMessage ─▶ session_prompt ─▶ (first_message) ─▶ model ──ToolCall──▶ tool ──ToolResult──▶ model … (≤ turn_max_steps=200)
                                                        │                                              │
                                                        │ ModelReply (final)                            │ at the cap: model once more, final=True
                                                        ▼                                              ▼  (T_MODEL_WRAP_UP_ON_TOOL_RESULT)
                                              language (when manifest.language) ─▶ return ─▶ Returned ─▶ Park
                                                                       │
  interrupt_fragment / skill_fragment feed the model mid-turn;         └ T_RETURN_ON_REPLY when language is off
  session_started opens the record; session_end closes it (T_END_ON_EXIT / TURN_CAP / END_REQUEST)
```

Producers at `__init__.py` 1531–1680: `session_started`, `model`, `tool`, `return`, `session_end`, `session_prompt`, `first_message`, `interrupt_fragment`, `skill_fragment`, `language`. The model producer calls the driver: `OllamaResponder` (HTTP to Ollama's `/api/chat`, single-shot, `"stream": False`, `"think": self._think`, `models.py` 385–386), `CliResponder` (an async subprocess, prompt on stdin, stdout parsed by `ClaudeStreamParser` or `CodexJsonParser`, `models.py` 712–860), or `DeterministicResponder` (CI). A CLI driver reaches the session's tools back over MCP at `/api/session/<id>/mcp`. Tools (`tool_loop/tools.py`, `full_suite()` called 2026-12-02): `add`, `mul` (the deterministic pair for CI), `read_file`, `list_dir`, `glob`, `grep`, `web_fetch`, `edit_file`, `write_file`, `bash`, `bash_output`, `bash_stop`, `bash_tasks`, `read_image`, `fetch_url_image`; the session adds the skill and delegate tools (`make_skill_tool`, `make_delegate`, imported through the boundary).

## 6. The record on disk

```
  $SUBSTRATE_HOME/                                  (~/.substrate or ~/.substrate-next)
  ├─ sessions/
  │   ├─ by-name.json
  │   ├─ wt/<session_id>/                           git worktree for a session with workspace_shape "worktree"
  │   └─ s_<24 hex>/
  │       ├─ manifest.json                          SessionManifest: session_id, name, status, driver, driver_params,
  │       │                                           bundle, role, tone, length, per_turn, handoff, tools, seed,
  │       │                                           workspace, workspace_shape, record_root, created_at, language
  │       └─ record/                                 the run record (substrate.record)
  │           ├─ manifest.json                      hot_segment, sealed_segments[], run_id, replay_ceiling
  │           ├─ events-000001.open.jsonl           frames: {seq, t, kind, payload, crc …}, payload >64 KiB → claim check
  │           ├─ blobs/sha256/<2 hex>/<64 hex>      content-addressed payloads (1,073 files on the installed record)
  │           └─ sidecar/
  ├─ runs/, topologies/, sandbox/, memory/, bash/, ci-fixtures/, recent-workspaces.json
  └─ daemon.sock                                    the server's Unix socket
```

The record is append-only. `api.attach(root, resolve_blobs=…)` returns a `LiveRecord` follower that polls the hot segment and yields new frames (`record/live.py`); `api.read_record` reads it whole; `api.read_range(root, a, b)` reads a seq range (the language producer's own input). The installed daily-driver record `s_5c3366c20c6443a88dc2e3ec` holds 12,303 frames in 559 MB, of which 581 `PromptComposed` frames are blobbed.

## 7. One turn, end to end

```
  renderer                         server (request thread)                       kernel (same process)                 record
  ────────                         ───────────────────────                       ─────────────────────                 ──────
  InputBar ─sendTurn─▶ POST /api/session/<id>/turn
     │ local echo row              try_enqueue_turn (4919) ─ admitted? ──┐
     │ TURN_SUBMITTED                                                     │ waits on the session's lock behind a running turn
     │                             next_turn_index → _next_turn_index_from_record(resolve_blobs=True)  ◀─ whole-record read
     │                             TURN_ACCEPTED (4947)
     │                             session_topology(config from manifest) → Runtime.resume ──▶ UserMessage appended
     │                                                                        producers fire ──▶ PromptComposed, ModelReply,
     │                                                                        (driver call)       ToolCall, ToolProgress…,
     │                                                                                            ToolResult, …, Returned, Park
     ◀── SSE /events (held) ◀───── _session_events: api.attach(root, resolve_blobs=True).read_new() ◀──── poll 0.2 s
     │  handleEnvelope → fold → snapshot → React draw
     │  TURN_ACK when the UserMessage lands; refreshLanguage after Returned → GET /language → language_view (whole record)
```

Per pane, one record stream stays open for the life of a running session. The renderer learns of a turn's progress only through that stream; the POST's response carries the acceptance, not the result.

## 8. Observability

Four streams, one vocabulary. The window's signal vocabulary (`web/vm/signals/versions/current.json`, v0.76, 167 tags, locked) is generated into `web/vm/signals.gen.ts` for the renderer and `signals_gen.py` for the server; the pre-commit parity gate counts emit sites in window, main and server against it. Each launch writes `~/Library/Logs/<Product>/traces/<boot_id>/`: `main.jsonl` (main's records), `window-<id>.jsonl` (the renderer's, batched over `native:signals`), `server.jsonl` (the server's `_Trace`). The session record is the fourth stream and the only one the product reads back; the three traces are for the gates and for diagnosis (`scripts/read_trace.py`).

## 9. How it is verified

`harness/shakeout/lib/electron.ts` launches the Electron app under Playwright with its own user-data directory and `SUBSTRATE_HOME`, binds a pane as a user would, and the gates (`harness/shakeout/*.ts`, chained by `npm run gates:electron`) assert on the window's drawn state and on the three trace files. `harness/vm_smoke.ts` drives the controller against the harness's own server. `tests/` is pytest against `server.py` with the kernel imported through the boundary. The kernel has its own suite in `../substrate/tests` (1,995 passed on 2026-11-30). The runbook (`RUNBOOK-2026-11-12-project-r10.md`) chains all of it into the build-and-install steps.

## 10. What the boxes are made of

| Component | Language, runtime | Size |
| --- | --- | --- |
| `electron/main.ts`, `menu.ts`, `preload.ts` | TypeScript on Electron 44.4.5 (Node 24.21.0) | `main.ts` 1,085 lines |
| `web/` | TypeScript, React 18.3.1, Vite 5 build to `web/dist/` | `session_controller.ts` 2,414 lines; `App.tsx`; editor, lenses, pages |
| `server.py` | Python 3.14 (bundled CPython 3.14.4 when packaged; `uv` in source mode), stdlib `http.server`, `msgspec` | 7,346 lines, one module |
| `../substrate` | Python package, `msgspec` structs, no framework | kernel + record + topologies + adapters + language |
| Models | Ollama daemon (local and `:cloud` models); `claude` and `codex` CLIs as subprocesses | external |

## 11. Sources

All read on 2026-12-02: `electron/main.ts` (560–660, 724–741, 879–906, 336–344, 1052–1075), `electron/preload.ts` (57–81), `electron/identity.json`, `web/reveal.ts` (13–38, 63), `web/app/App.tsx` (276), `web/vm/client.ts`, `web/vm/session_controller.ts`, `web/vm/instrumentation/sdd.ts`, `web/app/editor/FileTree.tsx` (91), `Search.tsx` (107), `web/reveal/transcript/AuthPromptCard.tsx` (110), `server.py` (118–195, 512–584, 3738–3743, 4322–4410, 4459, 4919–4949, 5154, 5887–6042, 6682–6951, 7033–7040, 7117–7329), `substrate_boundary.py`, `scripts/gen_kinds.py`; kernel `src/substrate/api.py`, `app.py`, `kernel/`, `record/`, `adapters/models.py` (90–197, 278–386, 712–860), `adapters/harness_streams.py`, `topologies/session/__init__.py` (1146–1164, 1531–1680, 1827–1871), `topologies/session_registry.py` (415–458, 2016–2026), `topologies/tool_loop/tools.py`; the on-disk store `~/.substrate` and the record `s_5c3366c20c6443a88dc2e3ec`; `harness/shakeout/lib/electron.ts`; `package.json`.
