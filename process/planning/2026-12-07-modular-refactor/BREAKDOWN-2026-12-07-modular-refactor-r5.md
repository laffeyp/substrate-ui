# Modular refactor: the batches, round 5

*2026-12-08, round 5. Supersedes `superseded/BREAKDOWN-2026-12-07-modular-refactor-r4.md`. Executes `PLAN-2026-12-07-modular-refactor-r4.md`, which says what moves where and why. Moves, splits, renames and comment rewrites run as mechanical batches, as the connection refactor's did (`BREAKDOWN-2026-12-06-sprint-plan-r4.md`: "only logic work gets a card").*

**Changes from round 4.** A6 and A8 run the gates that press on the code they move, as every batch does, not the full `gates:electron`: the full list runs once, at the chain's end (the Architect's direction of 2026-12-08, "we need to do targeted stuff"). A7 opens with one rename: the `Exchange` methods the route functions call lose their underscore, since from then on functions in other modules call them. Sprint 11 is A6.

**Changes from round 3.** The language flight (`_LanguageFlight`, `_LanguageFlights`, `LANGUAGE_WAIT_S`, `_empty_language_view`, `_record_bytes`) moves in A7 with the language route, the only code that uses it, not in A5: moved alone, four of its names would lose their underscore and take it back when the route joined them. `App`'s `language_flights` field makes `_LanguageFlights` the one name that crosses a module. A5's sprint 10 moves continuation and attachments.

**Changes from round 2**, by the Architect's direction of 2026-12-08: a batch runs the gates that drive the code it moves (`gates` below), not the full `gates:electron`, which runs at a chain's end. Batch A5 runs as three sprints, each no larger than sprint 7, which moved 955 lines in five modules: `daemon/runs/`, then `daemon/sessions/` in two.

**Changes from round 1**, by the Architect's direction of 2026-12-07: each batch is a sprint card, numbered from 1 in `process/sprints/2026-12-07-modular-refactor/`; a chain's moves are followed by a rename of the moved modules' interface names; builders push each commit and write no comments; the four defects take the next numbers when their batches close, in place of 725 to 728.

**Sprints so far.** 1: batch 0. 2: A0. 3: A1. 4: A2. 5: A3. 6: the renames of A2 and A3's modules. 7: A4 with its renames. 8: A5's `daemon/runs/`. 9 and 10: A5's `daemon/sessions/` (9: lifecycle, build, catalog, workspaces; 10: continuation, attachments). 11: A6. Each later batch takes the next number; a batch that moves modules ends with their renames.

## How a batch runs

1. Run the batch's checks and keep their counts and logs in `runs/refactor/<batch>/before/`.
2. Make the commits. A commit either rewrites comments and changes no code, or makes one move and carries the move's callers, tests, baseline entries, canonical home rows and tool lists. A route moves in two commits: the method becomes a module-level function in place, then the function moves unchanged.
3. After each commit, run the static checks and the batch's targeted checks. After the last commit, run every check the batch names and compare each with its log in `before/`: same counts, same test names, same exit codes, and each gate the sprint card names exits 0 with its pass line.
4. The builder pushes each commit as it makes it. The batch is done when CI is green on its last commit and `WORKING_AGREEMENT.md`'s hand-author log has the batch's row: the files the updates reached, and the checks with their results.

## The checks

| Name | Commands |
|---|---|
| static | `npm run build` (the three `tsc` projects, mypy, eslint, vite); `uv run --project ../substrate ruff check .`; `uv run --project ../substrate ruff format --check .`; `uv run --project ../substrate python scripts/check_complexity.py`; `uv run --project ../substrate python scripts/check_dead_code.py`; `npm run cycles`; `npm run dup`; from batch A1 on, `uv run --project ../substrate lint-imports` |
| comments | `uv run --project ../substrate python scripts/check_code_unchanged.py <base>`, written in batch 0 |
| py | `npm run test:py` |
| unit | `npm run test:unit`; `npx tsx harness/vm_smoke.ts` |
| hosts | `npm run test:file-parity` (2,999 PASS); `test:fetch-parity`; `test:daemon-fetch-parity`; `test:daemon-events-parity`; `test:window-host`; `test:pool-lanes`; `test:request-deadlines`; `test:search-worker-stall` |
| gates | the gates a sprint card names, the ones that drive the code it moves, each run alone (`npx tsx harness/shakeout/<gate>.ts`, `npm run gate:<name>`) |
| electron | `npm run gates:electron`, which runs the editor gates, the lifecycle gates, `csp_holds` and `electron_security` among the rest |
| packaged | runbook chapter 5, steps 9–16 (step 9 runs steps 4 and 8 first) |

