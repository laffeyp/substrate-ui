# PLAN — the master refactor: the daemon layer

*2026-12-10, redone from a full read. A layer plan under `PLAN-2026-12-10-master-refactor.md`; its section 6 rulings bind this plan. Part: `../coverage/reading/part-daemon-1.txt`, 168 paths.*

**Read in full: 168 of 168 files.** Each path in `../coverage/reading/part-daemon-1.txt` was read whole with Read: the 37 files under `daemon/` in the part, `server.py`, `language_child.py`, `gen_demo_records.py`, `vulture_whitelist.py`, the seven test-support files and all 120 `tests/test_*.py` files. No file was read in part. The master plan and the earlier draft of this file were also read in full. The draft read the 115 test files by signature only; every row and card below was checked against the full text. Not in the part, and so not read here: `daemon/sessions/build.py`, `daemon/runs/applications.py` and `demo_topologies.py` (orchestration part), `daemon/workspace/*.py` (hosts-workspace part), `substrate_boundary.py`, `signals_gen.py` and `session_errors.py`. Claims about those modules below rest only on how the part's files call them, and are marked where they matter.

## 0. The layer in one paragraph

The daemon is HTTP over orchestration, plus the program's process. It owns three things: one HTTP exchange and its answer (`daemon/http/`), one routes module per URL resource (`daemon/http/routes/`), and the process (`daemon/process/`): the open-file limit, the quit, the trace, the descriptor wait, the boot-scan report and the CLI sign-in terminals. It builds no session, keeps no cache that belongs to a lower layer, and reads a record only in the one Follower route. `App` holds references to the owner objects that serve this process, each set once in `server.main`, and holds no table itself.

## 1. The target

"Writes" means state this module alone writes. "May import" lists project modules only. The standard library and `msgspec` are always allowed. `signals_gen` and `session_errors` sit below the daemon and may be imported anywhere in it. Under the master plan's section 7, the daemon may import the building blocks' public names (`SessionStatus`, `Control`, the refusal types), but not the record readers: `read_record`, `attach` and `read_last_envelope` stay in orchestration, except for `attach` in `routes/follow.py` (check 3). Line estimates assume 100 columns.

