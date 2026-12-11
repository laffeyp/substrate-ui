# Disposition: seam gaps, daemon plan

Code read in `worktrees/modular-refactor/substrate-ui` (the plan's paths are relative to that tree). One gap, split into one row per file. Added: 9. Rejected: 0.

| Gap | Found in code and plans | Action |
|---|---|---|
| `daemon/workspace/__init__.py` unnamed in daemon plan | hosts plan row at hosts-workspace.md:83 deletes it; daemon plan named only `workspace/*.py` as out of part (daemon.md:5) | Added to DM20's file table: deleted by H-9 |
| `target.py` unnamed | importers `daemon/sessions/build.py:35`, `routes_open.py:21`, `attachments.py:16`; hosts row hosts-workspace.md:91; O-28 at orchestration.md:424-430 moves it | Added: O-28 moves, H-9 deletes; O-28 named as a prerequisite of H-9 |
| `listing.py` unnamed | importer `attachments.py:15`; hosts row hosts-workspace.md:85; O-28 moves the walk | Added: O-28 moves the walk, H-9 deletes the rest |
| `read.py` unnamed | imported only by `routes_write.py:19`; hosts row hosts-workspace.md:86 | Added: deleted by H-9 |
| `routes_read.py` unnamed, dispatched | `handler.py:57-63` imports 5 routes; hosts row hosts-workspace.md:87 (H-14 first) | Added: DM20 removes its entries, then H-9 deletes |
| `routes_search.py` unnamed, dispatched | `handler.py:64-70` imports 5 routes; hosts row hosts-workspace.md:88 | Added: DM20 removes entries, then H-9 deletes |
| `routes_write.py` unnamed, dispatched | `handler.py:71`; `session_file_written` and `_append_file_written` (routes_write.py:124-178) read only the registry and `FileWritten`; hosts row hosts-workspace.md:89 sends them to the daemon's record-append route, and daemon.md:24 puts `.../file/written` in `routes/session_inputs.py` | Added: DM20 step 3 moves both after PUT leaves (PUT also calls `_append_file_written`); H-9 deletes the rest |
| `search.py` unnamed | no importer outside the package except via `routes_search.py`; hosts row hosts-workspace.md:90 | Added: deleted by H-9 after H-3 |
| `git.py` (named only via test rows) | daemon.md:116,124,147,203-204; hosts row hosts-workspace.md:84 | Added to the table for completeness: deleted by H-9 |

Order now stated in DM20 (daemon.md:298) and section 6: DM6/DM7 carry the Workspace imports into `dispatch.py` unchanged; DM20 removes the 11 file entries, moves the record-append route, and checks that `daemon/http` has no `daemon.workspace` import; O-28 repoints the three non-dispatch importers; H-9 deletes after both. Corrected a miscount in the new text: DM20's list is 11 dispatch entries (GET `(files|file)` is one, handler.py:240-241), not 13. Residual conflict outside this plan: H-9 (hosts-workspace.md:147) still says it removes the `handler.py:57-71` rows and moves the record half; under this order those are done before H-9 runs, and the hosts plan should drop those clauses.