## The order

Batch 0, then the chains in this order; chains A to G are the plan's chains 1 to 7. Each chain runs its batches in the order listed.

1. **`server.py` (A).** The largest file, and Python: no TypeScript chain touches it. Its test files split at its end.
2. **`web/vm/session_controller.ts` (D).**
3. **The editor (F)** before **`web/app/App.tsx` (E)**, because `App.tsx` calls the layout actions the editor's first move relocates.
4. **`electron/main.ts` (C)**, then **the two hosts (B)**.
5. **The shakeout harness (G)** last. Its gates check the other chains: `gate:drawing-free` checks D3, `gate:health-nav` checks C, and `gate:host-isolation` and `gate:close-cancel` check B and C. A gate splits only after the moves it checks have passed it.

## Batch 0

| Batch | Commits | Checks |
|---|---|---|
| 0 | `scripts/check_code_unchanged.py <base>`: for each `.py` file changed since `<base>`, the AST with docstrings removed must equal the base's; for each `.ts` and `.tsx` file, `ts.transpileModule` with `removeComments: true` must emit the same output as the base's. Exit 1 names each file whose code changed. Proved on one planted comment change (exit 0) and one planted code change (exit 1). | static |

## A. `server.py`

| Batch | Commits | Checks |
|---|---|---|
| A0 | Comments, one commit per region: lines 1–920 (listeners, the language flight, `App`, record tails, responders, session ending, the trace); 923–2217; 2220–3344; 3347–4426; 4429–7371 (`Handler`); 7374–7720 (`main`). | comments, py |
| A1 | The package: `daemon/__init__.py`; `daemon/**` in `electron-builder.config.js` `asarUnpack` and `files`; `mypy server.py daemon` in `package.json` `build`; `daemon/` in `scripts/check_complexity.py`, `scripts/check_dead_code.py`, `.jscpd.json`, `setup.cfg` and the `status-literals` hook; `.importlinter` with the layers contract over `daemon`, run in `.pre-commit-config.yaml` and `.github/workflows/ci.yml`; `_fault_where` widened to `server.py` and every file under `daemon/`. A planted upward import must fail `lint-imports`, then is removed. | static, py, packaged |
| A2 | The leaves, one commit each: `daemon/trace.py`, `paths.py`, `record_io.py`, `text_forms.py`, `waits.py`. The patches of `_runs_dir`, `_sessions_base`, `_readable_within` and `TRACE.emit` move to the new modules. | static, py |
| A3 | `daemon/workspace/`: `target.py`, `listing.py`, `git.py`, `search.py`, `read.py`. The Python in `harness/file_service_parity.ts` (`PYTHON_DIFF`, `PYTHON_SEARCH`, `PYTHON_PATTERNS`) imports from `daemon.workspace.git` and `.search`, and patches `subprocess.run` there; tests read `line_index_scans` through `daemon.workspace.read`. | static, py, `FILE_PARITY_ONLY=diff npm run test:file-parity`, `FILE_PARITY_ONLY=search npm run test:file-parity` |
| A4 | `daemon/drivers/`: `resolver.py`, `cli_adapters.py`, `cli_versions.py`, `roster.py`, `login.py`. The patches of `_daemon_driver_resolver`, `_model_class`, `_model_supports_thinking`, `_cli_command`, `_probe_cli_versions` and `_CLI_PTY_LINGER_S` move. | static, py |
| A5 | sprints 8 to 10. `daemon/sessions/`: `lifecycle.py`, `build.py`, `catalog.py`, `workspaces.py`, `continuation.py`, `attachments.py`. `daemon/runs/`: `applications.py`, `records.py`. | static, py, gates |
| A6 | `daemon/exchange.py`: `Handler`'s plumbing as `Exchange`, with the `app` property; `Handler(Exchange)` stays in `server.py`. `_host_ok` tests `socketserver.UnixStreamServer`. | static, py, gates |
| A7 | The routes. First, one commit renames the `Exchange` methods the routes call, without the underscore. Then one family per push, each in its two commits: workspace read (with the watch), search, write; drivers; sessions open, edit, catalog, turn, end, work, events, language (into `language.py`, with the language flight), agent; runs topology, records (with the assay reads). Each `do_*` keeps its own 404 and `except` boundary; the route tables keep today's order. | static, py, unit; `test:file-parity` after the three workspace families |
| A8 | `daemon/handler.py`, `daemon/app_state.py`, `daemon/listeners.py`, `daemon/process.py`; `server.py` holds `main`. | static, py, gates, packaged |
| A9 | `tests/test_file_routes_characterization.py` into `tests/_file_routes.py`, the `daemon` fixture in `tests/conftest.py`, and seven test modules; `tests/test_reread_endpoints_characterization.py` into `tests/_reread.py`, the `busy` fixture in `tests/conftest.py`, and two test modules. | py: same count, same names (`pytest --collect-only -q`) |

