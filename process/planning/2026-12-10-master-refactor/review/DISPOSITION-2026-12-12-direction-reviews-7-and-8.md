# Disposition — direction reviews 7 and 8, 2026-12-12

Review 7 read the kit, the plan, its README and dispositions 1 to 6 in full, sprint 160 in full, and the closes of sprints 157 to 159 by extract. Review 8 read the same and sprints 157 to 161 and `scripts/check_e501_list.py` in full. Each finding was checked against the code.

**Sprint 160 (A18's stage-4 half), unmerged on substrate `card/tool-names-full-words` at `aa11fda4`.**

1. **Its long lines.** The renames lengthened docstrings and comments; the branch adds 21 lines over 100 columns in 11 files (review 8's count, after the builder's own rewrap of five files in `aa11fda4`). The rule is that they are fixed, not held. The session's permission classifier refused the builder's scripted rewrap twice. Review 7 argued the project's rules settle it and a hand rewrap with the edit tool is a different act; that is rejected: the refusal said not to redo the action another way, and only the Architect can lift it. The question is put to the Architect; sprint 160, and so the end of stage 4, waits on the answer.
2. **Stale citations in renamed comments** (line numbers, "Sprint 437"): accepted; cut to what the code does when sprint 160 is finished.
3. **No observation contract for the changed model-facing text:** accepted; the close shows the calculator record replaying unchanged and a byte diff of the tool schemas in which only the background-task description changed.
4. **`TOOL_NAME_LIST_DIR`:** accepted; the constant takes the full word, the wire value `"list_dir"` stays.
5. **`tests/fixtures/characterization/mcp_write_file.frames.json` edited by hand:** accepted; the close says whether it was regenerated (with the command) or edited by hand with the token count recomputed.
6. **substrate-ui's half** (the `CliResponder` rename in `substrate_boundary.py`, the daemon's drivers and three tests) sits in a saved patch: committed when sprint 160 finishes.

**The added-line check.**

7. **Review 7: new long lines hide in E501-exempted files.** Accepted; sprint 161 (`ac24d006`) fails an added line over 100 columns, in substrate-ui's hook.
8. **Review 8: that check never sees a substrate commit, checks nothing in CI, and reads the main checkout's index from a card worktree.** Accepted; sprint 162 runs it in substrate's hook, adds a commit-range mode for CI, takes the substrate path for card pairs, and measures columns as ruff does. Review 8's note on the docstring's short line in `check_e501_list.py` predates sprint 161 and is fixed when that file is next edited.

Stage 4 remains: sprint 160, sprint 162, then the full suite and every gate once (T27.4).

After sprint 162 (closed 2026-12-12), four limits of the check stay open, each recorded in its close: substrate-ui's hook in a card worktree reads the sibling substrate's index; CI's substrate half checks nothing while that job checks out substrate's default branch; the check counts long URLs and single-word lines that ruff exempts; substrate's hook skips, with a printed line, when `../substrate-ui` is absent.

**Direction review 9, 2026-12-12.** The reviewer read the kit, the plan, its README, sprint 162, `check_e501_list.py` and substrate's hook in full with Read; the dispositions with `cat`; the CI workflow by grep. Each finding was checked against the code.

