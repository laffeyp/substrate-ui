# DISPOSITION — seam gaps: daemon and other plans against the orchestration plan

*2026-12-10. Gaps from the seam review, checked against
`layers/PLAN-2026-12-10-master-refactor-orchestration.md` (only file edited),
`layers/PLAN-2026-12-10-master-refactor-daemon.md`, and the code in
`worktrees/modular-refactor/substrate-ui/`. Code paths below are relative to that folder.*

Result: 15 gaps; 12 added (12 new target rows, 1 row renamed and extended, 1 row extended, cards
O-29 to O-31), 3 rejected as target rows with the reason recorded in the plan's 5.2 item 8.

| # | Gap | Found | Disposition |
|---|---|---|---|
| 1 | owner `background_work` | daemon plan 51, DM9.6; `daemon/app_state.py` 31-32 (`tasks`, `runs`), 85-96 (end cleanups); `daemon/sessions/routes_work.py` 10-74 | added: `background_work.py` (1.9), card O-29 |
| 2 | owner `one_shot_runs` | daemon plan DM11, DM12, row 77; `app_state.py` 37 (`topology_runs`); `daemon/runs/routes_topology.py` 72-77, 129-164, 163, 192-227, 240-288 | added: `applications/application_runs.py` renamed `applications/one_shot_runs.py` and extended (50 to 200 lines); O-12 and mapping row updated; O-29 |
| 3 | owner `language_views` | daemon plan DM9.2, row 82, row 97; `app_state.py` 41-46; `daemon/sessions/language.py` 15-117; `language_child.py` 133 (`LanguageChildren`) | added: `language/views_cache.py` and `language/child_process.py`; the 0.25 s hung-up poll stays the daemon's; O-29 |
| 4 | owner `recent_workspaces` | daemon plan rows 85, 92; `daemon/sessions/workspaces.py` 20-244; `routes_catalog.py` 119-140 | added: `workspace/recent_workspaces.py`; O-29 |
| 5 | `served_root` | daemon plan DM18, 6.1-6.2; `daemon/sessions/routes_events.py` 27-49 | added: `records/served_root.py` (the two folders passed in); O-31 |
| 6 | `resolve_record_root` | daemon plan 6.2; `routes_events.py` 90-92, `routes_end.py` 143 read `manifest.record_root` | added: extends `registry/catalog.py` (a manifest read, so no new module); O-31 |
| 7 | `begin_stopping` | daemon plan DM10; `daemon/process.py` 132-138; `app_state.py` 39; `lifecycle.py` 91-99 | added: `stopping.py` owns the flag; the 40 s timer stays in the daemon's `quit.py`; O-30 |
| 8 | `end_all_runs` | daemon plan 6.4, row 83; `daemon/sessions/lifecycle.py` 81, 102-170 | added: `stopping.end_all_runs`, seven counts unchanged; O-30 |
| 9 | `end_with_descendants` (and `delete_with_descendants`) | daemon plan DM17, 6.3; `lifecycle.py` 48-74; `routes_end.py` 52-85; `routes_edit.py` 31-41 | added: `session_ending.py`, over `session_removal.py`; O-30 |
| 10 | `cancel_and_wait` | daemon plan DM17; `routes_end.py` 146-184 (whole-record re-read every 50 ms) | added: `inputs/cancel_wait.py`, cursor read; O-30 |
| 11 | `session_initials` | daemon plan DM14, DM16, rows 86, 89; `routes_open.py` 40-166; `routes_edit.py` 71-232 | added: `registry/initials.py` (the daemon's proposed `sessions/initials.py` is not a folder here); `opening/open_session.py` for DM15 and `inputs/turn.py` for DM13, both in the same 6.3 list; O-31 |
| 12 | typed refusals (daemon section 6.3, `Abandoned`/`Stopped` in 6.1) | `lifecycle.py` 87-88 (`DaemonStopping`); string 400s in `routes_open.py`, `routes_edit.py`, `routes_events.py` 27-49; existing classes at `substrate/src/substrate/session/registry.py` 226-261 | added: `vocabulary/refusals.py` for the new ones; the registry's five stay with their owners (O-5, O-7); O-31 |
| 13 | `orchestration/applications/__init__.py` (building-blocks plan 129, 240) | `substrate/src/substrate/topologies/applications/__init__.py` 22-31 is a re-export of three topology names; CI factories at `topologies/__init__.py` 95-160 | rejected as a row: check 3.6 keeps every `__init__.py` empty; the file exists, empty, already counted; the factories are fixtures and follow `ci.py`. Plan 5.2 item 8 |
| 14 | `orchestration/prompts/context_window.py` (substrate tests part 1, 208, 333) | master ruling 4 (master plan 81) names the chain for `drivers/`; plan row `drivers/context_window.py` (1.5) | rejected: settled for `drivers/`; the tests plan's row should change. Plan 5.2 item 8 |
| 15 | `orchestration/support/registry_build.py` (substrate tests part 2, 33, F2) | the row's path is `substrate-ui/tests/orchestration/support/registry_build.py`, a test factory | rejected as a package row: it is test code, outside `orchestration/`; it uses `sessions.py` and `registry/*` public names. Plan 5.2 item 8 |

Counts: 15 gaps, 12 added (rows 1-12), 3 rejected (rows 13-15). Module count in the plan: 76 to 88.

Left open for the daemon plan, not edited here: its other proposed orchestration paths
(`drivers/cli_catalog.py`, `drivers/responders.py`, `drivers/ollama_probe.py`, `drivers/roster.py`,
`paths.py`, `workspace/worktrees.py`, `records/catalog.py`, `records/views.py`,
`inputs/attachments.py`, `runs/catalog.py`, `sessions/continuation.py`) still have no row in the
orchestration plan; `inputs/turn.py` names the attachments module as a dependency without a home.