## D. `web/vm/session_controller.ts`

| Batch | Commits | Checks |
|---|---|---|
| D0 | Comments. | comments, unit |
| D1 | `web/vm/controller/host.ts`, `empty_snapshot.ts`, `kind_disposition.ts`, `model_error.ts`, `wire.ts`. | static, unit |
| D2 | `rows.ts`, `rows_turn.ts`, `rows_tool.ts`, `rows_notice.ts`; the in-place write of `progressByCallId` goes behind `RowHost.progress`. | static, unit |
| D3 | `stream_fold.ts`. | static, unit (`fold_cost_flat.spec.ts`, `batch_fold.spec.ts`, `envelope_append.spec.ts` among them); `gate:drawing-free` at the three record sizes measured on 2026-12-06 (37,606, 100,106 and 193,605 envelopes; `LONG_TURNS` scales the record), same bounds |
| D4 | One commit each: `catalog_reads.ts`, `session_work.ts`, `language.ts`, `turns.ts`, `attach.ts` (the reset written once as `resetRecord()`, each caller keeping the fields only it clears), `picks.ts`, `settings.ts`, `slash.ts`, `studio.ts`. | static, unit, electron |

Then a card each for two defects, numbered when D4 closes: `validateSpec` and `buildSpec` post to routes no daemon serves; the attach reset leaves `backgroundTasks`.

## F. The editor

| Batch | Commits | Checks |
|---|---|---|
| F0 | Comments in `Centre.tsx` and `EditorView.tsx`. | comments, electron |
| F1 | `web/app/editor/tabs.ts` (`openFile`, `closeFile`, `splitGroup`, `closeFocusedGroup`, `moveTab`, `TAB_TYPE`, `showMarkdown`) and `layout.ts` (`foldColumn`, `toggleDock`, `toggleSwap`, `toggleMetaPane`, `openSeq`, `toggleFocus`, `Column`). `.dependency-cruiser-known-violations.json` empties. | static (`npm run cycles` with no known violations), electron |
| F2 | `cm/look.ts`, `cm/change_marks.ts`, `cm/find.ts`, `cm/follow_marks.ts`, `cm/outline.ts`. | static, electron |
| F3 | `buffers.ts`, `active_group.ts`, `save_for_send.ts` (`installSaveBeforeSend()` called from `web/reveal.ts` at boot), `selection_chip.ts`, `Tab.tsx`. | static, unit (`before_turn.spec.ts`), electron |
| F4 | `centre/extensions.ts`, `centre/use_shown_file.ts`, `centre/use_save.ts`, `centre/use_find.ts`, called in `Centre` in today's order; `Follow.tsx`; `Centre.tsx` and `EditorView.tsx` at their target. | static, electron |

## E. `web/app/App.tsx`

| Batch | Commits | Checks |
|---|---|---|
| E0 | Comments. | comments, electron |
| E1 | `web/app/window/types.ts`, `picker_options.ts`, `pane_labels.ts`, and the `AppHost` interface. | static, electron |
| E2 | `picker_rows.ts`, `picker_steps.ts`, `picker_keys.ts`, `picker_view.ts`. | static, electron |
| E3 | `panes.ts`, `keys.ts`, `commands.ts`, `view_toggles.ts`. | static, electron |
| E4 | `shell_sync.ts`, `pane_notes.ts`, `editor_notes.ts`, `views.ts`, `top_bar.ts`; `componentDidUpdate` calls them in today's order. | static, unit, electron |

## C. `electron/main.ts`

