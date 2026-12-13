# DISPOSITION — `REVIEW-2026-12-13-work-through-stage-5.md`

Every finding was checked against the code and holds. All are fixed in sprint 235.

1. **One edit written several times.** Fixed. Two causes: a wait that ended left its write queued, and each queued write read the loop's newest future, not its own. A third result the review does not name: a save the caller was told had failed was written later. Each attempt now has its own future, and one the run has not begun is cancelled before another way is tried or the caller is told it failed. DM25 stays, for a repeated request.
2. **A report misspells the first changed file.** Fixed: `git status --porcelain -z` and `git diff -z`, read unstripped. Names with an accent, which git quotes without `-z`, are whole too.
3. **A failed application run reads `finalised`.** Fixed: the kernel puts a `reason` in the last frame of a run it ends as failed, and the status says `failed` with the error.
4. **The live follower passes over damage in a sealed segment.** Fixed in substrate: it stops there, and each later read names the same line. DM19 can build on `damage`.
5. **Small faults.** The name index and the manifest are fixed. `composite_of` and `child_root` are written into both checks as the exceptions sprint 223 chose.
6. **`docs/tool-loop/tool-loop-agent.md` imports a module that is gone.** Fixed, and the tutorial and `adding-a-topology.md` had the same fault. A test holds the imports of all three. `scripts/run_tool_agent.py`, which the guide names, and two scripts like it built `TaskTable` without its folder and could not start; fixed. The examples of all three guides were run.

The review's one failing test, `test_recent_workspaces_hides_stored_temp_rows`, fails only where the clone lies in a temp folder, as it says.