| Path | Noun | Decision hidden | State it alone writes | May import | Est. lines |
|---|---|---|---|---|---|
| `server.py` | the program's entry | the startup order: open-file limit, `release_python_home`, fault hooks, arguments, orchestration's construction (which reads its configuration), App, listeners, readback line, `SERVER_STARTED`, `TRACE_OPENED`, boot scan, quit | none (`HOST` and `PORT` become locals) | `daemon.application`, `daemon.http.listeners`, `daemon.process.*`, `orchestration` | 110 |
| `daemon/application.py` | App | which owner object serves each job in this process | its reference fields, set once | `orchestration` (owner types), `daemon.process.sign_in_terminals` | 45 |
| `daemon/http/exchange.py` | Exchange: one request and its answer | HTTP/1.1 keep-alive and `Connection: close` rules, the Host and Origin checks, the 4 MiB body cap and its two uncapped routes, the JSON body read, the `json`, `error` and `fault` answers, the hang-up test | per request: `_answered`, `body_read`, the refusal area the dispatch set | `daemon.process.trace`, `daemon.process.waits` | 190 |
| `daemon/http/event_stream.py` | an event-stream answer | Server-Sent Events framing: the head, `id:` and `data:` lines, named events, the 15 s `: ping` comment | none | `daemon.http.exchange` | 50 |
| `daemon/http/dispatch.py` | the route table | how a method and a path reach a route, in what order, and with what refusal area | none (merged at import from each routes module's `ROUTES`) | `daemon.http.exchange`, `daemon.http.routes.*` | 150 |
| `daemon/http/listeners.py` | the listeners | the TCP and Unix-socket servers, the `SOMAXCONN` backlog, the one logged line per run of refused accepts, the stale-socket unlink and the `sun_path` fallback to TCP only | `_refusing` per listener | `daemon.http.dispatch`, `daemon.application` | 110 |
| `daemon/http/routes/sessions.py` | the session | `GET`/`POST /api/session`, `GET /api/session/by-name/<name>`, `GET`, `PATCH`, `DELETE /api/session/<id>`: how orchestration's session results and refusals map to statuses | none | `daemon.http.exchange`, `orchestration` | 230 |
| `daemon/http/routes/session_inputs.py` | an Input to a session's RunRecord | `POST .../turn`, `.../end`, `.../interrupt`, `.../file/written`, `.../mcp` (JSON-RPC in, 202 for a notification), and the 410, 429 and 503 forms of their refusals | none | as above | 235 |
| `daemon/http/routes/agent.py` | the `/api/agent` bridge | the query-string form of find-or-create plus one turn | none | as above | 70 |
| `daemon/http/routes/follow.py` | the Follower | one route that follows a record root from a cursor; a session id resolves to its root first; the end rule; `Last-Event-ID` | none | `daemon.http.event_stream`, `orchestration`, the building blocks' `attach` | 120 |
| `daemon/http/routes/session_work.py` | a session's background work | `/children`, `/runs`, `/tasks` and their stops; `GET /api/records/runs?root=<record root>`, the RunRecords under a RunRecord from orchestration's `run_listing.py` (DM27) | none | `daemon.http.exchange`, `orchestration` | 80 |
| `daemon/http/routes/language.py` | the language View route | `GET /api/session/<id>/language`; the 0.25 s hung-up check handed to orchestration | none | as above | 60 |
| `daemon/http/routes/records.py` | the record catalog | `/api/records`, `/api/records/<name>[/<view>]`, `GET /api/records/view?root=<record root>&view=<name>` (the turns, run graph and topology graph by record root, DM26), `.../explain/<producer>`, `/api/diff`, `/api/resolve_child`, `/api/runs/clear` | none | as above | 120 |
| `daemon/http/routes/applications.py` | the applications | `GET /api/applications`, `POST /api/topology/<name>/run`, `GET .../status` | none | as above | 90 |
| `daemon/http/routes/drivers.py` | the drivers | `GET /api/models` (the roster); CLI sign-in: `/api/cli/<name>/status`, `/logout`, `/pty/start`, `/pty/stream/<id>`, `/pty/stdin/<id>`, `/pty/close/<id>` | none | `daemon.http.event_stream`, `daemon.process.sign_in_terminals`, `orchestration` (the CLI catalog, the roster) | 150 |
| `daemon/http/routes/workspaces.py` | the workspace catalog | `GET`/`POST /api/workspaces`, `GET /api/sessions/by-workspace`, `GET /api/worktree_diff` | none | `daemon.http.exchange`, `orchestration` | 90 |
| `daemon/http/routes/catalogs.py` | the read-only catalogs | `GET /api/bundles`; `GET /api/assays`, `GET /api/assay/<name>`, which read the research's `report.json` through `substrate.assay_format` (ruling 5) and keep no cache | none | `daemon.http.exchange`, `orchestration` (bundles), `substrate.assay_format` | 60 |
| `daemon/http/routes/static_files.py` | the static frontend | `web/dist` or `web/`, chosen at import; `/` as `reveal.html`; containment by `relative_to`; content types | none | `daemon.http.exchange` | 50 |
| `daemon/process/open_file_limit.py` | the open-file limit | raise `RLIMIT_NOFILE` toward 10240, under the hard limit and `kern.maxfilesperproc`, never lowering it | the process's soft limit | none | 75 |
| `daemon/process/quit.py` | the quit | the SIGTERM self-pipe, the first claim, the 40 s hard exit, the parent watchdog, the stop order of the listeners | the signal pipe, the hard-exit timer | `orchestration` (begin stopping, end every Run), `daemon.process.trace` | 150 |
| `daemon/process/trace.py` | the server's launch trace | `server.jsonl` lines, loss counting and the `trace_lost=` stdout report, `call_site`, `fault_where`, the uncaught-exception hooks | the trace descriptor and its counters | `signals_gen` | 170 |
| `daemon/process/waits.py` | a wait on a descriptor | `selectors.DefaultSelector`, so no `FD_SETSIZE` bound | none | none | 20 |
| `daemon/process/boot_scan.py` | the boot scan's report | the background thread that runs orchestration's scan, then prints and traces its counts | none | `orchestration`, `daemon.process.trace` | 50 |
| `daemon/process/sign_in_terminals.py` | the CLI sign-in terminals | a pty per login, its 512 KiB rolling buffer, its drain thread, its 60 s linger, the status probe and the logout run | the terminal table and each terminal's buffer | `daemon.process.waits`, `orchestration` (the CLI catalog) | 230 |
| `tests/conftest.py` | test isolation | the temp state root, HOME and trace folder, set before any import; the `app` fixture; the demo records run once | the test environment variables | `tests/support/*`, `daemon.application` | 120 |
| `tests/support/serving.py` | one served App per test | ephemeral port, `shutdown` then `server_close`, the call helpers, `wait_model_started` | the listener it opens | `daemon.http.listeners`, `daemon.application` | 125 |
| `tests/support/busy_session.py` | the busy-session fixture | a session with three commands, two children and a build, after two turns | none | `tests/support/serving.py`, `orchestration` | 110 |
| `tests/support/language_stand_in.py` | the language child stand-in | a child command that logs its pid, waits, loads the CPU or fails, then runs the real child | its launch log | `orchestration.language` (the child entry) | 115 |
| `tests/support/trace_reader.py` | the trace in tests | mark, records since, refusals as (area, status) | none | none | 50 |
| `tests/fixtures/fake_cli.py` | a fake CLI login | five login shapes: echo, exit 3, wait, flood, env | none | none | 57 |
| `tests/fixtures/demo_records.py` | the demo records | the failed, paused, broken, diff pair, solo, resumable, torn and delegate records, each made by running its topology | the records under the runs folder it is given | `tests/fixtures/demo_topologies.py` (ruling 2), the building blocks' public API | 235 |

That is 30 modules: 23 program modules (`server.py` and 22 under `daemon/`) and 7 test-support modules. A routes module's decision is how one noun's owner results and typed refusals map to HTTP: paths, statuses, body shapes and refusal area. Routes are cut by noun (session, Input, Follower, drivers, records, workspaces, applications, catalogs), not one per URL; a noun whose routes would be under about 40 lines joins a neighbour. The empty package files are not counted: `daemon/__init__.py`, `daemon/http/__init__.py`, `daemon/http/routes/__init__.py`, `daemon/process/__init__.py` and `tests/support/__init__.py`. `tests/support/trace_reader.py` is new. Today the same five trace helpers are written out in 9 test files (2 of them, `_file_routes.py` and `test_workspace_write_387.py`, leave with DM20): `_mark`, `_since`, `trace_mark`, `trace_records` and `traced_refusals`.

After the refactor, `App` has these fields, each a reference set once: `sessions` (orchestration's composition root, `sessions.py`), `background_work` (its task and run tables), `run_listing`, `one_shot_runs`, `applications`, `language_views`, `drivers`, `records`, `recent_workspaces` and `sign_in_terminals`. The quit claim goes to orchestration's `begin_stopping` (card DM10). No field is a `dict`, a `set`, a `list`, a lock or an `Event`.

## 2. The mapping

"Orchestration" means the `substrate-ui/orchestration/` package. Module names inside it are the orchestration plan's section 1 names, one name per thing in both plans; a RunRecord is master section 4's noun. "Hosts-workspace" is the layer that owns the editor's file operations.

| Path | Where its contents go | Action and reason |
|---|---|---|
| `substrate-ui/daemon/__init__.py` | `daemon/__init__.py` | move: package docstring, rewritten to name the three parts |
| `substrate-ui/daemon/app_state.py` | `App` lines 24-70 to `daemon/application.py`, reduced to references; `install_registry` 72-83 and `register_session_end_cleanups` 85-96 to orchestration's session construction | rewrite: today App holds 21 fields (`app_state.py` 24-70), 18 of them tables or locks owned by lower modules, and builds the topology factory over `daemon.sessions.build` (line 78); cards DM9, DM10 |
| `substrate-ui/daemon/drivers/__init__.py` | orchestration `drivers/__init__.py` | move: ruling 4 |
| `substrate-ui/daemon/drivers/cli_adapters.py` | orchestration `drivers/cli_catalog.py` | move (orchestration O-13): ruling 4; the login, logout and status argv (lines 56-58, 130-132, 179-184) are read from there by the daemon's sign-in terminals |
| `substrate-ui/daemon/drivers/cli_versions.py` | orchestration `drivers/cli_versions.py`, which owns `version_cache` and `version_cache_at` (today App fields, read and written at `cli_versions.py` 111-113, 146-152) | move (orchestration O-13), then the fields leave App (DM9.1) |
| `substrate-ui/daemon/drivers/login.py` | `daemon/process/sign_in_terminals.py`, lines 23-203 whole | move: ruling 4, the sign-in terminal is the daemon's; `cli_pty_lock` and `cli_pty_sessions` leave App (DM9.5); exit-code defect is DM4 |
| `substrate-ui/daemon/drivers/resolver.py` | orchestration `drivers/responders.py` (lines 30-163: cache key, MCP flags, cursor config, `daemon_driver_resolver`); orchestration `drivers/ollama_probe.py` (lines 166-270: `model_class`, `_model_supports_thinking`, `_ollama_show`, `_thinking_to_levels`, `model_reasoning`) | rewrite (orchestration O-13): the `/api/show` request is written three times (179-189, 204-215, 222-234) and its three caches sit in App and in the module global `_MODEL_CLASS_CACHE` (166); one probe, one owner (DM9.1) |
| `substrate-ui/daemon/drivers/roster.py` | orchestration `drivers/roster.py` | move (orchestration O-13): the roster is a View of drivers |
| `substrate-ui/daemon/drivers/routes.py` | `daemon/http/routes/drivers.py` (lines 19-112, 115-117, 120-122) | move, split by URL resource; the pty stream (31-62) writes frames through `event_stream` |
| `substrate-ui/daemon/exchange.py` | `daemon/http/exchange.py` (28-35, 45-211); `begin_stream` 90-98 to `daemon/http/event_stream.py`; `_CT` 37-42 and `_static`, `_static_root` 213-233 to `routes/static_files.py` | move, split by decision; the Content-Length crash at 180 and 190 is DM1 |
| `substrate-ui/daemon/handler.py` | matchers 74-131 and `Handler` 268-346 to `daemon/http/dispatch.py`; `_applications_list` 134-136 and `_topology_status_query` 139-145 to `routes/applications.py`; `_session_events_query` 148-156 and `_record_events_by_path_query` 159-172 to `routes/follow.py`; the two literal tables 175-265 become each routes module's `ROUTES` | rewrite: one table naming 49 route functions becomes a merge of per-resource tables, each entry carrying its refusal area (DM7) |
| `substrate-ui/daemon/listeners.py` | `daemon/http/listeners.py` | move; `app.mcp_base = ...` (74) becomes a call to orchestration's `drivers.set_mcp_address` (DM9.1); the socket bind from `server.py` joins it (DM5) |
| `substrate-ui/daemon/paths.py` | `runs_dir` 30-37 and `sessions_base` 43-46 to orchestration `state_folders.py` (O-32); `WEB` 19-21 to `routes/static_files.py`; `bench_results` 51-55 to `routes/catalogs.py`, as the folder holding the research's `report.json` files; `sessions_dir_root` 13-14 deleted | split by what each path is; `sessions_dir_root` is `str(sessions_base())` |
| `substrate-ui/daemon/process.py` | lines 25-78 to `daemon/process/open_file_limit.py`; 81-232 to `daemon/process/quit.py` | move, split by decision (DM5); the claim's flag goes to orchestration (DM10) |
| `substrate-ui/daemon/record_io.py` | `RECORD_IO_ERRORS` 15-19 and `tail_seq` 22-28 to the building blocks' public API; `to_builtins` 31-33 inlined at its callers in orchestration `records/` | delete: reading a record's tail is a building-block act |
| `substrate-ui/daemon/runs/__init__.py` | deleted | delete: package emptied |
| `substrate-ui/daemon/runs/records.py` | `session_worktree_diff` 21-33 to orchestration `workspace/git_rules.py` (a git rule on session worktrees, beside `worktree_diff`); 36-104 (`SESSION_PREFIXES`, `SAFE_RECORD_NAME`, `record_path`, `_record_names`, `resolve_child_name`) and 133-202 (fingerprint, summary, `records_index`) to orchestration `records/catalog.py`; `bundles_index` 107-130 to orchestration `bundles/bundles.py`; 205-284 (`_io`, `_topology_graph`, `RAW_PROJECTIONS`, `PROJECTIONS`) to orchestration `records/views.py` | move (orchestration O-32), split by noun; `record_summary_cache` and its lock leave App (DM9.3) |
| `substrate-ui/daemon/runs/routes_records.py` | `runs_clear` 89-106, `record_get` 109-154, `records_diff` 157-168, `_explain` 171-178, `records_list` 181-189, `child_name_get` 218-221 to `routes/records.py`; `bundles_list` 192-195 to `routes/catalogs.py`; `worktree_diff_get` 198-204 to `routes/workspaces.py`; `assays_list`, `assay_get` 207-215 to `routes/catalogs.py`; `_assays_index` 34-59 to `routes/catalogs.py`, reading `report.json`; `_assay_report` 62-86 deleted | split by noun; under ruling 5 the research writes `report.json`, so `report_from_cells`, its ~8 s bootstrap (62-63) and `assay_cache` leave the program (DM9.4) |
| `substrate-ui/daemon/runs/routes_topology.py` | body parse and answers to `routes/applications.py`; the defaults loops 72-77 and 261-266, builder lookup, temp folder, record root, worker thread 129-164, status from the tail 192-227 and the composite 240-288 to orchestration `applications/one_shot_runs.py` | rewrite: most of its 288 lines run a topology rather than serve HTTP (DM11); defect DM12 |
| `substrate-ui/daemon/sessions/__init__.py` | deleted | delete: package emptied |
| `substrate-ui/daemon/sessions/attachments.py` | orchestration `inputs/attachments.py` | move (orchestration O-32): it builds an Input's payload; `ATTACH_NOT_INLINED`, `ATTACH_NOT_FOUND` stay held equal to the page by its test |
| `substrate-ui/daemon/sessions/catalog.py` | orchestration `registry/status_buckets.py` | move (orchestration O-32): a View of the session catalog (status buckets), so it sits in `registry/`, above which `runs/` may not reach |
| `substrate-ui/daemon/sessions/continuation.py` | orchestration `opening/claude_code_transcript.py` | move (orchestration O-32): a Claude Code transcript read into a session's first turns, used when a session opens |
| `substrate-ui/daemon/sessions/language.py` | `_LanguageFlight`, `LanguageFlights` 15-91, `_empty_language_view` 98-100, `_record_bytes` 103-107 to orchestration `language/views_cache.py` with `language_cache`; `LANGUAGE_WAIT_S` 95, `_wait_for_flight` 110-117 and `session_language` 120-169 to `routes/language.py` | rewrite: the single flight, the cache and the child table are one owner, split today across three App fields (DM9.2) |
| `substrate-ui/daemon/sessions/lifecycle.py` | `load_daemon_config` 23-45 to orchestration's session configuration, beside turn admission (the `turn_queue_cap` it reads bounds the registry's queue, `app_state.py` 73-79); `interrupt_then_end` 48-74 to orchestration `session_ending.py`; `DaemonStopping` 87-88 to orchestration `vocabulary/refusals.py` as `Stopping`; `SHUTDOWN_SWEEP_DEADLINE_S` 81 and `shutdown_all_sessions` 102-170 to `stopping.py` (`end_all_runs`); `refuse_turn_while_stopping` 91-99 to `inputs/turn.py`'s stopping check; `SHUTDOWN_HARD_DEADLINE_S` 84 to `daemon/process/quit.py` | split: ending Runs is orchestration's; the hard exit is the process's (DM10) |
| `substrate-ui/daemon/sessions/routes_agent.py` | `routes/agent.py` (query parse 42-61, answer 129-136); find-or-create 63-97 and the `_build` builder 103-116 to orchestration `inputs/turn.py` | rewrite: the second `UserMessage` builder (DM13); path defect DM3 |
| `substrate-ui/daemon/sessions/routes_catalog.py` | `session_list` 22-29, `session_by_name` 69-78 and `session_get` 32-66 to `routes/sessions.py`; `workspace_add`, `workspaces_list`, `sessions_by_workspace` 81-141 to `routes/workspaces.py` | move, split by URL resource; the by-workspace filter 119-140 goes to orchestration `workspace/recent_workspaces.py` |
| `substrate-ui/daemon/sessions/routes_edit.py` | `session_delete` 22-48 and the HTTP part of `session_patch` to `routes/sessions.py`; the field rules 71-232 to orchestration `registry/initials.py` | rewrite: one field table for create and PATCH (DM14); partial-PATCH defect DM16 |
| `substrate-ui/daemon/sessions/routes_end.py` | HTTP parts to `routes/session_inputs.py`; the descendant cascade 52-61, the fresh-session branch 71-85 and the 50 ms poll for `ProducerCancelled` 146-184 to orchestration `session_ending.py` and `inputs/cancel_wait.py` | rewrite: the route answers what orchestration returns (DM17) |
| `substrate-ui/daemon/sessions/routes_events.py` | `routes/follow.py` | rewrite: two follow loops (17-70, 73-150) become one Follower (DM18, DM19) |
| `substrate-ui/daemon/sessions/routes_open.py` | HTTP part of `session_create` to `routes/sessions.py`; body checks 40-166 and the workspace mint 57-79 to orchestration `registry/initials.py` and `opening/open_session.py` | rewrite: with DM14; the orphan-folder defect is DM15 |
| `substrate-ui/daemon/sessions/routes_turn.py` | `answer_turn_refusal` 32-42 and the HTTP part of `session_turn` to `routes/session_inputs.py`; `_SKILL_NAME` 29 and checks 83-145, `_build` 170-201 to orchestration `inputs/turn.py`; `session_mcp` 239-252 to `routes/session_inputs.py` | rewrite: with DM13; the `session_mcp` body defect is DM2 |
| `substrate-ui/daemon/sessions/routes_work.py` | `routes/session_work.py` | move: reads `background_work` and the registry's children |
| `substrate-ui/daemon/sessions/workspaces.py` | orchestration `workspace/recent_workspaces.py` | move: the recent-workspaces file is the workspace catalog's state |
| `substrate-ui/daemon/text_forms.py` | `ATTACH_BINARY_SNIFF` 81 and `decode_any` 84-102 to orchestration `inputs/attachments.py`; `line_endings`, `WRITE_CODECS`, `written_encoding`, `decode_as`, `encode_as`, `FILE_READ_ENCODING`, `FILE_ENCODINGS` 10-78 leave with the Python file routes (hosts-workspace) | split: attachments decode text; the file routes' encodings go with those routes (DM20) |
| `substrate-ui/daemon/trace.py` | `call_site` 53-58, `_Trace` 61-146, `fault_where` 149-164, `install_fault_hooks` 167-195 to `daemon/process/trace.py`; `_AREA_RULES` and `api_area` 18-50 deleted | rewrite in part: areas come from the route table (DM7); `fault_where` reads `orchestration/` frames (DM8) |
| `substrate-ui/daemon/waits.py` | `daemon/process/waits.py` | move |
| `substrate-ui/gen_demo_records.py` | `tests/fixtures/demo_records.py` | move: test fixture data; `conftest.py` runs it, and its command line stays for a console preview; local `RUNS` (141) becomes `runs` |
| `substrate-ui/language_child.py` | orchestration `language/child_process.py` | move: ruling 3, the language View belongs to orchestration; `child_command` (72-74) names `Path(__file__)`, so it follows the file |
| `substrate-ui/server.py` | `server.py`; the boot-scan report 115-141 to `daemon/process/boot_scan.py`; the socket bind 146-164 to `daemon/http/listeners.py`; the catalog load 98-100 into orchestration's construction | rewrite: `HOST`/`PORT` globals set by `main` (56, 60, 77-78, 170) become locals (DM21) |
| `substrate-ui/tests/_file_routes.py` | the service host's parity fixtures (hosts-workspace), then deleted | delete: it pins the Python file routes' answers for the port |
| `substrate-ui/tests/_language_stand_in.py` | `tests/support/language_stand_in.py` | move |
| `substrate-ui/tests/_reread.py` | `tests/support/busy_session.py`; `trace_mark`, `traced_refusals` 58-71 to `tests/support/trace_reader.py` | move, split |
| `substrate-ui/tests/_serving.py` | `tests/support/serving.py` | move |
| `substrate-ui/tests/conftest.py` | `tests/conftest.py` | rewrite: `_server_state` and `_restore_server_state` (76-112) restore nothing today (server's only private non-callable name is the module `_substrate_daemon_client`), so they go; the `daemon` fixture (125-134) leaves with the file-route tests |
| `substrate-ui/tests/fixtures/fake_cli.py` | `tests/fixtures/fake_cli.py` | move: unchanged |
| `substrate-ui/tests/fixtures/workspace_builder.py` | the service host's parity fixtures (hosts-workspace) | move: it builds the file-route workspaces only |
| `substrate-ui/tests/test_api_record_projection.py` | `tests/daemon/test_records_route_blobs.py` | move |
| `substrate-ui/tests/test_app_cli_folder_115.py` | `tests/orchestration/test_run_folders.py` | move: two of its three tests call `sessions_build._start_review`/`_start_build` directly (78, 120); the third is the one-shot route |
| `substrate-ui/tests/test_attachment_images_460.py` | `tests/daemon/test_turn_attachment_images.py` | move |
| `substrate-ui/tests/test_attachment_marks_452.py` | `tests/orchestration/test_attachment_marks.py` | move |
| `substrate-ui/tests/test_background_tasks_daemon_103.py` | `tests/orchestration/test_background_tasks_end_with_session.py` | move |
| `substrate-ui/tests/test_check_complexity.py` | `tests/tooling/test_check_complexity.py` | move: follows its script (test-harness plan) |
| `substrate-ui/tests/test_check_dead_code.py` | `tests/tooling/test_check_dead_code.py` | move: follows its script |
| `substrate-ui/tests/test_check_server_refs.py` | `tests/tooling/test_check_server_refs.py` | move, or delete with the script if the test-harness plan retires it |
| `substrate-ui/tests/test_cli_adapter_discovery_133.py` | `tests/orchestration/test_roster_discovery.py` | move |
| `substrate-ui/tests/test_cli_driver_workspace_114.py` | `tests/daemon/test_cli_driver_workspace.py` | move |
| `substrate-ui/tests/test_compare_one_file_474.py` | follows `daemon/workspace/git.py` (hosts-workspace) | move or delete with that module |
| `substrate-ui/tests/test_continue_from_494.py` | `tests/daemon/test_continue_from_claude_code.py` | move |
| `substrate-ui/tests/test_daemon_control_determinism.py` | `tests/daemon/test_control_determinism.py` | move |
| `substrate-ui/tests/test_daemon_descriptor_bound.py` | `tests/daemon/test_descriptor_bound.py` | move; its watch-stream test (153-200) goes with DM20 to the service host |
| `substrate-ui/tests/test_daemon_listen_queue.py` | `tests/daemon/test_listen_queue.py` | move |
| `substrate-ui/tests/test_daemon_open_file_limit.py` | `tests/daemon/test_open_file_limit.py` | move |
| `substrate-ui/tests/test_daemon_uses_standard_121.py` | `tests/daemon/test_session_default_bundle.py` | move |
| `substrate-ui/tests/test_dellm_slash_122.py` | `tests/daemon/test_turn_skill.py` | move |
| `substrate-ui/tests/test_diff_repositories_502.py` | follows `daemon/workspace/git.py` (hosts-workspace) | move or delete with that module |
| `substrate-ui/tests/test_driver_profile_120.py` | `tests/orchestration/test_harness_driver_profiles.py` | move |
| `substrate-ui/tests/test_driver_slash_pass_through_123.py` | `tests/daemon/test_turn_driver_command.py` | move |
| `substrate-ui/tests/test_e2e_cli_reasoning_in_argv.py` | `tests/orchestration/test_cli_reasoning_argv.py` | move |
| `substrate-ui/tests/test_e2e_ollama_reasoning_in_request.py` | `tests/orchestration/test_ollama_reasoning_request.py` | move |
| `substrate-ui/tests/test_end_interrupts_running_turn_107.py` | `tests/daemon/test_end_interrupts_running_turn.py` (test 1); `tests/orchestration/test_registry_interrupts_mid_turn.py` (tests 2-3, registry only) | move, split by what each test drives |
| `substrate-ui/tests/test_envelope_kinds_generated_096.py` | `tests/tooling/test_envelope_kinds_generated.py` | move: follows `scripts/gen_kinds.py` |
| `substrate-ui/tests/test_esc_while_a_long_session_loads.py` | `tests/daemon/test_interrupt_while_session_loads.py` | move |
| `substrate-ui/tests/test_file_bytes_463.py` | deleted with the Python file routes | delete: its answers move to the parity fixtures first (DM20) |
| `substrate-ui/tests/test_file_encodings_462.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_lines_469.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_routes_diff.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_routes_guards.py` | deleted with the Python file routes | delete: as above; its method-refusal and Host/Origin cases (29-91) are first restated in `tests/daemon/test_security_boundary.py` |
| `substrate-ui/tests/test_file_routes_listing.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_routes_read.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_routes_search.py` | deleted with the Python file routes | delete: as above; the 413 case (222-249) is restated on a daemon route first |
| `substrate-ui/tests/test_file_routes_watch.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_routes_write.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_write_encodings_465.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_file_written_route.py` | `tests/daemon/test_file_written_route.py` | move: the save Input stays a daemon route; two of its tests use `PUT /file` as the reference (62, 106) and switch to the service host's save at DM20 |
| `substrate-ui/tests/test_files_list_441.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_handler_dispatch.py` | `tests/daemon/test_dispatch.py` | rewrite: each path's entry and area from the merged table (DM7) |
| `substrate-ui/tests/test_harness_drivers_129.py` | `tests/orchestration/test_harness_driver_streams.py` (tests 1-4); `tests/daemon/test_model_channel.py` (tests 5-6) | move, split: four tests call `resolver` alone |
| `substrate-ui/tests/test_hunks_any_encoding_466.py` | follows `daemon/workspace/git.py` (hosts-workspace) | move or delete with that module |
| `substrate-ui/tests/test_language_in_child_722.py` | `tests/daemon/test_language_child_process.py` | move |
| `substrate-ui/tests/test_language_route_168.py` | `tests/daemon/test_language_route.py` | move |
| `substrate-ui/tests/test_language_shift_route_172.py` | `tests/daemon/test_language_shift.py` | move |
| `substrate-ui/tests/test_model_class_278_daemon.py` | `tests/daemon/test_session_default_guidance.py` | move |
| `substrate-ui/tests/test_no_size_limit_471.py` | deleted with the Python file routes | delete: its non-file case (89-96, the 413 on `POST /api/session`) is restated in `test_security_boundary.py` first |
| `substrate-ui/tests/test_old_tilde_workspace_159.py` | `tests/orchestration/test_old_tilde_workspace.py` | move |
| `substrate-ui/tests/test_pair_coding_composite_225c.py` | `tests/daemon/test_pair_coding_composite_route.py` | move |
| `substrate-ui/tests/test_plain_folder_497.py` | `tests/daemon/test_plain_folder_workspace.py` | move |
| `substrate-ui/tests/test_pty_routes_characterization.py` | `tests/daemon/test_sign_in_routes.py` | move; DM4 narrows `_exit` (53-64) to the code alone |
| `substrate-ui/tests/test_quit_clocks_519.py` | `tests/daemon/test_quit_clocks.py` (test 1); `tests/orchestration/test_quit_sweep_bounds.py` (tests 2-3) | move, split |
| `substrate-ui/tests/test_quit_queued_turn_699.py` | `tests/orchestration/test_stopping_refuses_queued_turn.py` | move: the stopping flag goes to orchestration (DM10) |
| `substrate-ui/tests/test_read_trace.py` | `tests/tooling/test_read_trace.py` | move: follows `scripts/read_trace.py` |
| `substrate-ui/tests/test_reread_language_characterization.py` | `tests/daemon/test_language_route_characterization.py` | move |
| `substrate-ui/tests/test_reread_tables_characterization.py` | `tests/daemon/test_session_work_characterization.py` | move |
| `substrate-ui/tests/test_roster_reasoning_levels_17.py` | `tests/orchestration/test_roster_reasoning_levels.py` | move |
| `substrate-ui/tests/test_run_routes_182.py` | `tests/daemon/test_session_runs_route.py` | move |
| `substrate-ui/tests/test_server.py` | `tests/daemon/test_read_routes.py`; `test_session_worktree_isolates...` (251-294) to `tests/orchestration/test_session_worktree.py`; `test_ui_imports_only_sanctioned...` (341-396) deleted | move, split: the import scan is superseded by the import contracts of section 3 |
| `substrate-ui/tests/test_server_agent_compat.py` | `tests/daemon/test_agent_route.py` | move; gains DM3's case |
| `substrate-ui/tests/test_server_applications_223.py` | `tests/daemon/test_applications_route.py` | move |
| `substrate-ui/tests/test_server_composition_111.py` | `tests/daemon/test_composition_root.py` | rewrite: asserts App's owner references; the probe-cache and records-cache tests (87-99, 134-181) go to orchestration tests with their owners (DM9) |
| `substrate-ui/tests/test_server_daemon_shutdown.py` | `tests/orchestration/test_quit_ends_sessions.py` | move: every test calls `shutdown_all_sessions` directly |
| `substrate-ui/tests/test_server_faults.py` | `tests/daemon/test_faults_traced.py` | move; gains an orchestration-frame case (DM8) |
| `substrate-ui/tests/test_server_long_state_path_106.py` | `tests/daemon/test_long_state_path.py` | move |
| `substrate-ui/tests/test_server_orphan_reaper_515.py` | `tests/daemon/test_parent_watchdog.py` | move |
| `substrate-ui/tests/test_server_piece_b_review_folds.py` | `tests/daemon/test_session_route_regressions.py` | move |
| `substrate-ui/tests/test_server_records_bundles.py` | `tests/daemon/test_records_list_and_bundles.py` | move |
| `substrate-ui/tests/test_server_security_boundary_110.py` | `tests/daemon/test_security_boundary.py` | move; gains DM1's cases |
| `substrate-ui/tests/test_server_session_410_after_end.py` | `tests/daemon/test_turn_after_delete_or_end.py` | move |
| `substrate-ui/tests/test_server_session_by_name.py` | `tests/daemon/test_session_by_name.py` | move |
| `substrate-ui/tests/test_server_session_create.py` | `tests/daemon/test_session_create.py` | move; gains DM15's case |
| `substrate-ui/tests/test_server_session_create_tools.py` | `tests/daemon/test_session_create_tools.py` | move |
| `substrate-ui/tests/test_server_session_delete.py` | `tests/daemon/test_session_delete.py` | move |
| `substrate-ui/tests/test_server_session_driver_params.py` | `tests/daemon/test_session_driver_params.py` (tests 1-7, 9); `tests/orchestration/test_driver_effort_and_cache.py` (tests 8, 10-21) | move, split: the effort and responder-cache tests call orchestration functions only |
| `substrate-ui/tests/test_server_session_end.py` | `tests/daemon/test_session_end.py` | move |
| `substrate-ui/tests/test_server_session_interrupt.py` | `tests/daemon/test_session_interrupt.py` | move |
| `substrate-ui/tests/test_server_session_isolate.py` | `tests/daemon/test_session_isolate.py` | move |
| `substrate-ui/tests/test_server_session_list.py` | `tests/daemon/test_session_list.py` | move |
| `substrate-ui/tests/test_server_session_patch.py` | `tests/daemon/test_session_patch.py` | move; gains DM16's case |
| `substrate-ui/tests/test_server_session_patch_bundle.py` | `tests/daemon/test_session_patch_bundle.py` | move |
| `substrate-ui/tests/test_server_session_patch_guidance_161.py` | `tests/daemon/test_session_patch_guidance.py` | move |
| `substrate-ui/tests/test_server_session_patch_per_turn.py` | `tests/daemon/test_session_patch_per_turn.py` | move |
| `substrate-ui/tests/test_server_session_patch_tools.py` | `tests/daemon/test_session_patch_tools.py` | move |
| `substrate-ui/tests/test_server_session_queue_cap.py` | `tests/daemon/test_turn_queue_cap.py` (tests 1-3); `tests/orchestration/test_configuration.py` (tests 4-6) | move, split: the configuration read is orchestration's |
| `substrate-ui/tests/test_server_session_role.py` | `tests/daemon/test_session_role.py` | move |
| `substrate-ui/tests/test_server_session_sse.py` | `tests/daemon/test_follow.py` | rewrite: the Follower's spec, for a session id and a record root alike (DM18, DM19) |
| `substrate-ui/tests/test_server_session_turn.py` | `tests/daemon/test_turn.py` | move |
| `substrate-ui/tests/test_server_session_turn_context.py` | `tests/daemon/test_turn_context.py` | move |
| `substrate-ui/tests/test_server_shutdown_skips_fresh_sessions.py` | `tests/orchestration/test_quit_sweep_fresh_sessions.py` | move |
| `substrate-ui/tests/test_server_signals.py` | `tests/daemon/test_signals_traced.py` | move; the area cases (34-71) read the route table after DM7 |
| `substrate-ui/tests/test_server_sigterm_109.py` | `tests/daemon/test_sigterm_process.py` | move |
| `substrate-ui/tests/test_server_topology_run_225a.py` | `tests/daemon/test_one_shot_run_route.py` | move |
| `substrate-ui/tests/test_server_topology_status_225d.py` | `tests/daemon/test_one_shot_status_route.py` | move |
| `substrate-ui/tests/test_server_uds_transport.py` | `tests/daemon/test_unix_socket_listener.py` | move |
| `substrate-ui/tests/test_session_composite_cascade_delete_225b.py` | `tests/daemon/test_delete_cascades_to_children.py` | move |
| `substrate-ui/tests/test_session_composite_cascade_end_225b.py` | `tests/daemon/test_end_cascades_to_children.py` | move |
| `substrate-ui/tests/test_session_diff_412.py` | follows `daemon/workspace/git.py` (hosts-workspace) | move or delete with that module |
| `substrate-ui/tests/test_session_hunks_418.py` | follows `daemon/workspace/git.py` (hosts-workspace) | move or delete with that module |
| `substrate-ui/tests/test_session_language_single_flight.py` | `tests/daemon/test_language_single_flight.py` | move |
| `substrate-ui/tests/test_session_patch_fields_parity_162.py` | `tests/orchestration/test_session_initials_fields.py` | rewrite: one field table replaces two lists held equal by reading source text (DM14) |
| `substrate-ui/tests/test_session_registry_boot_scan_preserves_ended.py` | `tests/orchestration/test_boot_scan_preserves_ended.py` | move |
| `substrate-ui/tests/test_session_registry_first_turn_uses_run.py` | `tests/orchestration/test_first_turn_uses_run.py` | move |
| `substrate-ui/tests/test_session_search_434.py` | deleted with the Python file routes | delete: search moves to the service host |
| `substrate-ui/tests/test_session_search_435.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_session_search_436.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_session_search_442.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_session_tasks_endpoints_105.py` | `tests/daemon/test_session_tasks_route.py` | move |
| `substrate-ui/tests/test_session_tool_suite_composition_228.py` | `tests/orchestration/test_session_tool_suite.py` | move: follows `daemon/sessions/build.py` |
| `substrate-ui/tests/test_shutdown_interrupts_running_turn_101.py` | `tests/orchestration/test_quit_interrupts_running_turn.py` | move |
| `substrate-ui/tests/test_substrate_import_boundary.py` | `tests/tooling/test_import_contracts.py` | rewrite: the contracts of section 3 replace the one-seam rule once `substrate_boundary.py` is gone (O-16) |
| `substrate-ui/tests/test_tree_find_437.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/tests/test_turn_attachments_388.py` | `tests/daemon/test_turn_attachments.py` | move |
| `substrate-ui/tests/test_turn_attachments_446.py` | `tests/daemon/test_turn_attachments_by_reference.py` | move |
| `substrate-ui/tests/test_turn_attachments_453.py` | `tests/daemon/test_turn_attachments_selection.py` | move |
| `substrate-ui/tests/test_workspace_files_348.py` | deleted with the Python file routes | delete: its Cache-Control case (96-111) is restated on a daemon route first |
| `substrate-ui/tests/test_workspace_temp_paths_093c.py` | `tests/orchestration/test_recent_workspaces_temp_paths.py` | move |
| `substrate-ui/tests/test_workspace_watch_349.py` | deleted with the Python file routes | delete: the service host serves the watch |
| `substrate-ui/tests/test_workspace_write_387.py` | deleted with the Python file routes | delete: as above; its save-into-ended-session case (184-214) is first restated against `POST .../file/written` in `test_file_written_route.py`, so O-18 has a Python test to rewrite |
| `substrate-ui/tests/test_write_temp_hidden_467.py` | deleted with the Python file routes | delete: as above |
| `substrate-ui/vulture_whitelist.py` | `scripts/vulture_whitelist.py` | move: an input of the dead-code tool; `line_index_scans` (43) leaves with DM20, `deterministic` (48) follows `demo_records.py` |

168 rows, one per path in the part. 22 test files are deleted with the Python file routes, 5 follow `daemon/workspace/git.py`, and 6 are split between `tests/daemon/` and `tests/orchestration/`.

## 3. The checks that hold the target

Each runs from `substrate-ui/`.

1. **Layer contracts (import-linter, `.importlinter`).** Run with `uv run --project ../substrate lint-imports`.
   - `layers`: `server` > `daemon.http` > `daemon.application` > `daemon.process` > `orchestration`. `daemon.application` sits between: `listeners` imports it, and it imports `daemon.process.sign_in_terminals`, so it may not import `daemon.http`.
   - `forbidden`: `daemon` and `server` may not import `substrate_boundary`, `daemon.workspace` or `language_child`.
   - `forbidden`: `orchestration` may not import `daemon` or `server`.
   - `independence`: the modules of `daemon.http.routes` import none of each other.
2. **App owns no table.** `grep -nE '\b(dict|set|list|Lock|Event)\b' daemon/application.py` prints nothing.
3. **One reader of a record in the daemon.** `grep -rnE '\b(attach|read_record|read_last_envelope|read_new)\(' daemon server.py` prints only lines in `daemon/http/routes/follow.py`.
4. **Area from the table.** `grep -rnE '_AREA_RULES|def api_area' daemon` prints nothing. `tests/daemon/test_dispatch.py` asserts that every `ROUTES` entry carries an `ApiRefusedArea`.
5. **Size and width.** Both commands print nothing:
   - `for f in server.py $(find daemon tests -name '*.py'); do awk -v f="$f" 'END{if(NR>=500)print f, NR}' "$f"; done`
   - `awk 'length>100{print FILENAME": "FNR}' server.py $(find daemon tests -name '*.py')`
6. **Full-word names, no sprint numbers.** `ls tests/daemon tests/orchestration tests/tooling | grep -E '_[0-9]+[a-z]?\.py$'` prints nothing.
7. **Every path mapped once.** `python process/planning/2026-12-10-master-refactor/coverage/check_coverage.py` reports no daemon-part path unmapped and none mapped twice.
8. **No test patches a module through `server`.** `grep -rnE 'server\.(api|bundled|Signal|raise_open_file_limit)' tests` prints nothing (card DM22).
9. **Behaviour.** `uv run --project ../substrate pytest tests/daemon tests/orchestration tests/tooling -q` passes, and `scripts/check_complexity.py` and `scripts/check_dead_code.py` pass on the moved tree.

## 4. The cards, in order

Each card has one owner of data. Fields move before functions. A move is checked as a move with `git diff --color-moved` and `scripts/check_code_unchanged.py`; the test files that follow it must stay green, and nothing else may change. A rewrite names its specs and gates. Each defect is its own card, and its failing test lands before its fix. Card IDs carry the layer prefix `DM` so that the wave script of master section 10 cannot confuse them with the test harness's D11 or Electron main's D4.

**Stage A: the daemon's own frame and its defects (master stage 6)**

These cards need no other layer's code, but they run in master stage 6, after the test harness's packaged-smoke freshness card (master stage 3) teaches the smoke to see `daemon/`. Run earlier, DM5 and DM6 would move files that the packaged smoke does not check. Moving them to master stage 2 is the master plan's call.

- **DM0. Folders and test support (move).** This card also carries the amendment the master's section 6 preamble asks of a layer plan's first card: section 5 below records which of this plan's earlier positions the master settled, and the target and mapping follow rulings 2 and 5. Create `daemon/http/routes/`, `daemon/process/`, `tests/support/`, `tests/daemon/`, `tests/orchestration/` and `tests/tooling/`. Move `_serving.py`, `_reread.py` and `_language_stand_in.py` into `tests/support/`, and add `trace_reader.py`. Move each test file to the path its row names, splitting the six test files marked split. Gate: the suite collects the same test ids under their new names, and the pass list is unchanged.
- **DM1. Defect: a Content-Length that is not an integer gets no answer, or a 500 (test, then rewrite).** `Exchange._refuse_foreign_host` (exchange.py 180) runs `int(...)` outside the `try` of every `do_*` method (handler.py 270, 284, 300, 314, 332). The `ValueError` escapes the handler, the client gets no response, and `SERVER_UNCAUGHT` is not written either, because `socketserver` handles it. The same `int(...)` sits inside the `try` at exchange.py 190 (`read_json_body`) and at `cli_pty_stdin_endpoint` (drivers/routes.py 71), and there it answers 500 with `SERVER_FAULTED`. All three become one parse that answers 400 and closes the connection. `_body_unread` (84-87) already treats such a header as unread. Spec: new cases in `tests/daemon/test_security_boundary.py`: `Content-Length: abc` on `POST /api/session` and on `POST .../pty/stdin/<id>` each answer 400.
- **DM2. Defect: a body that is not JSON answers 500 on two routes (test, then rewrite).** `session_mcp` (routes_turn.py 247) and `workspace_add` (routes_catalog.py 85) call `read_json_body` with no `ValueError` branch. The error reaches `fault`, which traces `SERVER_FAULTED`. Every other route answers 400. Spec: one case each in `test_model_channel.py` and `test_records_list_and_bundles.py`'s workspace neighbour, `tests/daemon/test_workspaces_route.py` (new).
- **DM3. Defect: `/api/agent` makes a folder outside the sessions folder (test, then rewrite).** `agent_turn` builds `paths.sessions_base() / session_name` (routes_agent.py 73) from the unvalidated `session` query parameter and then runs `mkdir(parents=True)` (75). `?session=../../x` therefore makes and uses a folder outside `~/.substrate/sessions`. The name must be one path component (as `SAFE_RECORD_NAME`, records.py 45), or the folder is keyed by the minted id. The `workspace` argument (70-75) also reaches `mkdir(parents=True)` for any absolute path. Ruling: a caller-named folder is allowed, as `POST /api/session` allows it, and goes through the same `resolve_workspace_arg` (routes_open.py 67) with the same 400, so the bridge has no workspace rule of its own. Spec: cases in `tests/daemon/test_agent_route.py` asserting 400 and no folder outside the base for `session=../../x`, and the create route's answer for a `workspace` that `resolve_workspace_arg` refuses.
- **DM4. Defect: a sign-in terminal's exit code is usually null (test, then rewrite).** The drain thread records `proc.returncode` (login.py 144) without a `wait()`, and `poll()` has run only after a read that returned bytes (130). The pty characterization documents this as "30 of 30 runs: null" (test_pty_routes_characterization.py 53-64), and the card draws `exit_code ?? null`. The drain calls `proc.wait()` after the end-of-file. Spec: narrow `_exit(code)` to `code` alone in `tests/daemon/test_sign_in_routes.py`.
- **DM5. Process modules (move).** `process.py` splits into `open_file_limit.py` (25-78) and `quit.py` (81-232). `trace.py` and `waits.py` move under `daemon/process/`. The boot-scan report (server.py 115-141) goes to `boot_scan.py`. The socket bind and the stale-file unlink (server.py 146-164) join `daemon/http/listeners.py`. Gates: `test_open_file_limit.py`, `test_quit_clocks.py`, `test_parent_watchdog.py`, `test_sigterm_process.py`, `test_unix_socket_listener.py`, `test_long_state_path.py`, `test_descriptor_bound.py`, `test_listen_queue.py`.
- **DM6. HTTP modules (move).** `exchange.py` and `listeners.py` move under `daemon/http/`. `begin_stream` moves to `event_stream.py`. The static serve moves to `routes/static_files.py`, together with `WEB`. Each route function moves unchanged to the routes module its mapping row names. `handler.py`'s two tables stay literal in `dispatch.py` until DM7. Gate: all of `tests/daemon/`.
- **DM7. The route table carries the refusal area (rewrite).** Each routes module exports `ROUTES` as `(method, matcher, answer, area)` entries. `dispatch.py` merges them in today's order, and the order matters. Three examples: `/api/session/by-name/` must precede `_flat_after("/api/session/")` (handler.py 218-219); `/files/list` and `/files/find` must precede `(files|file)` (227-241); and `.../search/replace` must precede `.../search`, although today the `fullmatch` makes the order safe (191-193). `send` and `fault` read the area that the dispatch set on the exchange. An unmatched path is `UNROUTED`. The areas pinned today are kept entry by entry, including two that look wrong: `/lines` and `/bytes` count as `SESSION` (test_file_routes_read.py 231-232), and so does `/end`, while `/interrupt` counts as `TURN` (test_server_signals.py 39-40). `call_site`'s skip list (exchange.py 110) keeps the names that tests match: `do_POST`, `session_turn`, `_session_events_query`, `sessions_by_workspace`, `session_search_posted` and `assay_get`. Spec: `tests/daemon/test_dispatch.py` (rewritten from `test_handler_dispatch.py`'s GET and POST cases), `test_signals_traced.py`, `test_faults_traced.py`, and `scripts/read_trace.py`'s readers, unchanged.
- **DM8. Defect: a fault inside orchestration names the route, not the fault (test, then rewrite).** `fault_where` keeps only frames in `server.py` and under `daemon/` (trace.py 149-164). Once the session logic lives in `orchestration/`, every orchestration fault would report the route function. It reads `orchestration/` frames too. Spec: a case in `test_faults_traced.py` that compiles a probe under an `orchestration/` path, as `_raise_from` does (test_server_faults.py 113-132).

**Stage B: App gives up the lower layers' state (needs orchestration's owners; section 6)**

- **DM9. App's fields to their owners (fields first, then the functions).** One card per owner:
  1. `responder_cache`, `model_thinking_cache`, `model_reasoning_cache`, `version_cache`, `version_cache_at`, `driver_context_cache` and `mcp_base`, together with the module global `_MODEL_CLASS_CACHE` (resolver.py 166), go to orchestration's `drivers/responders.py` and `drivers/ollama_probe.py`, the version caches to `drivers/cli_versions.py`. `listeners.py` hands `responders.py` the bound address.
  2. `language_cache`, `language_flights` and `language_children` go to orchestration's `language/views_cache.py` (`language_views`), as `view(session_id, abandoned)`.
  3. `record_summary_cache` and `record_summary_lock` go to orchestration's `records/catalog.py`.
  4. `assay_cache` is deleted: under ruling 5 the daemon reads `report.json` and computes nothing to cache.
  5. `cli_pty_lock` and `cli_pty_sessions` go to `daemon/process/sign_in_terminals.py`.
  6. `tasks`, `runs` and `register_session_end_cleanups` go to orchestration's `background_work.py`.
  7. `applications` and `topology_runs` go to orchestration's `applications/catalog.py` and `applications/one_shot_runs.py`.
  8. `registry` becomes `sessions` (orchestration's `sessions.py`), built with its topology factory; `install_registry` leaves App.

  Then each function that read `app.<field>` takes its owner instead. Spec: `test_composition_root.py` (rewritten), check 2, and the full daemon and orchestration suites.
- **DM10. The stopping flag has one owner (rewrite).** `app.shutdown_started` is written by `_claim_shutdown` (process.py 133-135). It is read by the watchdog (188) and by `refuse_turn_while_stopping` (lifecycle.py 98), which turns and the agent bridge call under the session lock (routes_turn.py 171, routes_agent.py 104). It becomes orchestration's `stopping.begin_stopping() -> bool` (orchestration O-30), true for the first caller. `quit.py`'s claim calls it and, in the same thread, starts the 40 s hard-exit timer immediately when it returns true; orchestration starts no process timer. A second caller sees false and does nothing, as today (process.py 132-138), so the only change is that the timer starts just after the claim rather than under the same lock. `quit.py` keeps the self-pipe, the 40 s hard exit, the watchdog and the listener stop order. The 30 s sweep is orchestration's. Spec: `test_quit_clocks.py` (sweep 30 s < hard 40 s < Electron's `KILL_GRACE_MS`), `test_stopping_refuses_queued_turn.py`, `test_quit_sweep_fresh_sessions.py`, `test_quit_interrupts_running_turn.py`, `test_quit_ends_sessions.py`, `test_sigterm_process.py`.

**Stage C: routes become HTTP only (each card waits on its orchestration owner)**

- **DM11. One-shot runs leave the route (rewrite).** `routes/applications.py` parses the body and answers. Orchestration's `applications/one_shot_runs.py`: `start(name, inputs, await_completion)`, `status(run_id)` and `start_composite(name, inputs)` do the rest. The defaults loop written twice (routes_topology.py 72-77, 261-266) becomes one. Spec: `test_one_shot_run_route.py`, `test_one_shot_status_route.py`, `test_run_folders.py`, `test_pair_coding_composite_route.py`, `test_applications_route.py`, and `test_faults_traced.py` (`RUN_FAULTED`, `where` = the worker function).
- **DM12. Defect: a run started with `await_completion` true can be deleted while it writes (test, then rewrite).** The synchronous path (routes_topology.py 106-127) never enters `app.topology_runs`. `runs_clear` keeps only the names that table marks live (routes_records.py 94, 98), so a `POST /api/runs/clear` during a synchronous run `rmtree`s the record under the running `Runtime`. `one_shot_runs.start` registers every run, whichever way it is started. Spec: a case in `test_one_shot_run_route.py` that clears during a held synchronous run and asserts the record is kept.
- **DM13. One turn Input (rewrite).** `routes/session_inputs.py` (turn) and `routes/agent.py` both call orchestration's one turn builder, `inputs/turn.py` (O-31). It owns the context slice, the skill-name rule, the driver-command rule, attachment resolution, `TURN_ACCEPTED`, the queue admission and its `dequeue_turn` in `finally`. Today `UserMessage` is built at routes_turn.py 170-201 and routes_agent.py 103-116, and the agent bridge's `TURN_ACCEPTED` lacks `by_reference` (routes_agent.py 109). Spec: `test_turn.py`, `test_turn_context.py`, `test_turn_skill.py`, `test_turn_driver_command.py`, `test_turn_queue_cap.py`, `test_turn_attachments*.py`, `test_agent_route.py`, `test_turn_after_delete_or_end.py`, `test_signals_traced.py`.
- **DM14. One table of a session's initial fields (rewrite).** Create (routes_open.py 40-166) and PATCH (routes_edit.py 71-232) validate `tools`, `driver_params`, the controls, `bundle` and `cache_layout` in two places. `test_session_patch_fields_parity_162.py` holds the two lists equal by reading the source text. Orchestration's `registry/initials.py` (O-31) holds one table with each field's type, whether it is fixed at create (`workspace`, `workspace_shape`, `seed`), and its error text. Both routes become a parse call and an answer. Spec: `test_session_initials_fields.py` (rewritten), `test_session_create*.py`, `test_session_patch*.py`, `test_session_role.py`, `test_session_isolate.py`, `test_session_driver_params.py`, `test_plain_folder_workspace.py`, `test_continue_from_claude_code.py`, `test_control_determinism.py`, `test_session_default_bundle.py`, `test_session_default_guidance.py`.
- **DM15. Defect: a refused create leaves a workspace folder behind (test, then rewrite).** `session_create` makes the workspace (routes_open.py 76) before it checks the role (93-100), the tools (103-113), `driver_params` (117-131), the controls (134-140), `continue_from` (143-160) and `make_repository` (163-166). Each refusal after line 76 leaves `~/.substrate/sessions/<minted id>/workspace` on disk with no manifest. `opening/open_session.py` (O-31) validates first and makes the folder last. Spec: a case in `test_session_create.py` that sends an unknown role and asserts no new folder under the sessions base.
- **DM16. Defect: a refused PATCH applies the fields before the refused one (test, then rewrite).** `session_patch` writes each field as it reaches it (routes_edit.py 100-232), so a body like `{"name": "n", "tools": 5}` renames the session and then answers 400. The initials table validates the whole body before the first write. Spec: a case in `test_session_patch.py` that asserts the name is unchanged after that 400.
- **DM17. Ending and cancelling leave the route (rewrite).** The descendant cascade on end (routes_end.py 52-61) and on delete (routes_edit.py 31-38), the fresh-session branch (71-85), and the poll for `ProducerCancelled` (146-184) become orchestration calls (`session_ending.py`, `inputs/cancel_wait.py`; O-30) that return a result for the route to answer. The poll re-reads the whole record every 50 ms; on the 10,000-event record of `test_interrupt_while_session_loads.py` (127) that read repeats up to 1,200 times in a 60 s wait. Orchestration reads from a cursor. Spec: `test_session_end.py`, `test_session_interrupt.py`, `test_end_interrupts_running_turn.py`, `test_end_cascades_to_children.py`, `test_delete_cascades_to_children.py`, `test_interrupt_while_session_loads.py`.
- **DM18. Defect: following by path has no cursor, end event, keep-alive or resume (test, then rewrite: the Follower).** `record_events_by_path` (routes_events.py 17-70) writes no `id:` lines, no `end` event and no `: ping`, ignores `Last-Event-ID`, and swallows only `OSError` (69). One route, `GET /api/records/follow?root=<record root>&since_seq=<n>`, serves every record with `session_events`' rules (92-147). `GET /api/session/<id>/events` resolves the id to its root through orchestration and calls the same function, until the controller has moved (section 6). The allowed-roots check (35-49) goes to orchestration's `records/served_root.py` (O-31). Spec: `tests/daemon/test_follow.py`, rewritten from `test_server_session_sse.py` and run for a session id and for a delegate child's root.
- **DM19. Defect: following by path ends at the first `RunFinalised`, and sends one before the cursor (test, then rewrite, same route).** The by-path loop sets `finalised` on any `RunFinalised` (58-60), sends it even at or below `since_seq` (61), and ends. A record that holds two runs is therefore cut after the first. The Follower keeps the session route's rule (132-140): it ends only when the last frame of a batch is a `RunFinalised` past the cursor. Spec: a case in `test_follow.py` that follows, by root, a record ended twice and resumed, as `test_a_resumed_session_streams_past_its_earlier_ends` does by id (test_server_session_sse.py 225-243).
**Stage D: in master stage 7 (needs the hosts-workspace parity fixtures)**

- **DM20. The Python file routes leave the dispatch (delete).** Once the hosts-workspace plan has moved the pinned answers of `tests/_file_routes.py` into the service host's parity fixtures, these entries leave `dispatch.py`: `/files`, `/file` (GET and PUT), `/files/list`, `/files/find`, `/lines`, `/bytes`, `/diff`, `/search` (GET and POST), `/search/replace` and `/files/watch`. The 22 test files marked delete go with them, and `exchange.py` loses the uncapped `PUT .../file` (exchange.py 177). `POST .../file/written` stays uncapped (178) in `routes/session_inputs.py`. Before the deletes, the cases that test the daemon rather than files are restated on daemon routes: the method refusals and Host/Origin cases, the 413, Cache-Control `no-store`, and the save into an ended session (test_workspace_write_387.py 184-214), restated against `POST .../file/written` so that ruling 6's change (O-18) has a Python test to rewrite first. Spec: the service host's parity harness; `test_file_written_route.py`; `test_security_boundary.py`.

  DM20's order, and the fate of each `daemon/workspace/` file. Until DM20, DM6 and DM7 carry `handler.py`'s Workspace imports (57-71) into `dispatch.py` unchanged: the route functions stay in `daemon/workspace/`, and no daemon card moves them. DM20 then runs in four steps. (1) The daemon cases above are restated. (2) The 11 file entries named above leave `dispatch.py` (GET `(files|file)` is one entry, handler.py 240-241). (3) `session_file_written` and `_append_file_written` (routes_write.py 124-178) move to `routes/session_inputs.py`, and the `.../file/written` entry points there. Neither reads anything from `daemon/workspace/`; they need only the registry and `FileWritten`. They move only after step 2, because `PUT .../file` (`session_file_write`) also calls `_append_file_written`. (4) `grep -rn "daemon.workspace" daemon/http` prints nothing. After step 4 the dispatch reaches no Workspace module, so hosts-workspace H-9 can delete the package without breaking an import. H-9's own lines about `handler.py:57-71` and the move of the record half are already done by then. The last importers outside the dispatch are `build.py:35`, `routes_open.py:21` and `attachments.py:15-16`, and orchestration O-28 repoints them. Order: O-28 and DM20, in either order, both before H-9.

  | `daemon/workspace/` file | what happens | card |
  |---|---|---|
  | `__init__.py` | deleted | H-9 |
  | `target.py` | `resolve_workspace_arg`, `WorkspaceEscapeError`, `workspace_target` to orchestration `workspace/folder.py`; `WRITE_TEMP_PREFIX` to `workspace/walk.py`; then deleted | O-28 moves, H-9 deletes |
  | `listing.py` | the walk (36-216) to `workspace/walk.py`, with `SearchQueryError` renamed `GlobError`; `workspace_list` and `workspace_find_names` deleted | O-28 moves, H-9 deletes |
  | `read.py` | deleted (the service host's `files.ts` answers) | H-9 |
  | `routes_read.py` | its five routes leave the dispatch; the file is deleted | DM20, then H-9 (H-14 resolves `~` first) |
  | `routes_search.py` | its five routes leave the dispatch; the file is deleted | DM20, then H-9 |
  | `routes_write.py` | `PUT .../file` leaves the dispatch; `session_file_written` and `_append_file_written` move to `routes/session_inputs.py`; the rest is deleted | DM20, then H-9 |
  | `search.py` | deleted (H-3 records its oracle answers first) | H-9 |
  | `git.py` | deleted; five test rows above follow it | H-9 |
- **DM21. `server.py` thin (rewrite).** `HOST` and `PORT` become locals, and `test_the_default_address_is_the_cli_fallback` (test_server_composition_111.py 101-112) reads `daemon_client.tcp_host_port()` through a function instead. Startup runs in section 1's order. `conftest.py` drops `_server_state` and `_restore_server_state`. Spec: `test_composition_root.py`, `test_unix_socket_listener.py`, `test_sigterm_process.py`, `test_long_state_path.py`, and Electron main's `^substrate-ui port=(\d+)$` match, unchanged.
- **DM22. Tests stop reaching through `server` (move).** Tests read `server.App`, `server.AppHTTPServer`, `server.UnixHTTPServer`, `server.Signal`, `server.raise_open_file_limit`, `server.bundled` and `server.api`. They also patch `server.api.Runtime` (test_server_faults.py 54) and `server.api.read_record` (test_server_composition_111.py 166). Those patches work only because `server.api` is the same object as `substrate_boundary.api`. Each test imports from the owning module instead. The launcher scripts in `test_descriptor_bound.py` (257-264) and `test_open_file_limit.py` (40-63) patch `server.raise_open_file_limit` and `server.AppHTTPServer.get_request`, which `server.main` must still look up when it runs. Spec: check 8 and the affected tests.
- **DM25. Defect: the record-append route takes the save id (test, then rewrite).** Stage 7, after DM20 step 3, which moves `session_file_written` into `routes/session_inputs.py`. Hosts and workspace H-12 found that a record append that goes unanswered is appended twice when the service host retries. `POST /api/session/<id>/file/written` takes the save's id; orchestration's `inputs/append.py` refuses a second append of the same save id on the record, so the daemon holds no table (check 2). Spec: `tests/daemon/test_file_written_route.py` with a repeated save id; hosts and workspace H-12's spec. Added from the card index, which found H-12 waiting on a daemon card no plan had.
- **DM26. A View route by record root (rewrite).** `GET /api/records/view?root=<record root>&view=<name>` in `routes/records.py` answers orchestration's `records/views.py` (the turns, run graph and topology graph) for any root `records/served_root.py` accepts; `/api/records/<name>/<view>` stays an alias until the controller has moved. Controller card 18 needs it (controller section 5: "a View route for the kernel's turns and run graph"). Stage 6, after DM18 and orchestration O-32. Spec: `tests/daemon/test_records_view_route.py`: the run graph of a delegate child's root equals the by-name answer.
- **DM27. One listing route of the RunRecords under a RunRecord (rewrite).** `GET /api/records/runs?root=<record root>` in `routes/session_work.py` answers orchestration's `run_listing.py` (O-34); `/children` and `/runs` answer from the same call until the controller's `RunListing` reads the one route. Stage 6, after DM9.6. Spec: `tests/daemon/test_session_runs_route.py` gains the listing case.
- **DM23. Leftovers (move).** `gen_demo_records.py` goes to `tests/fixtures/demo_records.py`, and `vulture_whitelist.py` to `scripts/`. `daemon/runs/`, `daemon/sessions/` and `daemon/drivers/` are deleted once empty. Gate: `scripts/check_dead_code.py`, which already names `gen_demo_records.py` (test_check_dead_code.py 116) and learns the new path.

## 5. Contradictions between the full read, the master plan and the draft

Items 1, 2, 3 and 5 are settled by the master plan as it stands (section 7 layering; ruling 10 and the defect table give the stop to DM19; ruling 5; ruling 2) and are kept as the record of why. This plan follows the master on each. Item 4 is open in the master plan.

1. **The master plan's section 7 sets `daemon.http` beside `daemon.process` ("`daemon.http` | `daemon.process`"), but the HTTP code imports the process code.** `exchange.py` imports `waits` (20) and `trace` (22), and `listeners.py` must log through the process. This plan layers them: `daemon.http` over `daemon.process`. The master contract needs that one-word amendment.
2. **The master plan's defect table assigns "the stream stops at the first `RunFinalised`" to B8, in the building blocks.** In the code, only the daemon's by-path route stops there (routes_events.py 58-67). The session route already follows past earlier ends (125-140), and `test_a_resumed_session_streams_past_its_earlier_ends` proves it. The fix is the daemon's DM19, not B8. B8 remains right for ruling 6 (a finalised record that receives an `ExternalEvent` starts a new run), which is a separate matter.
3. **Ruling 5 (the assay cell format in `substrate/assay_format.py`) covers only the format.** The program also calls `report_from_cells` (routes_records.py 70, 79), a 5,000-sample bootstrap report (comment at 62). That is research code, and ruling 2 bars substrate-ui from importing research. Either the report goes to substrate's library beside the format, or `/api/assays` and `/api/assay/<name>` leave the daemon. Settled by ruling 5: the research writes `report.json` and the daemon reads it through `assay_format` (`routes/catalogs.py`).
4. **Ruling 8 has no file in this part.** The master plan's stage 6 lists "the command-line verbs" as daemon work, but no file here implements `chat`, `daemon`, `session` or the other verbs. `server.py` is only the `daemon` process's entry. The cards for those verbs belong to whichever plan reads substrate's CLI; the master plan names none, so this stays open there.
5. **Ruling 2 says substrate-ui imports no example code.** The demo-record fixture imports `demo_topologies.resumable_topology` (gen_demo_records.py 46), and `demo_topologies.py` is in the orchestration part. The conflict remains unless `demo_topologies.py` stays a substrate-ui module rather than becoming a substrate example. Settled by ruling 2: `demo_topologies.py` is a substrate-ui test fixture, and `demo_records.py` imports it there.
6. **The earlier draft is corrected in these places:**
   - It barred the daemon from importing `substrate` at all, which is stricter than the master contract. This plan allows public names and bars only the record readers (check 3).
   - Its DM1 named only line 180; lines 190 and drivers/routes.py 71 share the fault.
   - It missed defects DM2 on `workspace_add`, DM3, DM4, DM12, DM15, DM16 and the cursor half of DM19.
   - It put the effort and cache tests of `test_server_session_driver_params.py`, four of `test_harness_drivers_129.py`'s tests and `test_server_daemon_shutdown.py` under `tests/daemon/`, although they call orchestration functions without HTTP.
   - It counted 20 deleted file-route test files; there are 22.
   - It did not see that `conftest.py`'s state restore restores nothing, or that tests patch modules through `server`.

## 6. What this layer needs from other layers

**From orchestration**, in the order of the stage B and C cards:

1. Owner objects, each with one job:
   - `sessions`: the registry, built with its topology factory and its end cleanups.
   - `background_work`: tasks, runs and the children listing.
   - `one_shot_runs`: `start`, `start_composite`, `status` and `is_live`, with every run registered (DM12).
   - `applications`: the catalog.
   - `language_views`: `view(session_id, abandoned)`, with typed `Abandoned` and `Stopped` outcomes.
   - `drivers`: `roster`, `cache_layout_refusal`, the CLI catalog and `set_mcp_address`.
   - `records`: list, read, View by name, diff, child name, clear and `served_root(path)`.
   - `recent_workspaces`: remember, list and by-workspace.
2. `resolve_record_root(session_id)` and `served_root(path)` for the Follower (DM18).
3. One turn Input builder (DM13). One initial-fields table that validates a whole body before any write (DM14, DM16). One `open` that makes the workspace last (DM15). The calls `end_with_descendants`, `delete_with_descendants` and `cancel_and_wait` (DM17). Each raises typed refusals, and the routes map them to 4xx without reading their messages.
4. `begin_stopping()`, the stopping check, and `end_all_runs(per_session_timeout, deadline)`, which returns today's seven counts (DM10).
5. A test home. This plan assumes `tests/orchestration/`; if the orchestration plan places its tests inside its package, the rows marked `tests/orchestration/` follow it.

**From the building blocks:** `tail_seq(record_root)` and the mid-write error tuple (`RecordGapError`, `FsyncError`, `OSError`) as public names, replacing `daemon/record_io.py`. A public `attach` with `read_new` for the Follower. `substrate.assay_format` with the report file's shape (ruling 5).

**From hosts-workspace:** the pinned answers of `tests/_file_routes.py` and `fixtures/workspace_builder.py` moved into the service host's parity fixtures before DM20, and the fate of `daemon/workspace/git.py`, which five test rows follow. The deletion of `daemon/workspace/` (H-9) waits for DM20 and for orchestration's O-28; DM20's table gives each file's fate. The save Input stays `POST /api/session/<id>/file/written` here. Under ruling 6, the case of a save into an ended session (test_workspace_write_387.py 184-214: today `off_record`) changes to a new run on the same record. That change is orchestration's O-18, and the route answers whatever O-18 returns.

**From the controller:** every record attach, for sessions and children alike, moved to `GET /api/records/follow` and reading `id:` cursors and the `end` event, before the `/api/session/<id>/events` alias is deleted (DM18).

**From Electron main:** nothing changes. These keep their meaning: the readback line `substrate-ui port=<n>`, `SUBSTRATE_PARENT_PID`, `SUBSTRATE_TRACE_DIR`, `SUBSTRATE_BOOT_ID`, the `substrate-ui trace_lost=<n>` line, and `KILL_GRACE_MS` above 40 s.

**From the test harness:** a decision to retire `scripts/check_server_refs.py` or teach it the new tree; `scripts/check_dead_code.py` reading `scripts/vulture_whitelist.py` and `tests/fixtures/demo_records.py`; import-linter added to the gates.

**DM25 now stands in section 4, stage D**, with its writes named in the daemon target.