| Batch | Commits | Checks |
|---|---|---|
| C0 | Comments. | comments, electron |
| C1 | `electron/paths.ts`. | static, electron, packaged |
| C2 | `identity.ts`, `shell_path.ts`, `log_file.ts`, `trace/records.ts`, `trace/open_close.ts`, `trace/window_records.ts`, `trace/faults.ts`; each exports an `install…()` that `main.ts` calls in today's order. | static, electron, `gate:window-trace` |
| C3 | `daemon_process.ts` (the `NAV_PLANT=health` edit point moves to `dist-main/daemon_process.js`), `ports/sender.ts`, `windows/registry.ts`. | static, electron, `gate:health-nav` and `NAV_PLANT=health npm run gate:health-nav` |
| C4 | `hosts/registry.ts` with its `onExit` callback, `hosts/held_requests.ts`, `hosts/service_reports.ts`. | static, electron, `gate:host-isolation`, `gate:close-cancel` |
| C5 | `ports/links.ts`, `hosts/supervisor.ts` (the `HOST_PLANT=restart-all` edit point moves to `dist-main/hosts/supervisor.js`). | static, electron, `gate:host-isolation` and `HOST_PLANT=restart-all npm run gate:host-isolation` |
| C6 | `windows/create.ts` with the navigation filter (the `NAV_PLANT=is-external` edit point moves to `dist-main/windows/create.js`), `windows/recovery.ts`. | static, electron, `gate:health-nav` and `NAV_PLANT=is-external npm run gate:health-nav` |
| C7 | `quit.ts` with `onUnexpectedExit`, `deep_links.ts`, `native_dialogs.ts`; `main.ts` holds the `install…()` calls. | static, electron, packaged |
| C8 | The Electron checklist review redone against the new files: a new round of `process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-04-electron-security-checklist.md`. | none |

## B. The two hosts

| Batch | Commits | Checks |
|---|---|---|
| B0 | Comments in `window_host/main.ts`, `window_host/requests.ts` (its socket-count comment corrected to the 16 it sets), `service_host/files.ts`, `service_host/search.ts`. | comments, hosts |
| B1 | `electron/daemon_client/`: `types.ts`, `sse.ts`, `operation.ts`, `lanes.ts`, `requests.ts`, all of `window_host/requests.ts`. `electron/host_link/protocol.ts`: `ReadRoute`, `ReadMessage`, the link's message shapes, and one port type in place of `HostPort` and `LinkPort`. dependency-cruiser rules: neither host imports the other; neither shared folder imports a host. The ten harness files that import these names follow. | static, hosts |
| B2 | `window_host/moved_routes.ts`, `service_link.ts`, `routed.ts`, `serve_link.ts` (the `CLOSE_PLANT=abort` edit points move to `dist-main/window_host/serve_link.js`), `link_messages.ts`; the harnesses import `serve_link`, `routed` and `service_link`. | static, hosts, `gate:close-cancel` and `CLOSE_PLANT=abort npm run gate:close-cancel`, `gate:host-isolation` |
| B3 | `service_host/watch.ts`, `reads.ts`, `lines.ts`. | static, hosts |
| B4 | `service_host/search_args.ts`, `search_pattern.ts`, `search_text.ts`, `replace.ts`, `search_job.ts`, `search_workers.ts`. | static, hosts |
| B5 | `harness/file_service_parity.ts` into its folder, one commit per group module; `harness/daemon_events_parity.ts` into its folder, with `fake_window.ts` imported by the entry and by `host_scenarios.ts`. | hosts: same PASS lines in the same order |

## G. The shakeout harness

| Batch | Commits | Checks |
|---|---|---|
| G0 | Comments in `lib/window_load.ts` and the nine gates. | comments; each gate once |
| G1 | `lib/window_load.ts` into `lib/load/`: `steps.ts`, `tracker.ts`, `tracker_script.ts`, `window_drive.ts`, `editor_run.ts`, `editor_families.ts`, `streams.ts`, `relay_http.ts`, `relay.ts`, `reports.ts`; the 40 gates' imports follow. | static; the nine gates and `gates:electron` |
| G2 | One commit per shared module, each switching every gate that holds the copy: `lib/load/gate_runner.ts`, `lib/load/pool_log.ts`, `lib/load/prose.ts` (with `language_load.ts`), `lib/planted_app.ts`, `waitParked` in `lib/long_session.ts`. | each switched gate's log equal to its log before; each plant still fails its gate |
| G3 | One commit per gate folder: `controls_load`, `signin_load`, `fanout_and_polls`, `four_windows_load`, `connection_baselines`, `drawing_thread_free`, `close_and_cancel`, `window_host_isolation`, `health_nav_characterization`. | each gate's log equal to its log before; each plant still fails its gate |

Then a card each for two defects, numbered when G3 closes: `plantHang` folded into `watchDaemon`, checked against the 21 load runs with `LOAD_PLANT_HANG=1`; `fanout_and_polls.ts` exits 0 when a run throws before any step misses.

## After the batches

`_session_create`, `_session_turn`, `_session_patch` and `_topology_run` move whole in A7. Extract Function on their validation blocks is one card per function after chain A, each against the complexity baseline.