9. **CI's added-line step runs only on pull requests** (`ci.yml:132`), and the cards land by push. Accepted; sprint 163 runs it on push.
10. **A merge commit runs no `pre-commit` hook**, and the supervisor's merges ran the added-line check with nothing staged, so it checked nothing at merge. Accepted. The merge scripts now run it with `--base <the merge's first parent>`; run against a throwaway worktree of sprint 160's branch it exits 1 and names all 19 lines over 100 columns in its 11 files (19 by display width; review 8's 21 counted bytes, and a dash is three). Sprint 163 adds a `pre-merge-commit` hook in each repository.
11. **The docstring line in `check_e501_list.py` was not fixed when sprint 162 edited the file.** Accepted; sprint 163 fixes it.
12. **The untracked `runs/refactor/chain-F-end/` in substrate-ui.** Rejected as a blocker: it holds run logs from before this session; the plan's checks read `git ls-files` and the tests do not read `runs/`, so it cannot change the stage's full run. It is the Architect's data and stays.

After sprint 163 (closed 2026-12-12): CI checks substrate-ui's pushes for added long lines; substrate's pushes are checked by its own `pre-commit` and `pre-merge-commit` hooks and by the supervisor's merge scripts, not by CI.

**Direction review 10, 2026-12-12.** One new finding, checked against `ci.yml:17-19`: `cancel-in-progress: true` lets a second push cancel the first push's run, and the added-line step checks only `before...HEAD`, so a merge pushed before its sprint close went unchecked by CI. The supervisor's merge scripts check each merge's added lines locally before pushing, so no long line passed. Accepted; sprint 164 stops cancelling push runs. The review found sprint 163's hooks sound and nothing besides sprint 160 in the way of stage 4's end.

**Direction review 11, 2026-12-12.** Checked against `gh run list` in both repositories. Correction to item 9 and to sprint 163's and 164's closes: CI has checked nothing on `modular-refactor`. substrate-ui's push runs have failed or been cancelled since 2026-12-11 10:41 UTC (72 failed, 212 cancelled; the last green run, 48764863859, is from 10:34) because CI pairs the branch with substrate's default branch. substrate's runs on the branch have all failed (83), with 20 test failures on ubuntu and 1 on macOS in the newest run against 3 to 4 on `main`. The supervisor closed cards on local checks without reading CI, against plan section 7 ("each contract runs in CI and in the commit hook"). Sprint 165 makes substrate's CI green; sprint 166 makes substrate-ui's CI read the matching substrate branch and keeps every push run (a queued run is still replaced by a newer one, so sprint 164 fixed only half). From here a card closes only on a green CI run of the merged branch, read with `gh`.

After sprint 167 (closed 2026-12-12): substrate-ui's CI is green on `modular-refactor` (run 48977208284, all four jobs, coverage 77%). substrate's CI waits on sprint 165.

**Direction review 12, 2026-12-12.** Checked against `git show` and `gh`.

13. **Sprint 168 carried a move inside a defect fix** (principle 9). Accepted: the supervisor asked for it, to keep `transcript.py` at its size baseline without trimming. The moved-lines diff of `194df0ac` shows `background_notice`, `run_notice` and their helpers moved unchanged; the only unmoved lines are the new module's docstring, its imports, and the two `_event_lines` branches reshaped into `ended_task_line` and `ended_run_line` with the same fallbacks and output. From here, a defect card whose fix would raise a size baseline stops and reports, and the move that makes room is its own card, run first.
14. **Sprint 168 merged before its card branch's CI finished.** Accepted. For substrate, whose CI does not depend on substrate-ui, a card merges only after its branch's CI run is green; the merged branch's run is then the second proof. substrate-ui's card branches pair with substrate's default branch, so for substrate-ui the merged run is the proof.
15. **The defect's test did not land red in its own commit.** Accepted as a lapse against sprint 168's card: the builder ran the new case red before the fix (CI's exact assertion), but `70e342cd` holds test and fix together. Defect cards from here commit the failing test first.
16. **Sprint 168's card reads `status: pending`.** Rejected: `2db4d172` is the commit that wrote the card; it stays open until the merged branch's CI run is green, as do sprint 165's.

After sprints 165 and 168 (closed 2026-12-12): both repositories' CI is green on `modular-refactor`: substrate run 48980273126 (six jobs), substrate-ui run 48977208284 (four jobs). Stage 3, whose cards merged while CI was red, is finished by the plan's CI contract with this run.

**Direction review 13, 2026-12-12.** The reviewer read sprint cards 165 and 168, this disposition and `AGENTS.md` in full, not the rest of the kit or the plan it was given; its findings rest on `gh` and `git` only. CI is green on the newest run in both repositories: substrate 48980273126 (six jobs, branch head `ed5f1ad5`), substrate-ui 48981492834 (four jobs, head `33257122`, paired with substrate's current head). The closes of sprints 165 and 168 match their commits and runs. Annotations: GitHub's Node 20 deprecation notices for `astral-sh/setup-uv@v6` and `actions/setup-node@v4`, warnings only. Nothing besides sprint 160 stands in the way of stage 4's end.

**Direction review 14, 2026-12-12.** The reviewer read the kit, the plan, its README and all seven dispositions in full with Read. CI green on the newest runs: substrate 48980273126 (six jobs), substrate-ui 48986497776 (four jobs). Work heads where the plan says. New finding, checked against `pyproject.toml`, `.githooks/pre-commit` and `ci.yml`: plan section 7's two substrate contracts, the ban on importing `examples`, `research` or a `daemon`/`pane`/`substrate-ui` name, and the string-load ban outside `cli/`, run nowhere. Both hold in the code today (no string load outside `cli/`; no import of `examples` or `research`; the `daemon` imports are `cli/builder.py`, `cli/chat.py`, `cli/daemon.py` and `cli/session.py` onto `cli/_daemon.py`). Accepted; sprint 169 adds both to the hook and CI. Stage 4's full run counts as a full check of section 7 only after it lands. Sprint 160's branch base is now 16 commits behind the tip; the merge-time added-line check recounts its long lines against the tip when it is merged.

After sprint 169 (closed 2026-12-12): every substrate contract in plan section 7 runs in the commit hook and in CI; merged-branch run 48994036653 passed all six jobs.
