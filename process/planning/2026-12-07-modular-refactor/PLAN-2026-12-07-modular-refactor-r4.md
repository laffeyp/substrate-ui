# PLAN — substrate-ui modular refactor, round 4

*2026-12-08, round 4. Supersedes `superseded/PLAN-2026-12-07-modular-refactor-r3.md`. Line ranges are at `8b314246`. Each file this plan splits was read in full.*

**Changes from round 3**, by the Architect's direction of 2026-12-08: a card runs the gates that drive the code it moves, as section 5 says; round 3's full `gates:electron` after every batch is withdrawn, and the full run stays at a chain's end. The next card starts from a green CI run on the branch `modular-refactor`.

**Changes from round 2**, each by the Architect's direction of 2026-12-07:

- A name another module calls loses its leading underscore, in a rename after its module's moves (rule 4).
- Builders write no comments of their own; rewritten comments get the passes of the dellm skill (rule 9).
- Each batch is a sprint card, numbered from 1 in `process/sprints/2026-12-07-modular-refactor/`, and builders push each commit as they make it (the card).

**Changes from round 1.**

- Comments state what the code does, and every file's first card rewrites them (rule 9, the comment card, its check).
- A move card whose import and patch updates reach past the old file and the new module is logged in the hand-author log as a hard rule 6 bypass, as batch M0 was on 2026-12-05 (review, SDD conformance).
- A route method becomes a module-level function in place, in a commit of its own, before it moves (review, risk 2).
- The import-linter contract's file, command and working directory are named (review, risk 3).
- A helper module under about 120 lines keeps its own file only when more than one module calls it or it breaks a cycle. Six such modules of the app's code merge into their one caller (the watch, the language flight, the assay reads, the open-file limit, the assay parsers, the navigation filter), and each gate's folder holds at most six modules beside its entry, down from eight (review, risk 5).
- A ninth coupling no compiler checks: three gates plant faults by editing text in compiled files, and the moves relocate that text.
- The four defects found while reading are `deferred` entries on the BLACKBOARD from 2026-12-07 (review, risk 6).
- How a route function reaches the `App`, and the Python 3.12 floor (review, small notes).
- Round 1's paragraph "Coverage of moved code" is gone. The changed-lines coverage step runs on pull requests only since `dbadd10e`, and the Architect's ruling stands: code moves, and if coverage then falls, tests are written. The review's risk 1 rested on that paragraph.
- The review's risk 4 is not applied: merge-main landed on 2026-12-06 (kernel `5311f686`, substrate-ui `1b410a31`), before this plan's base.

## 1. The goal and the rules

Every source file under 500 lines, most near 200, because each file holds one job. The split follows the jobs the code already has; no file is cut at a line number. A refactor changes structure and nothing else: the same requests answer with the same bytes, the same tags fire with the same payloads, the same pixels draw.

The rules, as this codebase needs them:

1. **Code that changes together goes together.** The evidence is the code: which functions call which, which state they share, and which Python function a TypeScript port mirrors (the parity tests pair them, so the two change together and are named alike).
2. **One job per module, behind a small interface.** A module exports what its callers use. Helpers stay private to it.
3. **Dependencies run one way.** Each split below names its layers. The TypeScript side is checked by dependency-cruiser (`.dependency-cruiser.cjs`, today one rule, `no-circular`, and four known cycles); each split adds the forbidden-edge rules its layers need, as the config's header already plans. The Python side gets the same check from import-linter 2.11, which the kernel's environment already runs (`../substrate/pyproject.toml`, `[tool.importlinter]`, a `layers` contract): a `layers` contract over the new `daemon` package, with `exclude_type_checking_imports = true` so a type annotation does not count as a dependency.
4. **Moves, not rewrites.** A function moves with its body, its name and its comments unchanged; its comments were rewritten before any move (rule 9). Once its module's moves are done, a name another module calls loses its leading underscore, in a rename commit of its own: a leading underscore says a name is internal to its module. Names matter beyond style here: the server's fault and refusal tags carry function names (`SERVER_FAULTED.where`, `RUN_FAULTED.where`, `API_REFUSED.cause` as `function:line`), and tests pin them (`tests/test_server_signals.py` lines 117–121, `tests/test_file_routes_characterization.py` line 259, `tests/test_language_in_child_722.py` line 128, `tests/test_server_faults.py` line 80). The line number in `cause` changes with the code, as it does on every edit today; the function name changes only in its rename, and a test that pins it changes in the same commit.
5. **Tests follow the code in the same commit.** An import moves to the name's new home. A `monkeypatch.setattr` moves to the module that owns the name, and that module's callers call the name through the module (`paths._sessions_base()`, not a copied `from … import`), so one patch reaches every caller. No compatibility re-export is left behind: a re-export makes `monkeypatch.setattr(server, …)` patch a name no caller reads, and the test then passes without testing anything.
6. **Baselines follow moved code** (runbook chapter 8A.4): `eslint-suppressions.json`, `scripts/complexity_baseline.json`, `scripts/dead_code_baseline.json`, `.dependency-cruiser-known-violations.json` and the jscpd threshold carry the moved code's entries to the new paths, and no total rises.
7. **Tool and packaging lists follow moved code.** They name files, so a new module is invisible to them until listed (the `server.py` part names each list).
8. **The canonical home registry changes in the same commit** (`WORKING_AGREEMENT.md`, hard rule 7): every new module gets its row before it lands, and a row that names a moved function is corrected.
9. **A comment states what the code beside it does**, or a constraint the code cannot show: a platform's behaviour, a measured bound and where it was measured, an order that must hold. It is written in the present tense. Sprint, card and stage numbers, dates, what the code used to do and who decided it leave the code; `git log` and the BLACKBOARD hold them. A file's header states its one job; a gate's header states what the gate drives, what it asserts and how to run it. Every file's comments are rewritten this way in its first card, before any code moves, so the moves carry the short comments. Rewritten comments get the passes of the dellm skill (`~/.claude/skills/dellm/SKILL.md`). Builders write no comments of their own: a moved name carries its comments, and a new module gets a one-line docstring.

## 2. The code as it stands

**The files over the bound.** On `main` at `8b314246`, 34 tracked source files run over 500 lines. This plan splits 23 of them, 29,594 lines in all:

| File | Lines | What it is |
|---|---|---|
| `server.py` | 7,724 | the HTTP daemon |
| `web/vm/session_controller.ts` | 2,475 | one pane's Presentation Model |
| `harness/file_service_parity.ts` | 2,352 | parity test of the file service |
| `electron/main.ts` | 1,727 | Electron's main process |
| `tests/test_file_routes_characterization.py` | 1,561 | characterization of the file routes |
| `harness/shakeout/lib/window_load.ts` | 1,551 | the load gates' library |
| `web/app/App.tsx` | 1,364 | the window component |
| `web/app/editor/Centre.tsx` | 1,186 | the editor's code area |
| `electron/service_host/files.ts` | 910 | the service host's file service |
| `electron/window_host/main.ts` | 774 | the window host |
| `harness/shakeout/controls_load.ts` | 740 | load gate |
| `harness/shakeout/drawing_thread_free.ts` | 697 | load gate |
| `harness/shakeout/close_and_cancel.ts` | 684 | load gate |
| `tests/test_reread_endpoints_characterization.py` | 664 | characterization of the re-read routes |
| `electron/window_host/requests.ts` | 635 | the daemon connection |
| `electron/service_host/search.ts` | 632 | the file service's search |
| `harness/shakeout/health_nav_characterization.ts` | 602 | gate |
| `harness/daemon_events_parity.ts` | 587 | parity test of `daemonEvents` |
| `harness/shakeout/signin_load.ts` | 564 | load gate |
| `harness/shakeout/connection_baselines.ts` | 560 | baseline measurements |
| `harness/shakeout/fanout_and_polls.ts` | 544 | load gate |
| `harness/shakeout/four_windows_load.ts` | 533 | load gate |
| `harness/shakeout/window_host_isolation.ts` | 528 | gate |

`web/app/editor/EditorView.tsx` is under the bound and moves with `Centre.tsx`, because two of the editor's import cycles run through it.

The other eleven are not split. Three are the generated vocabulary (`signals_gen.py` and the two byte-identical `signals.gen.ts`), which `scripts/gen_signals.py` writes and no person edits. Two are the code fixtures the editor gates open (`harness/fixtures/code/tools.py`, `models.py`). Six sit under `runs/packaged/grade-614-616/`: two compiled `main.js` of 1,256 lines, two `signals.gen.js` of 863, and a `head-src/electron/main.ts` of 1,085 with its `signals.gen.ts` of 1,027. They are the record of the sprint 614–616 grade, which compiled `HEAD`'s `electron/` beside the changed one and compared the output (`BLACKBOARD.md`, 2026-12-03), and nothing builds or imports them.

**The import graph.** `npm run cycles` runs dependency-cruiser over `web/`, `electron/` and `harness/`, counting type imports (`tsPreCompilationDeps: true`), with one rule, `no-circular`, and four known cycles, all in `web/app/editor/`: `Centre.tsx` ↔ `links.ts`; `Centre.tsx` → `MarkdownView.tsx` → `links.ts` → `Centre.tsx`; `EditorView.tsx` ↔ `Inspector.tsx`; `EditorView.tsx` ↔ `Search.tsx`. Three exports make them (`openFile`, `openSeq`, `foldColumn`), and the editor's split removes all four. The two host processes also depend on each other, folder to folder, without a module cycle that `no-circular` could see: `window_host/main.ts` takes the type `ReadRoute` from `service_host/files.ts`, and `service_host/write.ts` takes `DaemonRequests` from `window_host/requests.ts`. On the Python side `server.py` is one module, so it has no internal edges to check; 101 test files import it, 33 `monkeypatch.setattr` calls name its globals, and `harness/file_service_parity.ts` carries Python that imports its private functions. The harness imports the app's own code: ten harness files import the hosts' modules, and 40 gates import `lib/window_load.ts`.

**Comments.** 5,300 of the 27,337 non-blank lines in the 23 files are comments, one line in five: from 5% in `tests/test_file_routes_characterization.py` to 32% in `electron/window_host/main.ts`. At least 987 comment lines cite a sprint, card, stage, date or audit finding, and more tell a change without a number. `window_host/main.ts` opens with 126 lines of the protocol's history, sprint by sprint; `close_and_cancel.ts` opens with 77 lines on what sprints 673 to 697 changed; `requests.ts` lines 39–43 argue for 32 sockets above `REQUEST_SOCKET_COUNT = 16`.

**What a split must keep that no compiler checks.** Reading the files found nine couplings that no type checker, linter or import graph sees, and each file's part below names the ones it meets: function names inside the server's fault and refusal tags; `monkeypatch` targets; Python inside TypeScript strings; paths built from `__dirname` and `__filename`; the order modules load in (Electron main's import-time side effects; the fake `window` of `daemon_events_parity.ts`); the packaging and tool lists that name files; the order of React hooks and of the tags one commit writes; the fold's in-place writes during a drain (card 723); and the planted faults, which edit compiled files by path and text.

## 3. File by file

### 3.1 `server.py` (7,724 lines) — the HTTP daemon

**What it holds.** One file does the work of about thirty modules. Read top to bottom:

| Lines | Job |
|---|---|
| 122–172, 352–360 | the two listeners (Unix socket and TCP) and the accept that names a refused descriptor |
| 175–266 | single flight for the language view (`_LanguageFlight`, `_LanguageFlights`, `_empty_language_view`, `_record_bytes`) |
| 269–349 | `App`, the tables every handler shares, and `install_registry` |
| 363–386 | record tail reads (`_RECORD_IO_ERRORS`, `_tail_seq`) |
| 389–566, 1571–1629 | building a model's responder (`_daemon_driver_resolver`, MCP flags, model class and thinking probes) |
| 569–647, 829–920 | session ending and the quit's sweep (`_load_daemon_config`, `_interrupt_then_end`, the quit clocks, `_refuse_turn_while_stopping`, `_shutdown_all_sessions`) |
| 650–826 | the server's trace (`_Trace`, `TRACE`, `_api_area`, `_site`, `_fault_where`, `_install_fault_hooks`) |
| 923–952, 1071–1298 | building a session's topology and tools (`_build_session_topology_from_manifest`, `_tools_for_manifest`, `_start_build`, `_start_review`) |
| 955–1068, 1301–1318 | applications launched as one-shot topologies (`_APP_BUILDERS`, `_COMPOSITE_APP_BUILDERS`, `_is_live`) |
| 1321–1568 | `KNOWN_CLI_ADAPTERS`, 248 lines of data: each CLI's argv, login, status and model list |
| 1632–1817 | CLI model versions: the pin walk, the live `--list-models` probe, the argv build |
| 1820–2028 | CLI sign-in in a pty (`_cli_status`, `_cli_pty_start`, `_cli_pty_write`, `_cli_pty_close`) |
| 2031–2116 | the model roster for `/api/models` (`_agent_models`) |
| 2119–2169, 3692–3929 | the session list and the recent-workspaces catalog |
| 2172–2197 | holding a path inside the workspace (`_workspace_target`) |
| 2200–2217, 2479–2661, 2813–2849 | the folder listing, the walk with its ignore rules, the find by name |
| 2220–2476 | the git diff and hunks |
| 2664–2810, 2852–2980 | search and replace |
| 2983–3324 | file reads: facts and text, bytes, lines by index |
| 3052–3091, 3327–3344, 3403–3419 | text decoding and encoding rules shared by the reads, the write, the hunks and the attachments |
| 3347–3640 | a turn's attachments |
| 3643–3689 | the watch's snapshots |
| 3945–3958 | state-root paths (`_runs_dir`, `_sessions_base`) |
| 3961–4072 | reading a Claude Code session file to continue it |
| 4091–4363 | the record read API: names, paths, the rail summary, the projections |
| 4366–4426 | assays |
| 4429–7371 | `Handler`, one class of 2,943 lines: request plumbing (4429–4571), the dispatch in `do_POST` (101 lines) and `do_GET` (232 lines), and 50 route methods, among them `_session_create` (252 lines), `_session_turn` (208), `_session_patch` (210) and `_topology_run` (148) |
| 7374–7427 | the open-file limit |
| 7430–7720 | `main`: arguments, the boot scan thread, both listeners, the quit's self-pipe, the hard-exit timer and the parent watchdog, as nested functions |

**Callers.** 101 test files import `server` and reach about 90 of its names (`server.App` 274 times). 33 `monkeypatch.setattr` calls patch `server` names: `_sessions_base` (17), `_cli_command` (5), `_daemon_driver_resolver` (4), `_model_class` (2), `_runs_dir`, `_scratch_index`, `_readable_within`, `_probe_cli_versions`, `_model_supports_thinking`, `_CLI_PTY_LINGER_S`, `WORKSPACE_SEARCH_MAX_LINES`, `WORKSPACE_FIND_MAX_FILES`, `TRACE.emit`, `bundled.names`, `api.Runtime`, `api.read_record`, and `socketserver.TCPServer.get_request` (3). Tests read the mutable global `line_index_scans` and the globals `HOST` and `PORT`. 68 test files call `app.install_registry` 97 times, so that method stays on `App`. One caller no Python tool sees: `harness/file_service_parity.ts` runs three Python scripts held in TypeScript strings (`PYTHON_DIFF` line 1379, `PYTHON_SEARCH` line 1696, `PYTHON_PATTERNS` line 1795) that `import server` and call `_workspace_hunks`, `_workspace_diff`, `_workspace_search`, `_workspace_replace`, `_search_regex`, `SearchQueryError` and `_u16`, and patch `server.subprocess.run`. Neither `tsc` nor mypy reads those strings; the card that moves the git and search functions edits them and runs `FILE_PARITY_ONLY=diff` and `=search`, which fail at once if a name is wrong.

**Lists that name the file.** `electron-builder.config.js` (`asarUnpack` and `files`; a module missing from them fails the packaged app's first launch with `ModuleNotFoundError`, sprint 088), `package.json` (`build` runs `mypy server.py`), `scripts/check_complexity.py`, `scripts/check_dead_code.py`, `.jscpd.json` (`path`), `setup.cfg` (mutmut: `server.py` is copied unmutated because its 7,376 lines become 1,017,532 under mutation; split, the daemon can be mutated), `.pre-commit-config.yaml` (`status-literals` runs on the root's `*.py` only) and `.coveragerc` (finds a package under the repository root without change).

**The target.** `server.py` keeps the entry point; the rest moves into a package, `daemon/`, grouped by feature so a change to one feature touches one folder. The name is free in the kernel's environment (`importlib.util.find_spec("daemon")` is `None`).

| Module | From `server.py` | About |
|---|---|---|
| `server.py` | `main` without its nested machinery | 150 |
| `daemon/trace.py` | `_Trace`, `TRACE`, `_AREA_RULES`, `_api_area`, `_site`, `_fault_where`, `_install_fault_hooks` | 200 |
| `daemon/paths.py` | `_runs_dir`, `_sessions_base`, `_sessions_dir_root`, `_bench_results`, `WEB` | 60 |
| `daemon/record_io.py` | `_RECORD_IO_ERRORS`, `_tail_seq`, `_builtins` | 40 |
| `daemon/text_forms.py` | `_decode_any`, `ATTACH_BINARY_SNIFF`, `FILE_ENCODINGS`, `FILE_READ_ENCODING`, `WRITE_CODECS`, `_written_encoding`, `_decode_as`, `_encode_as`, `_line_endings` | 110 |
| `daemon/waits.py` | `_readable_within` | 20 |
| `daemon/exchange.py` | `Handler`'s plumbing as `Exchange(BaseHTTPRequestHandler)`: `handle_one_request`, `send_response`, `_body_unread`, `_begin_stream`, `_send`, `_json`, `_error`, `_fault`, `_host_ok`, `_origin_ok`, `_refuse_foreign_host`, `_read_json_body`, `_client_hung_up`, `_static`, `_static_root`, `_CT`, `_MAX_BODY_BYTES`, `BodyTooLarge` | 230 |
| `daemon/workspace/target.py` | `WorkspaceEscapeError`, `_workspace_target`, `WRITE_TEMP_PREFIX`, `_resolve_workspace_arg` | 55 |
| `daemon/workspace/listing.py` | `_workspace_list`, the walk (`WORKSPACE_SKIP_*`, `_glob_regex`, `_Glob`, `_ignore_rules`, `_ignored`, `_globs`, `_workspace_files`, `SearchQueryError`), the find (`_name_regex`, `_workspace_find_names`); the Python side of `electron/service_host/listing.ts` | 250 |
| `daemon/workspace/git.py` | 2220–2476; the Python side of `git.ts` | 265 |
| `daemon/workspace/search.py` | 2664–2810, 2852–2980; the Python side of `search.ts` | 285 |
| `daemon/workspace/read.py` | `_file_sha256`, `WorkspaceConflictError`, `_workspace_read`, `_workspace_bytes`, the line index and `_workspace_lines`; the Python side of `files.ts`'s reads | 310 |
| `daemon/workspace/routes_read.py` | `_session_workspace_root`, `_session_files_watch` with the watch it alone calls (`WATCH_*`, `_workspace_snapshot`, `_workspace_changes`), `_session_bytes`, `_session_lines`, `_session_files`, `_session_diff` | 245 |
| `daemon/workspace/routes_search.py` | `_session_search`, `_session_files_list`, `_session_find_names`, `_session_search_replace`, and the POST search body's mapping now inline in `do_POST` | 150 |
| `daemon/workspace/routes_write.py` | `_session_file_write`, `_append_file_written`, `_session_file_written` | 160 |
| `daemon/drivers/resolver.py` | `_params_cache_key`, `_mcp_url`, `_owned_workspace`, `_mcp_flags`, `_write_mcp_config`, `_daemon_driver_resolver`, `_model_class`, `_model_supports_thinking` | 240 |
| `daemon/drivers/cli_adapters.py` | `KNOWN_CLI_ADAPTERS` | 255 |
| `daemon/drivers/cli_versions.py` | `_resolve_pin`, `_parse_cursor_agent_list_models`, `_probe_cli_versions`, `_cache_layout_refusal`, `_cli_command` | 200 |
| `daemon/drivers/roster.py` | `_agent_models` | 100 |
| `daemon/drivers/login.py` | `_cli_status` and the pty table | 160 |
| `daemon/drivers/routes.py` | the five CLI endpoints, `/api/models`, `/api/cli/<name>/status` | 120 |
| `daemon/sessions/lifecycle.py` | `_load_daemon_config`, `_interrupt_then_end`, the quit clocks, `_DaemonStopping`, `_refuse_turn_while_stopping`, `_shutdown_all_sessions` | 180 |
| `daemon/sessions/build.py` | `_tools_for_manifest`, `_allowed_tool_names`, `_build_session_topology_from_manifest`, `_run_driver`, `_start_build`, `_start_review` | 265 |
| `daemon/sessions/catalog.py` | `_list_sessions_snapshot` and the by-workspace page now inline in `do_GET` | 80 |
| `daemon/sessions/workspaces.py` | `_RECENT_WORKSPACES_MAX`, `_canonical_workspace`, the sandbox and temp tests, `_classify_workspace_shape`, `_remember_workspace`, `_recent_workspaces` (it reads the session list, so it sits with the sessions) | 250 |
| `daemon/sessions/continuation.py` | `_tool_result_text`, `_claude_code_continuation` | 120 |
| `daemon/sessions/attachments.py` | `ATTACHMENT_KINDS`, `ATTACH_*`, `_image_format`, `_human_size`, `_line_count`, `_span_note`, `_slice_span`, `_attachment_text`, `_resolve_attachments` | 280 |
| `daemon/sessions/language.py` | `_LanguageFlight`, `_LanguageFlights`, `LANGUAGE_WAIT_S`, `_empty_language_view`, `_record_bytes`, `_wait_for_flight`, `_session_language`: the flight serves only its route, and `App` holds one | 175 |
| `daemon/sessions/routes_open.py` | `_session_create` | 265 |
| `daemon/sessions/routes_edit.py` | `_session_patch`, `_session_delete` | 250 |
| `daemon/sessions/routes_catalog.py` | `_session_list`, `_session_get`, `_session_by_name`, the by-workspace page, `GET` and `POST /api/workspaces` | 150 |
| `daemon/sessions/routes_turn.py` | `_SKILL_NAME`, `_answer_turn_refusal`, `_session_turn`, `_session_mcp` | 250 |
| `daemon/sessions/routes_end.py` | `_session_end`, `_session_interrupt` | 215 |
| `daemon/sessions/routes_work.py` | `_session_tasks`, `_session_task_stop`, `_session_children`, `_session_runs`, `_session_run_stop` | 75 |
| `daemon/sessions/routes_events.py` | `_session_events`, `_record_events_by_path` | 165 |
| `daemon/sessions/routes_agent.py` | `_agent`, the `/api/agent` bridge | 135 |
| `daemon/runs/applications.py` | the application builders and tables, `_validate_topology_inputs`, `_application_spec_to_wire`, `_forget_finished_topology_runs`, `_is_live` | 150 |
| `daemon/runs/records.py` | `_SESSION_PREFIXES`, `_SAFE_RECORD_NAME`, `_SESSION_ID_RE`, `_record_path`, `_record_names`, `_resolve_child_name`, `_bundles_index`, `_segment_fingerprint`, `_record_summary`, `_records_index`, `_io`, `_topology_graph`, `_RAW_PROJECTIONS`, `_PROJECTIONS`, `_worktree_diff` | 280 |
| `daemon/runs/routes_topology.py` | `_topology_run` (with its nested `_run_background`), `_topology_status`, `_topology_run_composite` | 280 |
| `daemon/runs/routes_records.py` | `_clear_runs`, `_api_record`, `_diff`, `_explain`, `_assays_index` and `_assay_report` (only these routes call them), and the `/api/records`, `/api/bundles`, `/api/assays`, `/api/assay/`, `/api/resolve_child`, `/api/worktree_diff` bodies now inline in `do_GET` | 210 |
| `daemon/app_state.py` | `App` | 100 |
| `daemon/handler.py` | `Handler(Exchange)`: `do_GET`, `do_POST`, `do_PUT`, `do_PATCH`, `do_DELETE`, each over its own route table | 180 |
| `daemon/listeners.py` | `_NamesRefusedAccepts`, `_UnixHTTPServer`, `AppHTTPServer` | 80 |
| `daemon/process.py` | what `main` alone calls: the open-file limit (`OPEN_FILE_LIMIT_CAP`, `_kern_maxfilesperproc`, `_raise_open_file_limit`) and the nested quit machinery as functions over the `App` and the two listeners (the sequence, the claim and its hard-exit timer, the self-pipe and its waiter, the parent watchdog) | 225 |

**Layers**, top to bottom; each imports only those below it, and units joined by `|` import nothing from each other: `server` → `daemon.listeners` | `daemon.process` → `daemon.handler` → `daemon.app_state` → `daemon.sessions` | `daemon.runs` → `daemon.drivers` → `daemon.workspace` → `daemon.exchange` → `daemon.trace` | `daemon.paths` | `daemon.record_io` | `daemon.text_forms` | `daemon.waits`. The edges that fix this order, read from the code: the quit's sweep (`process`) calls `_shutdown_all_sessions` (`sessions`); `App.install_registry` (`app_state`) builds the session topology (`sessions`); session build and `/api/topology/<name>/run`'s builders call `_daemon_driver_resolver` (`drivers`); session create and build call `_resolve_workspace_arg` (`workspace`); the attachments call `_workspace_target` and `_workspace_files` (`workspace`); every route answers through `Exchange`, which writes `API_REFUSED` and `SERVER_FAULTED` (`trace`). A route function is a module-level function of the handler, `def _session_turn(h: Exchange, session_id: str) -> None`, its body the method's with `self` read as `h`. It reaches the `App` as `h.app`: today `Handler.app` (line 4441) is a property that returns `self.server.app`, read 106 times, and it moves to `Exchange`. Domain modules annotate `app: App` under `if TYPE_CHECKING:`, which the contract excludes; `App` stays above them because `install_registry` builds the session topology at run time.

**Four places where the move must keep behaviour by design, not by luck.**

1. `_fault_where` counts only frames whose file is `server.py` (`tb.tb_frame.f_code.co_filename == __file__`). Moved as is, every fault inside a moved function would report `where` as a caller's name or `unknown`. The first card widens the test to `server.py` and every file under `daemon/`, before any function moves; `tests/test_file_routes_characterization.py` line 259 (`_workspace_list`) then proves it at the first move of a workspace function.
2. `API_REFUSED.cause` for an unknown route is `do_POST:<line>` (`tests/test_server_signals.py` line 117), so each `do_*` method keeps its own 404, and the route tables only find the function. Each `do_*` keeps its own `except Exception` boundary; `do_GET`'s still prints the traceback before `_fault`.
3. The route tables keep today's order, because the first match wins: `/api/session/by-name/` before `/api/session/<id>`, `files/watch` and `files/list` and `files/find` before `(files|file)`, `runs/<id>/stop` and `tasks/<id>/stop` before the `/turn`, `/end`, `/interrupt` suffix loop.
4. `_host_ok` tests `isinstance(self.server, _UnixHTTPServer)`. `Exchange` sits below the listeners, so it tests `socketserver.UnixStreamServer`, the class `_UnixHTTPServer` derives from; both servers the daemon builds answer as before.

**Order.** Bottom up, so each move imports only what has already moved: first the comments (rule 9), in commits by region of the file; then the package and its lists (an empty `daemon/__init__.py`; `daemon/**` in `asarUnpack` and `files`; `mypy server.py daemon`; the folder in `check_complexity.py`, `check_dead_code.py`, `.jscpd.json`, `setup.cfg` and the `status-literals` hook; the import-linter contract) with `_fault_where` widened; then `trace`, `paths`, `record_io`, `text_forms`, `waits`; then `workspace`, `drivers`, `sessions` and `runs` domain modules; then `exchange` and the route modules, one feature at a time; then `handler`, `app_state`, `listeners`, `process`. The packaged app is built and smoke-tested (runbook chapter 5, steps 9–10; step 9 runs step 8 first) after the package step and again at the end, because packaging is the one failure the tests do not see.

**The import-linter contract.** It lives in `substrate-ui/.importlinter` and runs as `uv run --project ../substrate lint-imports` from `substrate-ui/`, beside `ruff` in the hook and in CI. import-linter 2.11 is installed in the kernel's environment. Its command puts the working directory on `sys.path` (`importlinter/cli.py` line 175), so `daemon` imports as a top-level package. It reads `setup.cfg` only when that file has an `[importlinter]` section (`adapters/user_options.py`), and substrate-ui's `setup.cfg` holds only mutmut's settings, so the reader falls through to `.importlinter`. The package step proves the contract with a planted upward import, which must fail it.

**A route's two commits.** A route method first becomes a module-level function inside `server.py`, in a commit that changes its signature and `self` to `h` and nothing else. The next commit moves the function unchanged, so `git diff --color-moved` shows that commit as moved lines only. One route family moves per card.

**Long functions.** `_session_create`, `_session_turn`, `_session_patch` and `_topology_run` move whole. Their validation blocks are separate jobs (body parsing, then the registry call), and Extract Function on them is a later card per function, each against the complexity baseline, once the files are split.

### 3.2 `web/vm/session_controller.ts` (2,475 lines) — one pane's Presentation Model

**What it holds.** A table, a few wire parsers, and one class of 2,070 lines (288–2357) whose 40 private fields every method can touch. Read top to bottom:

| Lines | Job |
|---|---|
| 40–58, 123–199 | types: the slash command shapes, `ControllerEvent`, `OpenSessionRequest`, and the daemon's answers as the controller reads them (`OpenSessionAck`, `ModelsRoster`, `SessionBuckets`, `RawSession`, `RecentWorkspaceRow`, `RawBundleRow`) |
| 60–119 | `KIND_DISPOSITION`, every envelope kind marked drawn or hidden, and the two legacy reason tables |
| 201–255 | `EMPTY_SNAPSHOT` |
| 257–268 | the step before every turn (`setBeforeTurn`), which the editor fills with its save |
| 270–286 | `trimStreamText`, the 1,000-line cap on a call's streamed output |
| 374–396, 2341–2356 | the snapshot store: `snapshot`, `subscribe`, `onEvent`, `emit`, `patch`, `notifyListeners` |
| 398–609 | catalog reads for the window: the model roster, the session list, the topology graph (with 50 lines of parsing), assays, recent workspaces, the by-workspace page, bundles |
| 612–714, 920–1121, 2303–2325 | opening, attaching (a session, a record by path, a run) and ending; the same per-record reset is written out three times (lines 662–672, 933–943, 1023–1033) |
| 716–838 | polling the session's held work: tasks every 3 s, runs every 2 s, delegate children every 500 ms, and their stop requests |
| 805–826, 1476–1489 | the language view: the 200 ms collapse, the latest-request guard, the on/off switch |
| 840–918, 1559–1615 | sending a turn (echo, the step before, the POST, the refusal row, `TURN_ACK`) and interrupting one |
| 1123–1200 | picks made before a session opens: driver, controls, bundle, workspace, and the CLI sign-in card |
| 1202–1247 | Studio: `validateSpec` and `buildSpec` |
| 1249–1557 | slash commands: `submitLine`, the 140-line table in `slashCommands`, `slashCatalog`, and the PATCH setters `setControl`, `setLanguage`, `setThink`, `renameSession`, `nameSession`, `controlRow`, `guidanceLevel` |
| 1630–1880 | the stream and its fold: attach, close, reconnect, the envelope queue with amortized compaction, the 8 ms per-frame drain, the version flush, the per-batch tags (`STREAM_BATCH_FOLDED`, `TRANSCRIPT_ROWS_SKIPPED`), the activity counters |
| 1883–2301 | `envelopeToRows`: one `switch` of 420 lines over 23 envelope kinds |
| 2327–2339 | `appendTranscript`, in place during a drain, a copy otherwise |
| 2359–2398 | `summariseModelError`, display text for a model failure |
| 2401–2475 | wire rows: `rowFrom`, the assay parsers |

**Callers.** Twenty files name `SessionController`, thirteen of them by import; three import `SlashCatalogEntry`; `setBeforeTurn` is imported by `web/app/editor/Centre.tsx` and `before_turn.spec.ts`; one each imports `BeforeTurnResult`, `summariseModelError`, `OpenSessionRequest` and `ControllerEvent`. Four specs cast the controller to reach `patch`, four to reach `handleEnvelope`, one (`turn_state.spec.ts` lines 119, 159) to write `snap.sessionId`; the compiler cannot see through those casts, so `patch`, `handleEnvelope` and `snap` stay on the class.

**Found while reading, carried unchanged.** `validateSpec` and `buildSpec` POST to `/api/validate` and `/api/build`; no daemon route serves either (`server.py` `do_POST`, lines 4573–4673), so both always answer their error. The attach reset at lines 1034–1081 leaves `backgroundTasks` from the session the pane held before; the other two resets clear it. A refactor carries both; each is a defect to fix after it, in its own card.

**The target.** `SessionController` stays the one class the views hold, with the same public methods; each delegates to a collaborator in `web/vm/controller/` that owns its own state. A collaborator never imports the controller: it is handed a host interface that names what it may do, and those interfaces are the design gain, because they state for the first time which part of the controller each job touches.

| Module | Holds | About |
|---|---|---|
| `web/vm/session_controller.ts` | the class: snapshot store, `patch`, `handleEnvelope`, `emit`, and one-line delegations | 250 |
| `web/vm/controller/host.ts` | the host interfaces: `SnapshotHost` (`snapshot`, `patch`, `emit`, `paneId`), `RowHost` (adds `appendTranscript` and the refreshes a row starts), `SlashHost` (the public actions a slash command calls) | 80 |
| `web/vm/controller/empty_snapshot.ts` | `EMPTY_SNAPSHOT` | 60 |
| `web/vm/controller/kind_disposition.ts` | `KIND_DISPOSITION`, the legacy reason tables | 65 |
| `web/vm/controller/wire.ts` | the answer types and `rowFrom`, the roster grouping from `loadDriverRoster`, the graph parse from `loadTopologyGraph`, and the assay parsers (`isRecord`, `num`, `str`, `strs`, `assayRowFrom`, `assayArmFrom`, `assayReportFrom`): every parse of a daemon answer the catalog reads make | 275 |
| `web/vm/controller/model_error.ts` | `summariseModelError` | 45 |
| `web/vm/controller/catalog_reads.ts` | the window's catalog reads (398–609, parsing moved out) | 170 |
| `web/vm/controller/session_work.ts` | tasks, runs and children, their timers and stop requests | 140 |
| `web/vm/controller/language.ts` | the language fetch, its collapse and guard, and the switch | 60 |
| `web/vm/controller/turns.ts` | `sendTurn`, `interruptTurn`, the echo bookkeeping (`waitingEchoes`, `saveWarnings`, `ackPending`) and `setBeforeTurn` | 210 |
| `web/vm/controller/attach.ts` | open, the three attaches, end, `closeStreamOnEnd`, `forceClose`, and the per-record reset written once as `resetRecord()`, each caller keeping the fields only it sets | 260 |
| `web/vm/controller/picks.ts` | the pre-open picks and the CLI sign-in card | 90 |
| `web/vm/controller/settings.ts` | `setControl`, `setLanguage`, `setThink`, `renameSession`, `nameSession`, `controlRow`, `guidanceLevel` | 150 |
| `web/vm/controller/slash.ts` | `SlashCommand`, `SlashCatalogEntry`, the table, `slashCatalog`, `submitLine` | 210 |
| `web/vm/controller/studio.ts` | `validateSpec`, `buildSpec` | 55 |
| `web/vm/controller/stream_fold.ts` | the stream's attach, close and reconnect, the queue, the drain, the flush, `processEnvelope`, `noteSkipped`, `appendTranscript`, `trimStreamText`, and the fold's private state (`seenSeqs`, `rowSeqs`, `lastSeq`, the batch counters, the dirty flags) | 300 |
| `web/vm/controller/rows.ts` | `envelopeToRows` as a table from kind to row function, and the unknown-kind warning | 60 |
| `web/vm/controller/rows_turn.ts` | `SessionStarted`, `UserMessage`, `ModelReply`, `ModelThinking`, `FinalAnswer`, `Park` and `Returned`, `SessionEnded` | 190 |
| `web/vm/controller/rows_tool.ts` | `ToolCall`, `HarnessToolCall`, `HarnessToolResult`, `ToolProgress`, `ToolResult`, with `openCallKey`, `harnessToolNames`, `delegateCalls` | 190 |
| `web/vm/controller/rows_notice.ts` | `BackgroundTaskEnded`, `TopologyRunStarted`, `TopologyRunEnded`, `ReportWritten`, `SessionChanged`, `SessionWarning`, `TranscriptCompacted`, `InputBuildFailed`, `RunFinalised`, `PredicateQuarantined`, `ProducerEmittedInvalidEvent` | 150 |

**Layers.** `web/vm/session_controller.ts` → `web/vm/controller/*` (the collaborators) → `rows*`, `wire*`, `kind_disposition`, `empty_snapshot`, `model_error`, `host` → `web/vm/types.ts`, `client.ts`, `signals.gen.ts`, `kinds.ts`. New dependency-cruiser rules: nothing under `web/vm/controller/` imports `web/vm/session_controller.ts`; nothing under `web/vm/` imports `web/app/` or `web/reveal/` (true today, unchecked).

**Behaviour to hold.** The fold's in-place writes during a drain and copies outside one are the card 723 design that keeps a frame's cost flat at 193,605 envelopes; `stream_fold.ts` keeps `appendTranscript`, the drain and the dirty flags together for that reason, and `rows_*.ts` call `appendTranscript` and never write `snap` collections themselves (`ToolProgress` and `ToolResult` write `progressByCallId` in place during a drain today: that write moves behind a `RowHost.progress(key, entry)` call with the same two branches). The per-frame tags keep their order: `STREAM_BATCH_FOLDED` before `TRANSCRIPT_ROWS_SKIPPED` (invariant T4 in `electron/invariants.ts` reads them in that order). The specs that measure cost (`fold_cost_flat.spec.ts`, `batch_fold.spec.ts`, `envelope_append.spec.ts`) and `gate:drawing-free` at three record sizes run before and after the fold's move, with the same bounds.

### 3.3 `electron/main.ts` (1,727 lines) — Electron's main process

**What it holds.** Sixteen jobs, sharing module-level `let`s (`serverPort`, `quitNoted`, `serviceHost`, `windows`, `trace`) and registering their listeners as the file loads:

| Lines | Job |
|---|---|
| 27–136, 179–211 | the trace writer: `BOOT_ID`, the per-file queues and async drain, `traceWrite`, `flushTraceSync`, `reportLoss`, `mainRecord`, `writeMainRecord`, `traceEmit` |
| 138–177 | the invariant checker's feed: `checker`, `writeBroken`, the `server.jsonl` tail, `checkRecord`, the 250 ms timer |
| 213–301, 1543–1562 | opening and closing the trace: `gitHead`, `buildCommits`, `openTrace`, the S2 check of the last boot, `closeTrace` |
| 303–331 | fault hooks: `uncaughtExceptionMonitor`, the rejection warning, `child-process-gone`, and `asEnum` |
| 333–358 | the window's records over `native:signal` and `native:signals` |
| 360–403 | which install this is (`identity.json`), the app's name, `STORE_ENV`, the hermetic root under `SUBSTRATE_HOME` |
| 405–422, 506–706 | the daemon's process: spawn, the port readback, the health poll, the stdout loss reports, the group kill and its 45 s grace |
| 425–471 | the login shell's `PATH` probe |
| 473–504 | `substrate.log` |
| 521–539 | the focused window (`currentWindow`, `lastFocused`) |
| 708–720, 1508–1538 | deep links, the protocol client and the single-instance lock |
| 722–888 | window hosts: fork, the exit listener (complexity 18, held in `eslint-suppressions.json`), stop with `release`, the held-request reports, the restart bound |
| 890–939, 1046–1065 | the service host: fork, restart, stop, and `stopAllHosts` |
| 941–1044 | the service host's trace reports, each payload checked field by field before `traceEmit` |
| 1067–1308 | ports: the link tables, `senderWindow` (the checklist's item 17), `showsAppPage`, open and close for pane, window, service and host links, `native:pane-link` |
| 1310–1506 | `createWindow`: the window, its host and links, the crash and hang dialogs (90 lines), the navigation filter |
| 1564–1590, 1592–1690 | the app's life: `whenReady`, `onBackendDied`, `window-all-closed`, `noteQuit`, the quit that waits for the daemon and the hosts, `will-quit` |
| 1692–1727 | the native dialogs: close window, open record, pick folder |

**Callers.** None import it: it is Electron's entry (`package.json` `main` names `dist-main/main.js`). The gates drive it through the app.

**What a naive split breaks.**

1. *Import order is behaviour.* `app.setName` (line 372) runs at load, before any `app.getPath`, because the data folder, the single-instance lock and the logs follow the name (sprint 489). `probeShellPath()` starts at load (line 461), not in `whenReady` (sprint 094). The IPC, `process` and `app` listeners register at load. Each new module exports an `install…()` function and registers nothing at import; `main.ts` calls them in today's order, so the order is written in one place instead of falling out of import order.
2. *`__dirname` names the compiled file's folder.* `WINDOW_HOST_ENTRY` (728), `SERVICE_HOST_ENTRY` (895), the preload (1339), `identity.json` (365), `SOURCE_SUBSTRATE_ROOT` and `SOURCE_SERVER_PATH` (518–519) and `buildCommits`'s repository roots (232–233) are all computed from it. Code moved into `electron/hosts/` compiles into `dist-main/hosts/`, where the same expressions name the wrong files, in the packaged app too. A leaf `electron/paths.ts` at the root of `electron/` computes all of them once, and the moved code imports them.
3. *Three cycles.* The host exit listener restarts the host and relinks its ports, and the link code reads the host tables (hosts ↔ ports); the daemon's exit handler calls `onBackendDied`, which reads the quit state (daemon ↔ quit); `writeMainRecord` checks each record and the checker writes `INVARIANT_BROKEN` through `mainRecord` (writer ↔ checker, by design, under the `inMainRecord` guard). The first two break by passing a callback in: the host registry takes an `onExit` that the supervisor supplies, and the daemon module takes an `onUnexpectedExit` that `main.ts` wires to `onBackendDied`; each callback runs at the point the code runs today, so the order of `WINDOW_HOST_STOPPED`, `PORT_CLOSED` and `PORT_OPENED` is unchanged. The third stays in one module, because the recursion guard spans both halves.

**The target.**

| Module | Holds | About |
|---|---|---|
| `electron/main.ts` | the `install…()` calls in today's order, `whenReady`, `window-all-closed` | 120 |
| `electron/paths.ts` | every `__dirname`-relative path | 35 |
| `electron/identity.ts` | the identity record, the app's name, `STORE_ENV`, the hermetic root | 55 |
| `electron/trace/records.ts` | the writer and the checker's feed, with `inMainRecord` | 240 |
| `electron/trace/open_close.ts` | `buildCommits`, `openTrace`, the S2 check, `closeTrace` | 130 |
| `electron/trace/window_records.ts` | `writeWindowRecord`, `native:signal`, `native:signals` | 40 |
| `electron/trace/faults.ts` | `errorClass`, `asEnum`, the three fault hooks | 40 |
| `electron/shell_path.ts` | the probe and `restoreShellPath` | 55 |
| `electron/log_file.ts` | `setupLogFile` | 40 |
| `electron/daemon_process.ts` | spawn, readback, health, kill, the loss reports; `serverPort()` and `serverUp()` read it | 220 |
| `electron/deep_links.ts` | `forwardDeepLink`, the pending queue and its flush, the protocol client, the single-instance lock | 75 |
| `electron/windows/registry.ts` | `windows`, `currentWindow`, `lastFocused` | 35 |
| `electron/windows/create.ts` | `createWindow` without the dialogs, and the navigation filter it alone installs (`isExternal`, `targetKind`, the open handler, `will-navigate`) | 160 |
| `electron/windows/recovery.ts` | the crash and hang dialogs and their tags | 100 |
| `electron/hosts/registry.ts` | fork, stop, the tables, the exit waits, `stopAllHosts`, for both kinds of host | 190 |
| `electron/hosts/held_requests.ts` | `unheardRequests`, `heldItems`, `writeWindowClosed`, `flushHeldRequests`, `noteHostReport` | 60 |
| `electron/hosts/supervisor.ts` | the restart bound, `restartWindowHost`, `restartServiceHost`, `windowsLinkedToService`, and the `onExit` callbacks | 110 |
| `electron/hosts/service_reports.ts` | `noteServiceReport` and its field checks | 110 |
| `electron/ports/sender.ts` | `senderWindow`, `showsAppPage` | 35 |
| `electron/ports/links.ts` | the link tables, open and close for the four links, `closeHostLinks`, `native:pane-link` | 230 |
| `electron/quit.ts` | `noteQuit`, the quit causes, `holdQuitForHosts`, `before-quit`, `will-quit`, `onBackendDied` | 110 |
| `electron/native_dialogs.ts` | the three dialog handlers | 45 |

**Layers.** `main.ts` → `quit` | `deep_links` → `windows/create` (with `recovery`) → `hosts/supervisor` → `ports/links` → `hosts/registry` | `hosts/held_requests` | `hosts/service_reports` → `daemon_process` | `ports/sender` | `windows/registry` → `trace/*` | `identity` | `paths` | `shell_path` | `log_file`. dependency-cruiser rules: nothing under `electron/` but `main.ts` imports `main.ts`; nothing under `electron/trace/` imports outside `electron/trace/`, `paths.ts` and `signals.gen.ts`.

**Checks.** Runbook chapter 8A.4: the Electron checklist review (`REVIEW-2026-12-04-electron-security-checklist.md`) is redone when `main.ts` changes, and its items cite lines that move; the review is redone against the new files after the split. `gate:host-isolation`, `gate:close-cancel`, `gate:window-trace`, `csp_holds`, `electron_security` and the lifecycle gates (F5 deep link, F6 Dock activate, F7 bad `SUBSTRATE_HOME`, F8 backend killed) cover what moves, and run after each step; the packaged smoke (runbook chapter 5, steps 9–10) runs after the step that adds `electron/paths.ts`, since only the packaged app shows a wrong `__dirname`.

### 3.4 `web/app/App.tsx` (1,364 lines) — the window component

**What it holds.** One React class component, `App`, whose state is the window's layout and every pane's picker, and whose 45 methods do nine jobs:

| Lines | Job |
|---|---|
| 77–98, 95–182 | the picker's option lists (guidance, length, tone and their defaults) and the types `AppPane`, `AppProps`, `TWEAK_PROPS`, `AppState`, `newPaneFields` |
| 184–221 | how commits map to tags: `showsBinding`, `drawnMode`, `KEY_TARGET`, `HALF_OF_LINE`, `TURN_OF_ACTIVITY` |
| 273–295, 385–397, 596–653 | panes: make, bind, close, split, and the run and delegate panes a session opens |
| 297–383, 399–594, 1124–1213 | a pane's picker, 400 lines: arming a folder, the folder dialog, the guidance, length and tone lines, the model column's rows, the workspace column's rows with their session pages, the picker's keys (`wsKey`, 90 lines), and the picker's view (`pickerView`, 90 lines) |
| 655–795 | `componentDidMount`: ten subscriptions (stores, the shell, the menu commands, the controllers' events), the shell's snapshot handler (with the `/language` open and the URL's `session`), the menu command dispatch (14 commands), the run and delegate events, the outside click, keys, gutter drag, resize |
| 801–897 | `onKey`: `KEY_ROUTED` and the 24 actions `windowKey` returns |
| 899–936, 1249–1273, 1320–1363 | the top bar: `noteCards`, `finishEdit`, its actions and `topBarView` |
| 914–930, 1215–1248 | publishing the views other areas read after each commit (`publish`, `computeViews`; the sprint 344 rule: built from the committed state, never in `render`) |
| 937–1122 | commit-time tags: the tweak sync, `notePanes` (`PANE_CLOSED`, `PANE_OPENED`, `PANE_BOUND`, `PANE_FOCUSED`), `notePaneDrawn` (`PANE_DRAWN`), `noteEditor` (`EDITOR_CLOSED`, `EDITOR_OPENED`, `EDITOR_DRAWN` and the editor's three pixel anchors), and the view toggles |
| 1275–1318 | `render` |

**Callers.** `web/reveal.ts` mounts it; no spec imports it. Its behaviour is held by the Electron gates that drive the picker, panes, keys, the top bar, the editor's open and close, and the `PANE_*`, `EDITOR_*`, `KEY_ROUTED`, `VIEW_CHANGED` and `TOP_BAR_CARD_SET` traces (`action_signals.ts` among them).

**The target.** `App` keeps its state, its lifecycle methods and `render`. The jobs become collaborators in `web/app/window/`, each a small class or a set of functions that owns its bookkeeping (`lastDrawn` moves to the pane notes, `lastEditorDrawn` to the editor notes, `langTicks`, `urlSessions` and `lastAppInputs` to the shell sync, `gut` to the gutter drag) and reads and writes the window through an `AppHost` interface (`state`, `setState`, `setPane`, `pane`, `snap`, `noteView(cause)`, `noteFocus(cause)`). State ownership does not move: the picker's fields stay on `AppPane` and in `AppState`, because the sprint 344 fix depends on every view being built from one committed state.

| Module | Holds | About |
|---|---|---|
| `web/app/App.tsx` | state, `componentDidMount` (now the subscription list), `componentDidUpdate`, `componentWillUnmount`, `render`, and the host | 300 |
| `web/app/window/types.ts` | `AppPane`, `AppProps`, `AppState`, `Armed`, `TWEAK_PROPS`, `newPaneFields` | 100 |
| `web/app/window/picker_options.ts` | the three option lists and their defaults | 35 |
| `web/app/window/picker_steps.ts` | arm, disarm, the folder dialog, enter guidance, pick guidance, length and tone, commit, bind | 130 |
| `web/app/window/picker_rows.ts` | the model column's rows and selection, the workspace column's rows and their session pages | 140 |
| `web/app/window/picker_keys.ts` | `wsKey` | 100 |
| `web/app/window/picker_view.ts` | `pickerView` | 100 |
| `web/app/window/panes.ts` | make, close, split, the run and delegate panes | 110 |
| `web/app/window/keys.ts` | `onKey` and `KEY_TARGET`, `MODIFIER_KEYS` | 115 |
| `web/app/window/commands.ts` | the menu command dispatch and ⌘O's `openKey` | 55 |
| `web/app/window/shell_sync.ts` | the shell's snapshot handler: the skip on unchanged inputs (sprint 531), the `/language` open, the URL's `session` | 60 |
| `web/app/window/pane_notes.ts` | `notePanes`, `notePaneDrawn`, `showsBinding`, `TURN_OF_ACTIVITY` | 110 |
| `web/app/window/editor_notes.ts` | `noteEditor`, `drawnMode` | 70 |
| `web/app/window/top_bar.ts` | `noteCards`, `finishEdit`, the top bar's actions, `topBarView` | 120 |
| `web/app/window/views.ts` | `publish`, and `computeViews` without the picker | 80 |
| `web/app/window/view_toggles.ts` | `toggleEditor`, `toggleMeta`, `toggleSurface` | 45 |
| `web/app/window/pane_labels.ts` | `paneTitle`, `paneDriver`, `driverLabelOf`, read by the picker rows, the top bar and the pane notes | 30 |

**Layers.** `App.tsx` → `web/app/window/*` → `web/app/derive/`, `web/app/state/`, `web/app/editor/` (the functions `App` calls today: `addSelection`, `closeFile`, `requestSave`, `routeUndo`, `splitGroup`, `foldColumn`, `toggleDock`, …) → `web/vm/`. Rule: nothing in `web/app/window/` imports `App.tsx`; nothing in `web/app/derive/` imports `web/app/window/`.

**Behaviour to hold.** The order of tags within one commit: `didUpdate` runs `notePanes`, `VIEW_CHANGED`, `noteEditor`, `publish`, `notePaneDrawn`, in that order, and the collaborators are called in it. `editorStore.subscribe`'s choice between `forceUpdate` and `flushSync` (sprint 424) stays in `App`, since it depends on `committing`, which only `componentDidUpdate` sets.

### 3.5 `web/app/editor/Centre.tsx` (1,186 lines) — the editor's code area, and the four import cycles

**What it holds.** CodeMirror extensions, a module-wide buffer registry, the actions other editor files call, and the `Centre` component (495 lines):

| Lines | Job |
|---|---|
| 46–164 | colours, `languageOf`, `highlightFor`, `THEME`, and the change marks (`Mark`, `Removed`, `marks`, `setHunks`, `hunkExtension`) |
| 166–237 | find and replace in the buffer: `findMatches`, `findMarks`, `findCount`, the scope field, `queryOf`, `caseReplacement`, and the `find` object the inspector calls |
| 239–275 | the follow marks of a session's edit in flight, `firstChange`, `normal` |
| 277–310 | `outlineOf` |
| 312–413 | tab and group actions: `openFile`, `closeFile`, `splitGroup`, `closeFocusedGroup`, `moveTab`, `TAB_TYPE`, `showMarkdown`, `tabMenu` |
| 415–436 | the `Tab` component |
| 438–608 | the buffer registry, module-wide so typing survives the centre's unmount: `BUFFERS`, `DISK`, `BASES`, `DIFFS`, `SHOWN`, `SHAS`, `WRITES`, `ENDS`, `CODECS`, the compartments, the look's themes, `MOUNTED`, `storeSession`, and the calls other files make on it (`unsavedBuffers`, `putBuffer`, `writeBuffer`, `onBufferEdit`) |
| 483–509 | the focused group's handles the menu and keys reach: `activeSave`, `activeUndo`, `historyStep`, `requestSave`, `routeUndo`, the binding hooks |
| 610–662 | save before send (`saveForSend`), registered with `setBeforeTurn` as the module loads (line 662) |
| 664–690 | the selection as a message chip (`selectionChip`, `addSelection`) |
| 692–1186 | `Centre`: refs and stores, the extensions and the update listener, `placeView` and `park`, the read effect (file and diff reads, 106 lines), the follow and settings effects, save and the conflict's choice, undo routing, find, the handle registration, the byte buffer, and the markup |

**The cycles.** The four in `.dependency-cruiser-known-violations.json` come from three exports. `links.ts` imports `openFile` from `Centre.tsx`, which imports `followLink` from `links.ts` (and `MarkdownView.tsx` sits on the same loop). `Inspector.tsx` imports `openSeq`, and `Search.tsx` imports `foldColumn`, from `EditorView.tsx`, which renders both. Moving `openFile` into `editor/tabs.ts`, and `EditorView.tsx`'s six layout actions (lines 49–178: `foldColumn`, `toggleDock`, `toggleSwap`, `toggleMetaPane`, `openSeq`, `toggleFocus`) into `editor/layout.ts`, removes all four; the known-violations file then empties, and dependency-cruiser fails on any new cycle with no exception list.

**The target.**

| Module | Holds | About |
|---|---|---|
| `web/app/editor/cm/look.ts` | `languageOf`, `highlightFor`, `THEME`, the look's themes, `matchesFor`, the compartments, `READ_ONLY`, `BYTE_TEXT` | 130 |
| `web/app/editor/cm/change_marks.ts` | the change marks and `setHunks` | 70 |
| `web/app/editor/cm/find.ts` | the find's matching, marks, counts, scope, query and case replacement, `FindSpec`, `FindChange` | 100 |
| `web/app/editor/cm/follow_marks.ts` | the follow field, `followRanges`, `firstChange` | 45 |
| `web/app/editor/cm/outline.ts` | `outlineOf` | 40 |
| `web/app/editor/buffers.ts` | the registry's maps and keys, `normal`, `lineEnd`, `codecOf`, `changeTo`, `setUnsaved`, `MOUNTED`, `storeSession`, `onBufferEdit`, `unsavedBuffers`, `putBuffer`, `writeBuffer` | 190 |
| `web/app/editor/active_group.ts` | the focused group's save, undo, find and buffer handles, `requestSave`, `routeUndo`, `setHistoryStep`, the `find` object, the binding hooks | 75 |
| `web/app/editor/tabs.ts` | `openFile`, `closeFile`, `splitGroup`, `closeFocusedGroup`, `moveTab`, `TAB_TYPE`, `showMarkdown` | 100 |
| `web/app/editor/Tab.tsx` | `Tab` and `tabMenu` | 45 |
| `web/app/editor/save_for_send.ts` | `saveForSend`, and an `installSaveBeforeSend()` that `web/reveal.ts` calls at boot in place of the import-time registration | 65 |
| `web/app/editor/selection_chip.ts` | `selectionChip`, `addSelection` | 35 |
| `web/app/editor/centre/extensions.ts` | `configured` and the update listener, as a factory over the centre's refs | 75 |
| `web/app/editor/centre/use_shown_file.ts` | `placeView`, `park` and the read effect, as a hook | 200 |
| `web/app/editor/centre/use_save.ts` | save, the conflict's choice, undo routing, as a hook | 80 |
| `web/app/editor/centre/use_find.ts` | the find's implementation and its pending query, as a hook | 80 |
| `web/app/editor/Centre.tsx` | the component: refs, stores, the settings effects, the registrations, the byte buffer, the markup | 200 |
| `web/app/editor/layout.ts` | `EditorView.tsx`'s six layout actions and `Column` | 140 |
| `web/app/editor/Follow.tsx` | `EditorView.tsx`'s `Follow` component and `foldFor` (lines 95–145) | 60 |
| `web/app/editor/EditorView.tsx` | what remains: `Rail`, `Handle`, `AnchorStrip`, `EDITOR_SIZES`, `workspaceFoot`, `EditorView`, `Groups` | 240 |

**Layers.** components (`EditorView.tsx`, `Centre.tsx`, `Tab.tsx`, `Inspector.tsx`, `Search.tsx`, `FileTree.tsx`, …) → `centre/*` hooks → actions (`layout.ts`, `tabs.ts`, `active_group.ts`, `save_for_send.ts`, `selection_chip.ts`, `links.ts`) → `buffers.ts` → `cm/*` → `web/app/state/`, `web/app/derive/`, `web/vm/`. Rules: no `.ts` file under `web/app/editor/` imports a `.tsx` file; nothing under `cm/` imports outside `cm/` but `derive/` and CodeMirror.

**Behaviour to hold.** The custom hooks are called in `Centre` in the order the code runs today (the read effect is a layout effect, sprint 473, so a kept tab's text is placed before the paint), so React's hook order and the effects' order do not change. The buffer registry stays module-wide: the centre unmounts whenever the editor closes, and the registry is what keeps unsaved typing (sprint 473). `EDITOR_FILE_SHOWN` stays queued in a microtask after placement (sprint 479, invariant S11). The editor gates (51 `harness/shakeout/editor_*.ts` files, 49 of them named in `package.json`'s scripts) are the check; `editor_open_speed` and `editor_history` cover the layout effect and the undo boundary.

### 3.6 The two host processes: `electron/window_host/main.ts` (774), `electron/window_host/requests.ts` (635), `electron/service_host/files.ts` (910), `electron/service_host/search.ts` (632)

These four are read together because their split is one decision: what the two hosts share.

**The package cycle.** `electron/window_host/main.ts` imports the type `ReadRoute` from `electron/service_host/files.ts`, and `electron/service_host/write.ts` imports `DaemonRequests` from `electron/window_host/requests.ts`. Neither host owns what the other takes. `requests.ts` is the daemon connection (Node `http` over `daemon.sock`, the lanes, deadlines, retries, the SSE parser) and both hosts use it; `ReadRoute` and the read message are the protocol of the link between the hosts, which both speak. The two port interfaces are one shape written twice: `HostPort` (`window_host/main.ts` lines 134–140) and `LinkPort` (`files.ts` lines 80–86). Moving the connection to `electron/daemon_client/` and the link protocol to `electron/host_link/protocol.ts` makes the hosts independent: each imports the shared folders and never the other.

**What each file holds.**

| File, lines | Job |
|---|---|
| `window_host/main.ts` 1–126 | a 126-line header: the host's protocol, sprint by sprint (681 streams, 687 by-path streams, 688 fetches, 692 deadlines and closes, 689 the window's link, 690 raw fetch, 691 event streams, 697 the window closing, 712–717 the moved routes) |
| `window_host/main.ts` 128–162 | port shapes, `DaemonLike`, `NO_DEADLINE_MS`, the stream open deadline |
| `window_host/main.ts` 164–253 | the moved-route tables (`MOVED_STREAMS`, `MOVED_REQUESTS`) and their matching (`movedRequest`, `movedStreamSession`) |
| `window_host/main.ts` 255–452 | `ServiceLink`, the moved stream and the moved read with their fallback to the daemon, `routedDaemon` |
| `window_host/main.ts` 461–711 | serving a link: `attachPane`, `attachWindow`, `serveLink` (fetch, stream, events, cancel, close), `cancelHeld`, `heldAtStop` |
| `window_host/main.ts` 713–774 | message checks (`fetchMessage`, `eventsMessage`, `wellFormedHeaders`), end events, the parent port's handler and boot |
| `requests.ts` 39–182 | constants, `DeadlineExceeded`, `Cancelled`, the socket path, the stream paths, the result and spec types |
| `requests.ts` 184–251 | `SseParser`, the WHATWG event-stream parser |
| `requests.ts` 253–310 | `Operation`, one request's deadline and cancel |
| `requests.ts` 312–387 | `Lane` and the pool's measurements |
| `requests.ts` 389–635 | `DaemonRequests`: `request`, `openStream`, `connect` with its retries, the stats file |
| `files.ts` 1–54 | the header: the file service's routes, sprint by sprint |
| `files.ts` 67–168, 577–687 | the watch: the walk (`takeSnapshot`), the changes, the frames, `ignoredEvent`, `Watcher` |
| `files.ts` 170–306 | the read group's whole-file read and bytes read, with the query parsing they share |
| `files.ts` 308–575 | the lines read: `Reader`, the line index (`scanLines`, `LineIndexes`), the line pieces, `readLines` |
| `files.ts` 689–910 | `FileService`: the route table to every group, the link's ops (`ping`, `watch`, `read`, `cancel`), subscribers |
| `search.ts` 61–141 | the request's arguments, from the query or the JSON body |
| `search.ts` 143–191 | the pattern: `compileQuery`, `spansOf` |
| `search.ts` 193–330 | lines, files and the search |
| `search.ts` 332–453 | the replace |
| `search.ts` 455–632 | the Worker pool (`SearchWorkers`, `runSearchJob`) |

**Callers.** Besides each other, ten harness files import these four: `fetch_json_parity.ts`, `daemon_fetch_parity.ts`, `daemon_events_parity.ts`, `request_deadlines.ts`, `search_worker_stall.ts`, `file_service_parity.ts` and `pool_lanes.ts` take `attachPane`, `attachWindow`, `ServiceLink`, `routedDaemon`, `movedRequest`, `NO_DEADLINE_MS`, `DaemonLike` and `HostPort` from `window_host/main.ts`; ten take `DaemonRequests`, `SseParser`, `Cancelled`, `daemonSocketPath` and the pool's types from `requests.ts` (`window_host_requests.ts`, `pool_table.ts` and `shakeout/lib/window_load.ts` among them); `file_service_parity.ts` and `search_worker_stall.ts` take `FileService`, `compileQuery`, `spansOf`, `SearchWorkers` and `runSearchJob`. `search_worker.ts` imports `runSearchJob`. A harness that imports `window_host/main.ts` today also runs its boot code (`if (parentPort)`, false outside Electron); after the split the harnesses import `serve_link.ts`, `routed.ts` and `service_link.ts`, and the boot stays in `main.ts`, which nothing imports.

**The target.**

| Module | Holds | About |
|---|---|---|
| `electron/daemon_client/types.ts` | the constants, `DeadlineExceeded`, `Cancelled`, `daemonSocketPath`, the stream paths, the result and spec types | 150 |
| `electron/daemon_client/sse.ts` | `SseParser`, `SseEvent` | 75 |
| `electron/daemon_client/operation.ts` | `Operation`, `reasonText` | 65 |
| `electron/daemon_client/lanes.ts` | `Lane`, `LaneStats`, `PoolStats`, `percentile`, `socketsHeld` | 85 |
| `electron/daemon_client/requests.ts` | `DaemonRequests` | 255 |
| `electron/host_link/protocol.ts` | `ReadRoute`, `ReadMessage`, the link's message shapes, the one port interface both hosts use | 60 |
| `electron/window_host/main.ts` | the parent port's handler and boot, the default connection, link and routing | 50 |
| `electron/window_host/moved_routes.ts` | the two tables and their matching | 100 |
| `electron/window_host/service_link.ts` | `ServiceLink` | 55 |
| `electron/window_host/routed.ts` | `workspaceFromManifest`, the moved stream, `answerResult`, the moved read, `routedDaemon` | 165 |
| `electron/window_host/serve_link.ts` | `attachPane`, `attachWindow`, `serveLink`, `heldAtStop`, `tellMain` | 230 |
| `electron/window_host/link_messages.ts` | the message checks, `endEvent`, `eventsEnd`, `requestTarget`, `headerPairs`, `exactBytes`, `decodeBody` | 110 |
| `electron/service_host/files.ts` | `FileService` and its options and stats | 240 |
| `electron/service_host/watch.ts` | the walk, the changes, the frames, `ignoredEvent`, `Watcher` | 220 |
| `electron/service_host/reads.ts` | `queryValues`, `wholeNumber`, `fileIn`, the encodings, `readWhole`, `readBytes` | 150 |
| `electron/service_host/lines.ts` | `Reader`, the line index, `readLines` | 275 |
| `electron/service_host/search_args.ts` | the request's arguments | 95 |
| `electron/service_host/search_pattern.ts` | `Compiled`, `compileQuery`, `spansOf` | 60 |
| `electron/service_host/search_text.ts` | `pyLines`, `readText`, `under`, `Pacer` | 50 |
| `electron/service_host/search.ts` | the search | 120 |
| `electron/service_host/replace.ts` | the replace | 130 |
| `electron/service_host/search_job.ts` | `SearchJob`, `SearchRunner`, `runSearchJob`; what `search_worker.ts` imports | 30 |
| `electron/service_host/search_workers.ts` | `SearchWorkers`, `doneOf`, `searchWorkers`; it stays in `service_host/`, since `workerEntry` finds `search_worker.js` by its own `__dirname` | 180 |

The two long headers are the protocol's history, sprint by sprint. Each file's comment card rewrites its header to state the protocol as it is: what each message carries and what the host answers. The moves then carry the shorter text to the modules that hold the code.

**Layers.** `window_host/main.ts` → `serve_link` → `routed` → `moved_routes` | `service_link` | `link_messages` → `host_link/protocol` | `daemon_client/*`. `service_host/main.ts` → `files.ts` → `watch` | `reads` | `lines` | `listing` | `git` | `search_workers` | `write` → `search_job` → `search` | `replace` → `search_args` | `search_pattern` | `search_text` → `daemon_forms` | `py_regex` | `host_link/protocol` | `daemon_client/*`. dependency-cruiser rules: nothing under `electron/window_host/` imports `electron/service_host/` and the reverse; nothing under `electron/daemon_client/` or `electron/host_link/` imports either host.

**Found while reading, carried unchanged.** `requests.ts` lines 39–43 argue for 32 sockets ("Twice 13 is 26; the next power of two is 32") above `REQUEST_SOCKET_COUNT = 16`, the value the 2026-12-05 agent-resolved decision chose; the comment is wrong, and `requests.ts`'s comment card corrects it.

**Checks.** `npm run test:file-parity` (2,999 cases), `test:search-worker-stall`, `test:pool-lanes`, `test:window-host`, `test:request-deadlines`, the fetch, daemon-fetch and daemon-events parity tests, `gate:host-isolation`, `gate:close-cancel` and `gate:daemon-events`; each runs before and after each move, with the same counts.

### 3.7 Generated files: `signals_gen.py` (965), `web/vm/signals.gen.ts` (1,141), `electron/signals.gen.ts` (1,141)

Each is the signal vocabulary (`web/vm/signals/versions/current.json`, 175 tags) written out by `scripts/gen_signals.py`: one job, written by a program, read by the compiler, never edited by a person, and checked for staleness by `tests/test_signals_generated.py`. A file of one job that no one reads gains nothing from a split, so the bound does not apply to them; the generator is the thing to keep small, and at 167 lines it is. The two TypeScript copies are byte-identical, because `electron/tsconfig.json`'s `rootDir` keeps `electron/` from importing `web/` (canonical home registry, the route-families row).

### 3.8 Tests and harness files

The same rules hold for test code: a test file tests one module or one route group, and a harness library holds one job. A test file's split also follows the code under test, so a test moves when the code it tests moves.

#### 3.8.1 `harness/file_service_parity.ts` (2,352 lines)

**What it holds.** A Node script that checks the service host's file service against the daemon, route group by route group: an 80-line header; the run's core (`check`, the parity table, the timing lines, `exitAfterFlush`, lines 106–154); the shared fixture (`COMMITTED`, `IGNORED`, `repoWorkspace`, 156–195); the answerers (the daemon over HTTP, the service host over a raw link, the window host's routing, 197–300 and 635–693); the read-case engine shared by the read, listing, diff and search groups (`ReadCase`, `routeOf`, the expected tag of each route, `checkServed`, `checkDaemons`, `runReadCase`, `openWorld`, 735–1014); and the six groups `FILE_PARITY_ONLY` already selects: watch (302–633), reads (695–1027), listing (1029–1180), diff (1182–1521), search (1523–1904, with the 9,993-pattern comparison) and write (1906–2304). `runGroups` and `main` close it (2306–2352). Three of its four Python oracles import `server`, and their imports follow each name the `server.py` split moves.

**The target.** The entry keeps its path, which `npm run test:file-parity` names, and its modules go in a folder beside it, `harness/file_service_parity/`, following the groups and the shared parts the groups use:

| Module | Holds | About |
|---|---|---|
| `file_service_parity.ts` (the entry) | the header, `runGroups`, `main`, `FILE_PARITY_ONLY` | 60 |
| `core.ts` | `check`, `hash`, the table, the timings, `exitAfterFlush`, `until` | 90 |
| `fixture.ts` | `COMMITTED`, `IGNORED`, `put`, `repoWorkspace`, `utf16`, `BOM`, `rows`, `git`, `repository` | 90 |
| `answerers.ts` | `daemonCall`, `rawOf`, `rawRead`, `sameAnswer`, `hostEnd`, `rawLink`, `newService`, `openWorld`, `session` | 180 |
| `read_cases.ts` | `ReadCase`, `Make`, `routeOf`, the expected tags, `checkServed`, `checkDaemons`, `runReadCase`, `caseReadRefusals` | 200 |
| `group_watch.ts` | the watch cases | 340 |
| `group_reads.ts` | `READ_EXTRAS`, the read cases, the line indexes, the link cases | 260 |
| `group_listing.ts` | the listing workspace, cases and odd cases | 160 |
| `group_diff.ts` | the diff workspaces, cases, the git failure cases, `PYTHON_DIFF` | 340 |
| `group_search.ts` | the search workspace and cases, the large bodies, the cancel | 280 |
| `search_patterns.ts` | `PYTHON_SEARCH`, `PYTHON_PATTERNS`, `caseSearchPatterns`, `comparePattern` | 130 |
| `group_write.ts` | the write worlds, the case runner, the failure cases | 300 |
| `write_cases.ts` | `WRITE_EXTRAS`, `writeCases` | 110 |

The run prints the same PASS lines and the same table, so its count (2,999 PASS on 2026-12-05) is the check that nothing was lost in the move.

#### 3.8.2 `tests/test_file_routes_characterization.py` (1,561 lines)

**What it holds.** Card 652's characterization of every file route as `server.py` answers it: helpers (the trace readers, the `Daemon` fixture, `_tree`, lines 60–152), then twelve sections by route: `/files` (154–261), `/file` (263–371), `PUT /file` (373–555), `/files/list` (557–579), `/files/find` (581–662), `/lines` (664–755), `/bytes` (757–817), `/diff` (819–998), `/search` (1000–1215), `/search/replace` (1217–1336), routing and guards (1338–1425), and the watch (1427–1562). It reads enum names through `server` (`server.Signal`, `server.ApiRefusedArea`, `server.FileReadEncoding`, `server.DiffReadBase`, `server.FileWrittenWritten`), which `server.py` imports from `signals_gen` today and will not after its split; the tests import them from `signals_gen`.

**The target.** One test module per route group, named as the service host's modules are, and one helper module:

| Module | Holds | About |
|---|---|---|
| `tests/_file_routes.py` | the trace readers, `Daemon`, `_session`, `_tree`, `FILES`, `SESSION`, `BAD_JSON` | 140 |
| `tests/conftest.py` (added to) | the `daemon` fixture, function scope as today | +20 |
| `tests/test_file_routes_listing.py` | `/files`, `/files/list`, `/files/find`, the unknown session, the unreadable folder | 260 |
| `tests/test_file_routes_read.py` | `/file`, `/lines`, `/bytes` | 330 |
| `tests/test_file_routes_write.py` | `PUT /file` | 190 |
| `tests/test_file_routes_diff.py` | `/diff` | 185 |
| `tests/test_file_routes_search.py` | `/search`, `/search/replace` | 340 |
| `tests/test_file_routes_guards.py` | routing, the host and origin guards, the area table | 95 |
| `tests/test_file_routes_watch.py` | the watch | 140 |

Helper modules in `tests/` take a leading underscore (`_serving.py`, `_language_stand_in.py`), and a fixture that several test modules use lives in `conftest.py`, where pytest finds it for each of them. The test count before and after the split is the same (`pytest --collect-only -q`), and each test's name is unchanged.

#### 3.8.3 `harness/shakeout/lib/window_load.ts` (1,551 lines)

**What it holds.** The load gates' shared drivers and observers, ten jobs: constants (55–68); the request tracker at the client boundary (`Network`, `Tracked`, `pendingLine`, `chromiumConnections`, 70–258, 407–418) and the page-side script it installs (`TRACKER_SCRIPT`, 120 lines of JavaScript in a string, 260–405); steps and verdicts (`Steps`, `until`, 420–456); reading and driving a window (`paneState`, `startAttach`, `splitPane`, `splitLargest`, `focusPane`, `setEditor`, the DOM reads, 458–537); what a person does in one editor (`exercise` and its parts, 539–623); the editor families and save-before-send (625–841); workspaces, sessions and streaming panes (`createSession`, `sendFromPane`, `startStreams`, `extraSession`, `quit`, 843–959); the planted hang (`plantHang`, 961–1023); the daemon relay with its stubs and waits (`watchDaemon`, one function of 236 lines, and its HTTP framing helpers, 1025–1460); and the end-of-run reports (`reportTracker`, `heldRequests`, `readsNotAtDaemon`, `writesNotAtDaemon`, `fileServiceRecords`, 1462–1551).

**Callers.** 40 gate files import it; the relay's functions are the most used (in the one-line imports a grep reads: `watchDaemon` 22, `readsNotAtDaemon` 13, `fileServiceRecords` 10, `writesNotAtDaemon` 4).

**Found while reading, carried unchanged.** `plantHang` builds its own relay when `LOAD_PLANT_HANG` is set (978–1023), a smaller copy of what `watchDaemon` does with the same variable (1225–1227, 1327); the two take the daemon's socket the same way. Folding `plantHang` into `watchDaemon` changes which relay a planted gate runs, so it is its own card after the split, run against the 21 load runs with `LOAD_PLANT_HANG=1`.

**The target.** A folder, `harness/shakeout/lib/load/`; each gate imports from the module that holds what it uses, so dependency-cruiser shows which gates use the relay:

| Module | Holds | About |
|---|---|---|
| `steps.ts` | the bounds, `sleep`, `Verdict`, `Steps`, `until` | 70 |
| `tracker.ts` | `Network`, `Tracked`, `timedOut`, `pendingLine`, `isTurnPost`, `chromiumConnections` | 230 |
| `tracker_script.ts` | `TrackRec`, `TRACKER_SCRIPT` | 135 |
| `window_drive.ts` | the pane reads and moves, the editor toggle, the DOM reads, `openTabNamed`, `sliceRead` | 100 |
| `editor_run.ts` | `Workspace`, `Ctx`, `exercise` and its parts | 100 |
| `editor_families.ts` | the families, `exerciseFamilies`, `saveBeforeSend`, `addFamilyFiles` | 230 |
| `streams.ts` | the workspaces, `sessionApi`, `createSession`, `sendFromPane`, `startStreams`, `extraSession`, `quit` | 130 |
| `relay_http.ts` | `RelayRequest`, `RelayCall`, `DaemonAnswer`, `StubReply`, `RequestMatch`, `StubSpec`, `readAnswer`, `parseHeaders`, `encodeReply`, `askDaemon` | 170 |
| `relay.ts` | `watchDaemon`, `DaemonWatch`, `plantHang`, `HangPlant`, `PLANT_NO_STUB_ENV` | 300 |
| `reports.ts` | `reportTracker`, `heldRequests`, `readsNotAtDaemon`, `writesNotAtDaemon`, `fileServiceRecords` | 100 |

`watchDaemon`'s 236 lines move whole: it is one closure over one connection's framing state, and splitting it is a design change, not a move. The canonical home registry's rows for the load drivers and for the pool measurements name `window_load.ts` and change with it.

#### 3.8.4 The load gates: `controls_load.ts` (740), `drawing_thread_free.ts` (697), `close_and_cancel.ts` (684), `signin_load.ts` (564), `fanout_and_polls.ts` (544), `four_windows_load.ts` (533)

**What each holds.** Each gate runs one scenario against the app from source. Its header states the claim; then come the scenario's steps, then a runner: the verdict lines, the exit code, the read of `INVARIANT_BROKEN` from main's trace, and in three gates a sweep that runs the gate again in a child process at larger `PANES`. The scenario is each gate's own job. The runner is one job, copied into each gate.

| Gate | Jobs, by line range |
|---|---|
| `controls_load.ts` | header 1–52; module state and the pool line 76–103; the timed-row engine (`RowSpec`, `begin`, `shownWithin`, `found`, `whyOf`, `record`, `unreached`, `row`) 105–199; window reads 201–237; set-up 239–300; the sixteen inventory rows 302–536, in two groups: the pane's picker and bar (C07, C10, C24, C26–C28, `/list`, C29, C19) and the pages and the link (D19, the Records page's C02 and C08, C04, C05, C21–C23); run 538–558; trace verdicts 560–596; runner 598–740 |
| `drawing_thread_free.ts` | header 1–55; bounds 70–99; statistics 103–113; the long record, built in a first launch, 115–173; the page sampler 175–224; the hands (typing and scrolling) 226–247; the views phase (sprint 724) 249–340; the pool by `lsof` 342–372; set-up and the phases 374–486; pool demand 488–508; the report 510–544; verdicts 546–595; `INVARIANT_BROKEN` 597–626; `measure` and `main` 628–697 |
| `close_and_cancel.ts` | header 1–77, a paragraph per part; the large record and its sizing 122–176; the window's trace 178–193; the daemon's side through the relay 195–223; occupancy and the attach that holds a request 225–270; part 3, the reload, 272–311; part 4, the window close, 313–367; part 1, the pane close, 369–422; part 2, the deadline, 424–457; the planted fault 459–482; trace checks 484–501; run 503–534; runner 536–684 |
| `signin_load.ts` | header 1–46; the stand-in CLI 87–106 and its launch 502–511; the card's page probe 108–144; the pool 146–173; the card's routes and verdict helpers 175–194; set-up 196–245; the person's actions and the timed steps 247–380; run 382–397; trace checks 399–415; runner 417–564 |
| `fanout_and_polls.ts` | header 1–42; the fan-out script 76–84; the window's timeline, a 50 ms sampler of the panes and the event tape, 86–171; the pool 173–190; poll rates 192–228; set-up 230–261; the fan-out steps (`fanOut`, `judgePanes`, `stopRun`, `stopTask`, `editorReads`) 263–392; report and runner 394–544 |
| `four_windows_load.ts` | header 1–57; the window record and module state 86–114; what the report says 116–166; opening windows 168–229; a window's boot, read from main's and the window's traces, 231–362; sessions per window 364–379; closing one window 381–413; trace 415–434; verdict 436–454; run 456–507; `main` 509–533 |

**The runner, read across the six.** These copies are the same text but for the gate's own name and values:

- `breaksOf(state)` in `controls_load.ts`, `signin_load.ts`, `fanout_and_polls.ts` and `drawing_thread_free.ts`; `close_and_cancel.ts` has the same body inline in its `judgeBreaks`.
- `judgeBreaks` that counts T4 and fails any other break with exit 2, in `controls_load.ts`, `signin_load.ts` and `close_and_cancel.ts`. `drawing_thread_free.ts` (T4 expected for pane 2, any other break exit 1) and `fanout_and_polls.ts` (T4 expected for every pane but 1) have rules of their own and keep them.
- the four-line `printVerdicts`, in `signin_load.ts`, `fanout_and_polls.ts` and `close_and_cancel.ts`. `controls_load.ts` adds the pool and row lines and `four_windows_load.ts` a streams column; both keep theirs.
- `printFailure`, in `controls_load.ts`, `signin_load.ts` and `fanout_and_polls.ts`, given the gate's `poolSum` and `countByRoute`.
- `runAt` and `smallestFailing`, in `controls_load.ts`, `signin_load.ts` and `close_and_cancel.ts`, given the gate's environment prefix (`CONTROLS_`, `SIGNIN_`, `CLOSE_`), its child timeout (20, 15 and 30 minutes) and its largest `PANES` (6, 6 and 5).
- `occupancy(label)` and `mostAtOnce`, in `signin_load.ts` and `fanout_and_polls.ts`.
- `streamPanes`, which splits the largest pane and numbers the session panes from 3, in `controls_load.ts` and `signin_load.ts`. It is not `startStreams` (`lib/window_load.ts`), which splits with `splitPane` and numbers from 1: the two lay the panes out differently and stay two functions.
- `domClick`, in `controls_load.ts` and `signin_load.ts`.

`countByRoute`, `finish`, `poolSum`, `checkEnvironment` and `drive` differ from gate to gate in their text and their rules, and stay with their gates.

**The shared code.** `harness/shakeout/lib/load/gate_runner.ts` (about 110 lines) takes `breaksOf`, `judgeBreaks`, the four-line `printVerdicts`, `printFailure`, `runAt` and `smallestFailing`. Each takes the gate's values in one `Gate` record: its label, its file, its environment prefix, `PANES`, the turn mode, `poolSum` and `countByRoute`. `lib/load/pool_log.ts` (about 40) takes `occupancy` as a `PoolLog` that holds the lines, the peak and the port, and `mostAtOnce`. `streamPanes` goes to `lib/load/streams.ts` beside `startStreams` as `streamPanesFrom(win, api, steps, sessions, firstPane, turns)`, and `domClick` to `lib/load/window_drive.ts`. A gate prints the same text before and after: each is run once before its card and once after at its smallest size, and the two logs are compared line by line with times and ids masked.

**Paths from `__dirname`.** `runAt` spawns `npx tsx __filename`; moved into `gate_runner.ts`, `__filename` would name the runner, so the `Gate` record carries the gate's own file. `REPO_ROOT` is `join(__dirname, "..", "..")` in `signin_load.ts`, where the stand-in CLI finds `tests/fixtures/fake_cli.py`; the stand-in stays in the entry, so the path holds. `close_and_cancel.ts`'s planted app moves to `lib/planted_app.ts`, which computes the root one folder further up. The `.scratch` workspace of `controls_load.ts` and every gate's `runs/packaged` folder are built in code that stays in the entry.

**A gate's module state.** Every gate keeps its run in module-level bindings that its functions read: `net`, `steps`, and `let`s such as `plant`, `port`, `peakOccupied`, `relay`, `attachedAt`, `origin` and `rigRef`. Once the functions live in several modules, the constants move to one module of the gate's folder that the others import, and the `let`s become fields of one object exported there, because a module cannot assign to a binding it imports.

**The targets.** Each gate keeps its file, which its `gate:*` script in `package.json` names, and gets a folder of the same name beside it. Inside a gate, dependencies run from the entry to the steps and parts, to the state and the readers, to `lib/load/`. A helper module under about 120 lines has a file of its own only when more than one module calls it or it breaks a cycle; otherwise it sits in the module that calls it. The sizes are at today's comment density, before the comment card.

| `controls_load` | Holds | About |
|---|---|---|
| `controls_load.ts` | header, bounds, set-up with its `.scratch` workspace, run, trace verdicts, `printVerdicts`, `countByRoute`, `poolSum`, `finish`, `drive`, `checkEnvironment`, `main` | 255 |
| `controls_load/state.ts` | the Network, the Steps, the plant, the pool line, the run's records (`rowLines`, `rowIds`, `rowClock`, `notExercised`, `occupancyLog`) | 50 |
| `controls_load/rows.ts` | the timed-row engine and the window reads | 125 |
| `controls_load/pane_rows.ts` | the rows a pane's picker and bar send | 120 |
| `controls_load/page_rows.ts` | the rows the pages and the link send | 125 |

| `drawing_thread_free` | Holds | About |
|---|---|---|
| `drawing_thread_free.ts` | header (the claim, the bounds, the exit codes, the variables), `buildRecord`, `describeRecord`, `measure`, `main` | 185 |
| `drawing_thread_free/bounds.ts` | the bounds and the variables read at start, which every module reads | 32 |
| `drawing_thread_free/measure.ts` | what is measured in the page and at the socket: `SAMPLER`, `WATCH_EDITOR`, the page reads, the statistics, `between`, `keyLatency`, `connectionsTo`, `PoolWatch`, `peakDemand` | 147 |
| `drawing_thread_free/phases.ts` | `Hands`, `setUp`, `drive`, `checkText`, `viewSwitch`, and the views phase with its sampler and `typeInBar` | 213 |
| `drawing_thread_free/verdict.ts` | `printPool`, `printReport`, `printViews`, `judge` and its parts, `judgeViews`, its own `judgeBreaks` | 115 |

| `close_and_cancel` | Holds | About |
|---|---|---|
| `close_and_cancel.ts` | header (the claim, the order of the parts, the turn modes, the exit codes), bounds, run, the planted fault's edit and launch, `byRoute`, `passLine`, `printFailure`, `finish`, `drive`, `checkEnvironment`, `sweep`, `main` | 230 |
| `close_and_cancel/rig.ts` | the gate's state (the Network, the Steps, `waiting`, the relay, `attachedAt`, origin, port), the large and the small session, and the window actions (occupancy, `seen`, `ended`, `menu`, `attachAndHold`, `openSecondWindow`, `closeWindow`) | 125 |
| `close_and_cancel/evidence.ts` | the window's trace, main's trace, the daemon's side through the relay (`daemonOpen`, `tableRow`, `daemonSawCut`) | 80 |
| `close_and_cancel/parts.ts` | the four parts: part 3's reload and part 4's close of the reloaded window, part 1's pane close and its trace checks, part 2's deadline | 205 |

| `signin_load` | Holds | About |
|---|---|---|
| `signin_load.ts` | header, bounds, the stand-in CLI and its launch, set-up, run, trace checks, `countByRoute`, `poolSum`, `finish`, `drive`, `checkEnvironment`, `main` | 240 |
| `signin_load/card.ts` | the gate's state (the Network, the Steps, the plant, the PoolLog), the card's page probe and `pickCli`, the card's routes and verdict helpers, `openCard`, `firstFrame`, `typeKeys`, `pressEnter`, `cancelCard` | 205 |

| `fanout_and_polls` | Holds | About |
|---|---|---|
| `fanout_and_polls.ts` | header, bounds, the fan-out script, set-up, `capacity`, run, `guarded`, trace, its own `judgeBreaks`, `countByRoute`, `poolSum`, `finish`, `main` | 225 |
| `fanout_and_polls/state.ts` | the Network, the Steps, the plant, the PoolLog, `rigRef`; both modules below read it | 15 |
| `fanout_and_polls/timeline.ts` | what the window did: `sample`, `Timeline`, `pollRates`, `allPollRequests` | 124 |
| `fanout_and_polls/fan_steps.ts` | `fanOut`, `judgePanes`, `stopRun`, `stopTask`, `editorReads` | 130 |

| `four_windows_load` | Holds | About |
|---|---|---|
| `four_windows_load.ts` | header but its paragraph on reading requests, bounds, run, `main` | 150 |
| `four_windows_load/state.ts` | `Win`, the Network, the Steps, the windows, the owners, origin and port, and `streamLine`, `whose` and `pendingNames`, which the Steps is built with | 65 |
| `four_windows_load/windows.ts` | main's trace (`tracesDir`, `wallsOf`, `openedRecords`, `bootedWalls`), opening windows (`watchWindow`, `onWindow`, `ready`, `openWindow`, `createSessions`, `workspaceOf`) and closing one (`watchCounts`, `closeOne`) | 150 |
| `four_windows_load/boot.ts` | the loaders' readings, `readBoot`, `measureBoot`, `bootMissMessage`, `bootNew`, `reload` | 102 |
| `four_windows_load/report.ts` | `printVerdicts`, `printQueueTimes`, `printTrace`, `verdict`, and the paragraph on reading requests | 75 |

In `four_windows_load`, `streamLine` and `pendingNames` sit in `state.ts` because `new Steps(streamLine, pendingNames)` is built there; in `report.ts` they would make `state.ts` and `report.ts` import each other. The trace readers sit in `windows.ts` because `openWindow` reads main's trace and `boot.ts`, which calls `openWindow`, reads it too.

**One copy across two gates.** `prose` and its word list in `close_and_cancel.ts` give the same text as `prose` in `language_load.ts`: the same xorshift draws in the same order, the same list, the same slice. `language_load.ts` exports nothing and runs itself on import, which is why `close_and_cancel.ts`'s header says the sizing "is written again here". Both import one `lib/load/prose.ts`. Before the move the card checks that the two give the same string for seeds 1,000 to 1,003 and 50,000 at 250,000 characters.

**Found while reading, carried unchanged.** In `fanout_and_polls.ts` `main`, a `run` that throws before any step has missed (the session creation in `setUp` refused, say) prints "FAIL (no verdict)" and pushes no verdict, so `finish` finds nothing missed, prints "ok" and returns 0. `controls_load.ts`, `signin_load.ts` and `close_and_cancel.ts` push "the run reached its end" in the same catch. The split keeps the behaviour; the card after it adds the verdict and plants a throw in `setUp` to show the exit is no longer 0.

#### 3.8.5 Three more gates: `health_nav_characterization.ts` (602), `connection_baselines.ts` (560), `window_host_isolation.ts` (528)

**`health_nav_characterization.ts`.** Three parts, each against its own launch. Part 1, the health probe, runs twice against a fake daemon the gate writes (a `uv` first on `PATH` and a `SHELL` that reports that `PATH`): `healthOnlyOn200` and `healthNeverUp`. Parts 2 and 3, the navigation filter and the CSP, run in one launch of the real app (`realApp`), whose steps run in order and stop at the first that fails. Jobs: header 1–57, a paragraph per part; `Finding` and the main-trace readers 80–95; the planted copy of `main.js` 97–116; launch and quit helpers 118–135; the other origin's server 137–155; the fake daemon 157–209; part 1's two runs and their findings 211–342; the real app's context and daemon step, part 3 (`WANT_POLICY`, `probeOtherOrigin`, `cspStep`) and part 2 (`armMain`, the links, `externalLinksStep`, `windowOpenStep`, `ownOriginStep`, `fileLocationStep`, `blockedFindings`) 344–571; `selectedParts`, `report` and `main` 573–602.

| `health_nav_characterization` | Holds | About |
|---|---|---|
| `health_nav_characterization.ts` | header (the claim, the plants, the tags read), `PLANT`, the real app's launch and steps in order (`daemonStep`, `runSteps`, `realApp`), `selectedParts`, `report`, `main` | 120 |
| `health_nav_characterization/common.ts` | `PAGE_PATH`, `Finding`, `failed`, `Step`, `mainRecords`, `recordsOf`, `launchOptions`, `closing`, `shutDown`, and the real app's `Ctx`, `Link` and `Other` | 55 |
| `health_nav_characterization/health.ts` | part 1: the fake daemon, both runs and their findings, with part 1's paragraph | 213 |
| `health_nav_characterization/navigation.ts` | part 2: `armMain`, `mainState`, the links and their steps, `blockedFindings`, with part 2's paragraph | 150 |
| `health_nav_characterization/csp.ts` | part 3: `otherOrigin`, `WANT_POLICY`, `probeOtherOrigin`, `cspStep`, with part 3's paragraph | 85 |

`Ctx`, `Link` and `Other` sit in `common.ts` because `navigation.ts` and `csp.ts` take a `Ctx` and the entry builds one.

**`connection_baselines.ts`.** One script in two roles. Run with no argument it is the driver: it runs each measurement `RUNS` times as a child of itself (`--one quit|w1build|w1open`, spawned with its own `__filename`) and prints the median and p90 of each. Run with `--one` it is one measurement, which prints one `RESULT` line. Jobs: header 1–30; statistics 58–66; the boot's trace files 68–89, 299–312 and 365–375; main's CPU from `ps` 91–117; the busy page (`adopt`, `openWindows`, `makeSessions`) 119–155; `mainLoad`, which rebuilds the cost of `readServerRecords` from outside, 157–204; `quitRun` 206–258; the W1 record, built once, 260–297; following and reading an open (`RowWatch`, `PAGE_STATE`, `openEvidence`, `openAndWatch`, `w1Open`) 314–468; the driver and its reports 470–547; `main` 549–560.

| `connection_baselines` | Holds | About |
|---|---|---|
| `connection_baselines.ts` | header, the variables, `child`, `describeMachine`, `driver`, the statistics and the reports (`median`, `p90`, `round`, `stat`, `reportQuit`, `reportOpen`), `main` | 153 |
| `connection_baselines/traces.ts` | `latestBoot`, `stampedRecords`, `newLines`, `countTags` | 52 |
| `connection_baselines/quit_run.ts` | the busy page, main's own load read from outside (`cpuSeconds`, `CpuSampler`, `mainLoad`), `QuitResult`, `quitRun` | 182 |
| `connection_baselines/w1_open.ts` | the W1 record, built once (`w1Build`) and opened (`OpenResult`, `RowWatch`, `workingSetKb`, `PAGE_STATE`, `pageState`, `openEvidence`, `openAndWatch`, `w1Open`) | 195 |

`child` stays in the entry because it spawns `__filename` with `--one`; anywhere else it would spawn the wrong file. `w1Build` and `drawing_thread_free.ts`'s `buildRecord` wait for the build turn to park with the same loop (a GET of the session every 2 s until `parked` or `ended`, for at most 300 s). The loop moves to `lib/long_session.ts`, which both already import for `writeSessionFile` and `buildToolScript`, as `waitParked(origin, sessionId)`. The rest of the two functions differs (`buildRecord` launches with `plantsBreaks` and posts through `sessionApi`), and they stay two.

**`window_host_isolation.ts`.** Jobs: header 1–45; bounds 61–81; trace records 83–114; the kills and the pid of the host to kill 116–134; the planted copy of `main.js` 136–167; the windows, their page probes and the editor load 169–240; reading the samples 242–266; one kill and what must recover from it 268–323; the findings over main's and the windows' traces 325–462; `run` 464–492; `report` 494–506; `main` 508–528.

| `window_host_isolation` | Holds | About |
|---|---|---|
| `window_host_isolation.ts` | header (the claim, the order, the plant, the turn modes), `KILLS`, the plant's edit (`RESTART_SITE`, `KILL_ALL`), `run`, `report`, `main` | 135 |
| `window_host_isolation/common.ts` | the bounds, `PANES`, `TURNS`, `PLANT`, and the trace readers (`Rec`, `traceDir`, `readRecs`, `at`, `named`) that `kill.ts` and `findings.ts` both use | 45 |
| `window_host_isolation/windows.ts` | `Win`, `Sample`, `Pong`, `PROBES`, `drain`, `pongs`, `bringUpWindow`, `newWindow`, `editorLoad` | 95 |
| `window_host_isolation/kill.ts` | `Kill`, `hostPid`, `longestGap`, `recovery`, `window1Back`, `servicePortsBack`, `cadenceVerdicts`, `kill` | 105 |
| `window_host_isolation/findings.ts` | `seqRun` and the findings through `traceFindings`, with the header's paragraph on what is asserted | 160 |

**One copy in three gates: the planted app.** `close_and_cancel.ts`, `health_nav_characterization.ts` and `window_host_isolation.ts` each build the same folder for a planted fault: a scratch `substrate-ui/` with a copy of `dist-main/` and of `package.json`, a symlink to every other entry of the repository except the same eight (`dist-main`, `package.json`, `.git`, `runs`, `dist-electron`, `dist-electron-next`, `coverage`, `reports`), and `substrate` linked beside it. Only the edit differs: the file (`main.js`, or `window_host/main.js` in `close_and_cancel.ts`), the pattern, and how "exactly once" is counted. `harness/shakeout/lib/planted_app.ts` builds the folder as `plantedApp(prefix, file, edit)`, where `edit` maps the file's text to the planted text and throws when its edit point is not there exactly once. Each gate keeps its own `edit`, and the `SHAKEOUT_APP` refusal stays in the two gates that make it. From `lib/`, the repository root is one folder further up than from the gates. Each gate's plant is run before and after the move (`CLOSE_PLANT=abort`, `NAV_PLANT=is-external`, `NAV_PLANT=health`, `HOST_PLANT=restart-all`), and each must still fail as its header says.

**The plants' edit points move with the code.** Each plant edits text in a compiled file: `health_nav_characterization.ts` edits `const isExternal = (url) => {` and `if (res.statusCode === 200)` in `dist-main/main.js`, `window_host_isolation.ts` edits `restartWindowHost(win, panes, hadWindowLink);` there, and `close_and_cancel.ts` edits `held.abort.abort(` and `stream.handle?.cancel(why);` in `dist-main/window_host/main.js`. The `electron/main.ts` chain moves the first three into `windows/create.ts`, `daemon_process.ts` and `hosts/supervisor.ts`, and the hosts' chain moves the last two into `serve_link.ts`. A moved edit point leaves its plant failing with "not in dist-main/main.js exactly once" instead of planting the fault. So the card that moves each one changes the plant's file path in the same commit, and runs that plant, which must still fail its gate.

#### 3.8.6 `harness/daemon_events_parity.ts` (587)

**What it holds.** A Node script that checks the `WindowEventSource` `daemonEvents` returns in the shell against real `EventSource`s: undici's for every scenario, Chrome's for the two where undici departs from the standard. Jobs: header 1–34; the check count and display 47–57; the window's side, a fake `window` and `location` set on `globalThis` as the script loads, and `hostEnd`, 59–89; the stub, one handler that serves 21 scripted routes on TCP and on a Unix socket and counts each client's connections, 91–249; the observation (`observe`, `runOne`, `runChrome`, `differences`, `referenceRun`, `same`) 251–358; the scenarios against the reference (`eventShapes`, `idsAndRetries`, `failsForGood`, `closing`, `sizes`) and `surface` 360–459; what only the host does (`hostScenarios`, `recording`, `beforeThePort`) 461–553; `startChrome` and `main` 555–587.

**The target.** The entry keeps its path, which `npm run test:daemon-events-parity` names, and its modules go in a folder beside it.

| Module | Holds | About |
|---|---|---|
| `daemon_events_parity.ts` | header (what is compared with what, the exit codes), `startChrome`, `main` | 60 |
| `daemon_events_parity/fake_window.ts` | the fake `window` and `location`, `PAGE`, `deliver`, `hostEnd` | 35 |
| `daemon_events_parity/checks.ts` | `check` and the failure count, `show`, `dataOf`, which the three modules below use | 20 |
| `daemon_events_parity/stub.ts` | `Conn`, `Route`, `Seen`, `seenOf`, the 21 scripted routes, `stubHandler`, `startStub`, with the header's list of what the routes cover | 177 |
| `daemon_events_parity/observe.ts` | `observe`, `runOne`, `runChrome`, `differences`, `referenceRun`, `same` | 115 |
| `daemon_events_parity/scenarios.ts` | the scenarios against the reference and `surface`, with the paragraph on where undici departs | 112 |
| `daemon_events_parity/host_scenarios.ts` | `hostScenarios`, `recording`, `beforeThePort`, with the paragraph on what only the host does | 100 |

**Load order.** `web/vm/daemon` must load after the fake `window` and `location` exist (the script's own comment at line 567: "`window` and `location` exist before the module loads, as in the page"), which is why `main` and `surface` import it dynamically. After the split the globals are set in `fake_window.ts`, a static import of the entry and of `host_scenarios.ts`, so they exist before `main` runs; `web/vm/daemon` stays a dynamic import in both places. The electron modules the script imports read neither global. The failure count, a module `let` that `check` raises and `main` reads, becomes a field, as in the gates' state.

**Check.** `npm run test:daemon-events-parity` prints the same PASS lines, in the same order, before and after.

#### 3.8.7 `tests/test_reread_endpoints_characterization.py` (664)

**What it holds.** Card 654's characterization of the four re-read routes, `/tasks`, `/runs`, `/children` and `/language`: a docstring (3–29); helpers (the trace reads, `_wait_for`, `_frames`, `_of_kind`, 59–89); the busy session, a module-scoped fixture that runs two turns of a scripted session with three background commands, two delegate children and a build (92–168); then by route: `/tasks` (171–258, two tests), `/runs` (261–360, three), `/children` (363–403, two) and `/language` (406–664, four). Four tests use `busy`. One `/runs` test monkeypatches `server._sessions_base` and `server._cli_command` and calls `server._start_build`; those names move in the `server.py` cards, and the test's targets move with them in the same commits. The tests read `server.Signal` and `server.ApiRefusedArea`, which they take from `signals_gen` after the split, as the file-route tests do.

**The target.** Two test modules, by what answers the route: the three routes that answer from the daemon's tables, which stage 7 replaces with folds over the same frames, and the route that answers the kernel's language view. Helper modules in `tests/` take a leading underscore (`_serving.py`, `_language_stand_in.py`).

| Module | Holds | About |
|---|---|---|
| `tests/_reread.py` | `TRACE`, `_wait_for`, `_mark`, `_refusals`, `_frames`, `_of_kind` | 45 |
| `tests/conftest.py` (added to) | `SCRIPT`, `Busy`, the `busy` fixture, module scope | +80 |
| `tests/test_reread_tables_characterization.py` | the docstring's paragraphs on the tables, `_SLEEPS`, `/tasks`, `/runs`, `/children` | 270 |
| `tests/test_reread_language_characterization.py` | the docstring's paragraph on the language view, `WATCHED`, `/language` | 285 |

`busy` moves to `conftest.py`, where pytest finds a fixture for every test module (pytest docs, "conftest.py: sharing fixtures across multiple files"). It keeps its module scope, so each of the two modules builds the busy session once: twice in a full run, where it is built once today. A session-scoped fixture would build it once and keep its `sleep 600` command running through every later test until the run ends, which is the larger change. The test count is the same before and after, and each test keeps its name.

#### 3.8.8 Files over the bound that are not split

`harness/fixtures/code/tools.py` (939) and `harness/fixtures/code/models.py` (804) are inputs, not code under test: copies of real source files that `editor_two_panes.ts`, `editor_markdown_links.ts`, `editor_selection_matches.ts`, `editor_colours_seen.ts` and `lib/multipane.ts` open in the editor as a person's code. A change to them changes what those gates test, so they are read as given. `_deprecated/` holds archived code kept for the audit trail; `ruff.toml`'s `extend-exclude` names it, and nothing builds, ships or tests it.

## 4. Order of work

**The card.** Each batch is a sprint card in `process/sprints/2026-12-07-modular-refactor/`, numbered from 1, executed by a Sonnet builder that reads only the kit's `AGENTS.md` and the card, and graded by the Supervisor. A card holds one move per commit: one job leaves its file for a new module, and in the same commit the callers' imports, the tests that patch or import the moved names, the baseline entries, the canonical home rows and the tool lists follow it. The builder pushes each commit as it makes it. A move whose updates reach past the old file and the new module is wider than hard rule 6's two files (`AGENTS.md`), and this project logs such mechanical work as a bypass: batch M0 of the connection refactor is the 2026-12-05 row of `WORKING_AGREEMENT.md`'s hand-author log. Each such sprint adds a row there when it closes, naming the files the update reached and the checks that graded it.

**The comment card.** Every file's first card rewrites its comments (rule 9) and changes no code. A large file's comment card is several commits, one per region of the file.

**Within a file, bottom up.** After the comment card, the lowest layer moves first, so a new module imports only modules already moved and never the file it left, and the file shrinks toward its entry.

**The code before its tests.** In each area the product code moves first, while the characterization tests and parity harnesses that check it change only by the import lines the move forces: they are the reference each move is checked against. An area's tests and harness split after its code has moved, and a check is never split in the card that moves the code it checks.

**The chains.** Seven, by area. A chain's cards run in order; chains depend on each other only where named below.

1. **`server.py`.** The comment card, then the package step: an empty `daemon/__init__.py`, `daemon/**` in `electron-builder.config.js`'s `asarUnpack` and `files`, `mypy server.py daemon` in `build`, the folder in `check_complexity.py`, `check_dead_code.py`, `.jscpd.json`, `setup.cfg` and the `status-literals` hook, the import-linter contract in `.importlinter` run beside `ruff` in the hook and in CI, and `_fault_where` widened from `server.py` to `server.py` and `daemon/`. Then `trace`, `paths`, `record_io`, `text_forms`, `waits`; then the `workspace`, `drivers`, `sessions` and `runs` domain modules; then `exchange` and the route modules, one route family per card, each in its two commits; then `handler`, `app_state`, `listeners`, `process`. Then `tests/test_file_routes_characterization.py`, then `tests/test_reread_endpoints_characterization.py`. The packaged build and smoke run after the package step and at the chain's end.
2. **The two hosts.** `electron/daemon_client/` and `electron/host_link/protocol.ts` first, with the dependency-cruiser rules that the hosts never import each other and the shared folders import neither; this ends the hosts' mutual dependency. Then the window host's modules; then the service host's, `files.ts` before `search.ts`. Then `harness/file_service_parity.ts` and `harness/daemon_events_parity.ts`.
3. **`electron/main.ts`.** `electron/paths.ts` first, with the packaged smoke after it, since only the packaged app shows a wrong `__dirname`. Then `identity`, `shell_path`, `log_file` and `trace/*`; then `daemon_process`, `ports/sender` and `windows/registry`; then `hosts/registry`, `hosts/held_requests` and `hosts/service_reports`; then `ports/links`, `hosts/supervisor`, `windows/create` with `recovery`; then `quit`, `deep_links` and `native_dialogs`. The `install…()` calls stay in today's order in `main.ts`. The Electron checklist review is redone against the new files at the chain's end.
4. **`web/vm/session_controller.ts`.** `host.ts` and its interfaces, `empty_snapshot`, `kind_disposition`, `model_error` and `wire` first; then the row folds (`rows`, `rows_turn`, `rows_tool`, `rows_notice`); then `stream_fold`, with the cost specs and `gate:drawing-free` at three record sizes run before and after it; then the collaborators (`catalog_reads`, `session_work`, `language`, `turns`, `attach`, `picks`, `settings`, `slash`, `studio`), one per card.
5. **`web/app/App.tsx`.** `types.ts` and the `AppHost` interface first; then the pure helpers (`picker_options`, `picker_rows`, `pane_labels`); then each collaborator, one per card; `picker_view` last.
6. **The editor.** The two moves that end the cycles first: `openFile` into `editor/tabs.ts`, and `EditorView.tsx`'s six layout actions into `editor/layout.ts`. Each empties entries from `.dependency-cruiser-known-violations.json`, and once both land the file is empty and any new cycle fails `npm run cycles`. Then `cm/*`, `buffers.ts`, the actions (`active_group.ts`, `save_for_send.ts`, `selection_chip.ts`), the `centre/*` hooks, and last `Tab.tsx`, `Follow.tsx`, `Centre.tsx` and `EditorView.tsx` at their target size.
7. **The shakeout harness.** `lib/window_load.ts` into `lib/load/` first; 40 gates' imports change with it. Then the shared code the gates copy, one module per card, each card switching every gate that holds the copy: `lib/load/gate_runner.ts`, `lib/load/pool_log.ts`, `lib/load/prose.ts`, `lib/planted_app.ts`, and `waitParked` in `lib/long_session.ts`. Then each gate's folder, one gate per card.

**Where chains meet.**
- Chain 2 moves `DaemonRequests`, which `lib/window_load.ts` imports, and chain 7 splits `lib/window_load.ts`; the second to land carries the import line.
- Chain 1's moves rename the private functions that the Python inside `harness/file_service_parity.ts` imports (`_workspace_hunks`, `_workspace_diff`, `_workspace_search`, `_workspace_replace`, `_search_regex`, `SearchQueryError`, `_u16`, and the patched `server.subprocess.run`). Those strings change in the chain 1 card that moves the names, wherever chain 2 has put the strings by then.
- Chains 5 and 6 both change `App.tsx`'s import of `foldColumn` and `toggleDock`; the second to land carries it.
- A gate is never split while it is the check for another chain's move. `gate:drawing-free` checks chain 4's `stream_fold` move, `gate:host-isolation` and `gate:close-cancel` check chains 2 and 3, and `gate:health-nav` checks chain 3: each gate's split waits until the moves it checks have passed it.

**After the chains: the defects found while reading.** Each is its own card after the move that carries it, because a fix changes behaviour and a move must not. Each is a `deferred` entry on the BLACKBOARD, dated 2026-12-07:
- `web/vm/session_controller.ts`: `validateSpec` and `buildSpec` post to `/api/validate` and `/api/build`, which no daemon route serves; the attach reset leaves `backgroundTasks` from the pane's previous session.
- `harness/shakeout/lib/window_load.ts`: `plantHang` builds a second relay beside `watchDaemon`'s; folding them is checked against the 21 load runs with `LOAD_PLANT_HANG=1`.
- `harness/shakeout/fanout_and_polls.ts`: a run that throws before any step misses exits 0.

## 5. How each card is checked

**Before the card.** Run the checks that cover the code being moved, which each file's part of this plan names, and keep their counts and logs: the pytest count (`pytest --collect-only -q`) and result, `test:file-parity`'s PASS count, each named gate's exit code and log.

**After the card.** The same commands, and:
- the same counts, the same test names and the same exit codes. A card's gates are the ones that drive the code it moves, run alone; each exits 0 with its pass line. A check that fails on `main` today fails the same way after, with the same message: the runbook lists two such (the packaged smoke's failing runs on one bundle, and the client-spec coverage under Node 25), and a move does not fix them.
- the diff is a move. `git diff --color-moved=dimmed-zebra --color-moved-ws=allow-indentation-change` shows moved blocks apart from changed lines (git-diff's documentation: "Moved lines of code are colored differently"). Every line it shows as changed outside a moved block is read: import lines and a new module's header. Any other change is a finding. A route's first commit, the method made a function in place, changes only its signature and `self` to `h`.
- a comment card changes no code. For each Python file, the AST with its docstrings removed is identical before and after; for each TypeScript file, `ts.transpileModule` with `removeComments: true` emits the same output before and after. Both checks were tried on samples: a change to comments passes them, and a change to one line of code fails them.
- every new file is under 500 lines, and the old file lost the lines that moved.
- the static checks pass (runbook chapter 8A.1): `npm run build` (the three `tsc` projects, mypy, eslint against its suppressions, vite), `npm run cycles` with the area's new rules, `ruff check` and `ruff format --check`, the complexity and dead-code checks with no baseline total risen, `npm run dup` under its threshold, and, from the `server.py` package step on, the import-linter contract. `ruff.toml`'s `target-version = "py312"` rejects syntax newer than Python 3.12 in `daemon/` as in `server.py` (a 3.14-only `except ValueError, TypeError:` fails it).
- the canonical home registry's rows for the moved names point at the new module.

**CI.** Each card is committed and pushed when it closes, and the next card starts from a green CI run on the branch `modular-refactor`.

**At a chain's end.** The full list once, as the runbook gives it: `npm test` (`test:py`, `test:unit`, `vm_smoke`, one `shakeout` run, `gates:electron`), the load gates that check the chain's code, and for chains 1, 2 and 3, whose code the bundle runs, the packaged build and the gates against it (runbook chapter 5, steps 9–16; step 9 runs steps 4 and 8 first). A run that does not reach its end is not a pass.
