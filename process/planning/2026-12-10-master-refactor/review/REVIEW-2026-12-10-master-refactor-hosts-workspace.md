# REVIEW: hosts and workspace layer plan

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-hosts-workspace.md` against the master plan and the code in the `modular-refactor` worktree.*

## Verdict

**Revise before execution.** The plan's line evidence is accurate: 24 of 26 claims checked hold. Its structure has holes. A defect the master assigns to this layer has no card. Two cards depend on deliverables that no other plan contains. One card is ordered after the fix it is meant to fail before. Section 6 argues against a master ruling that already settled the question, and no card amends the plan's text. The Workspace's file-membership rule keeps two implementations once the parity harness that held them equal is deleted.

## Findings

**1. No card for the six-connection stall. CONFIRMED.**
Plan: cards H-1 to H-16 (plan lines 130–160 of the concatenated read).
Evidence: the master's defect table assigns "six connections are shared by every window ... `four_windows_load.ts:54-55` exits 1 today" to "hosts and workspace, a card that gives each window its own pool" (`PLAN-2026-12-10-master-refactor.md:160`). No H card names `four_windows_load`, a pool per window, or this defect. The gate's own comment puts the six connections in the renderer, not the window host (`harness/shakeout/four_windows_load.ts:54-56`), while the window host's short lane is already per process (`electron/window_host/requests.ts:364, 415`).
Wrong: a master-assigned defect is dropped without a word, and the plan does not say which layer owns the cap.

**2. Section 6 item 2 and H-15 contradict ruling 7 and do not say so. CONFIRMED.**
Plan: "Dropping it is therefore a vocabulary change across 12 signals, which ruling 7 does not mention. H-15 blocks on that question" (hosts plan section 6 item 2; H-15).
Evidence: ruling 7 already says "Those twelve signals gain a `workspace` field in one vocabulary change, and keep `run_record` for the trace" (`PLAN-2026-12-10-master-refactor.md:84`). The plan quotes text that is not in the current ruling.
Wrong: H-15 is blocked on a question the master settled. Master section 6 (`:76`) requires the layer plan's first card to amend its own text. No such card exists. Section 6 items 1 and 9 are stale the same way. The master now assigns the no-record `off_record` case (`:83`) and lists H-12 and H-14 in its defect table (`:158-159`).

**3. H-13's failing spec cannot land before O-18. CONFIRMED.**
Plan: H-13's spec "lands failing before O-18 and passes after it."
Evidence: O-18 is in stage 5 and hosts work is in stage 7 (`PLAN-2026-12-10-master-refactor.md:139, 141`). The master requires a defect's failing gate to land before its fix (`:131`), and ties O-18 to T16's rewrite of `editor_save.ts` (`:154`).
Wrong: by stage 7 the fix has already shipped. The spec belongs in O-18's card or in T16, not here.

**4. `orchestration/workspace/` has no home in the orchestration plan. CONFIRMED.**
Plan: "The orchestration plan owns the package" (section 1.4). H-9 needs it.
Evidence: `grep -n "orchestration/workspace" PLAN-2026-12-10-master-refactor-orchestration.md` returns nothing.
Wrong: `folder.py` and `walk.py` are targets that no plan's coverage owns, and H-9 depends on them.

**5. The spec runner H-3 needs is in no test harness plan. CONFIRMED.**
Plan: "The test harness plan owns the runner" (H-3, section 5).
Evidence: no `PLAN-...-test-harness-part-*.md` mentions `__tests__` or a runner for `electron/**` (grep, empty).
Wrong: H-3 gates H-4, H-6, H-7, H-8 and H-9. It rests on a dependency nobody has carded.

**6. Ruling 13's per-record fan-out has no owner in the window host. CONFIRMED (plan text).**
Plan: `follow.ts` writes "each Follower's batch"; `main.ts` writes the "pane link table" (section 1.2).
Evidence: ruling 13: "The window host keeps one stream per record root and fans it out to the panes bound to that record" (`PLAN-2026-12-10-master-refactor.md:90`).
Wrong: no window host module lists the record-root → stream → panes table as owned state, and no card builds it. H-11 makes the op keyed by root but leaves one stream per pane. The controller's card 13 cannot close against a host that opens two streams.

**7. H-12's fix leaves the record and the disk disagreeing. INFERRED.**
Plan: after a lost append answer, "the save answers 504 ... the temp file is dropped and the file is untouched."
Evidence: the append that went unanswered may have landed (`daemon/workspace/routes_write.py:81` appends before `os.replace`). `writeInWorkspace` drops the temp file on `unknown` (`electron/service_host/write.ts:278-280`).
Wrong: if the first append landed, the record holds a `FileWritten` for a file that never changed. The double append becomes a phantom append. Neither is the "one save writes a file" check (master `:123`). A fix needs an idempotency key on the append, or a record read before the 504. The card has neither.

**8. The Workspace's file-membership rule keeps two implementations. CONFIRMED.**
Plan: `orchestration/workspace/walk.py` keeps Python's walk and ignore rules (mapping row for `listing.py`). `ignore_rules.ts` and `listing.ts` keep TypeScript's. H-9 deletes `file_service_parity.ts`.
Evidence: the synthesis requires one implementation, or a reference and a named port (`SYNTHESIS-2026-12-10-what-substrate-ui-is.md:77, 96`). `attachments.py:140` walks a folder for an Input. The editor's tree walks the same folder in TypeScript.
Wrong: "which files are in the Workspace" is one hidden decision with two owners and, after H-9, no check holding them equal. A folder `@`-attachment and the tree can disagree on `.gitignore`. The plan names neither as reference.

**9. Shallow or mixed modules. CONFIRMED (plan text).**
- `workspace/answer.ts` (40 lines) hides two unrelated things, JSON body text and path order, and writes no state. Principle 3 (`master:18`) merges it.
- `window_host/held_requests.ts` (50) is a set of stoppers and one message to main. It is part of `link_server`'s close decision, not a noun.
- `daemon_client/socket_path.ts` holds the socket address and the follow route paths (`requests.ts:81-94`). The route paths are the daemon's route table. H-11 collapses them to one, so they belong with `follow.ts`.
- `search_request.ts` is cut by job (parsing), not by owned state. Its decision is the search and replace argument grammar, which `search.ts` and `replace.ts` already own.

**10. `daemon_fetch_parity.ts:215` cannot "still compare equal". INFERRED.**
Plan: H-7 keeps the case equal once the service host answers the 404.
Evidence: `same` compares a direct `fetch` against `daemonFetch` (`harness/daemon_fetch_parity.ts:162-173`). H-9 deletes the daemon's PUT route. After that, the reference side gets a route-not-found 404 with a different body from the service host's unknown-session 404.
Wrong: the case breaks at H-9, not H-7. H-9 does not list it.

**11. Check 3's grep misses the new subfolder. CONFIRMED.**
Plan: `grep -rnE "from \"\.\./(window_host|service_host)/"`.
Evidence: modules under `electron/service_host/workspace/` reach the window host as `../../window_host/`, which the pattern does not match.
Wrong: the grep passes a violation. Only the dependency-cruiser rule catches it.

**12. Line citations disagree with each other. CONFIRMED.**
H-6 cites `readJsonBody` as `daemon_forms.ts:181–200`, and the mapping row cites 184–201. The function is at 184–201. The plan calls `file_service_parity.ts` 2,352 lines but reads it to line 2353.

**13. Naming. CONFIRMED.**
`SearchQueryError` moves into `walk.py` "as the glob error" (mapping row for `listing.py`). A walk module then raises an error named for search. The glossary has no "search query" noun on the Python side once search leaves.

## Claims checked and held (24)

These hold as cited:

- the file sizes 910, 774, 632, 635, 284, 50, 23 and 2,352;
- host-to-host imports at `write.ts:47` and `window_host/main.ts:130`;
- `ReadMessage.root` at `files.ts:708` and watchers keyed by folder at `:733`;
- `session_id` in payloads at `files.ts:276, 304, 574, 865, 907`;
- 75 null returns (28/16/12/11/4/4);
- `appendOf` accepting `off_record` with a null seq (`write.ts:80-81`);
- the null on `unknown` (`write.ts:278-280`);
- `off_record` on `RecordNotAtRestError` (`routes_write.py:142-143`);
- the pin in `caseWriteOffRecord` (`file_service_parity.ts:2181-2189`) and `caseWriteSilent` (`:2244-2249`);
- the `/` test at `window_host/main.ts:310`;
- `~` resolution at `routes_read.py:91`;
- `session_workspace_root`'s only callers in `routes_search.py` and `routes_write.py`;
- 18 Python tests import `daemon.workspace`;
- `build.py:35, 87`, `routes_open.py:21`, `attachments.py:15-16, 116, 140`;
- the service host's page link answering only `ping` (`service_host/main.ts:36-39`), posted by `electron/main.ts:1175`, read by `window_host_isolation.ts:185`, allowed by `preload.ts:73`;
- the PUT at `daemon_fetch_parity.ts:215`;
- `pyLower`'s 28 code points (`listing.ts:57-63`);
- 13 `byCodePoint` uses;
- the quantified-capture refusal at `search.ts:434`;
- three suppressed complexities (`window_host/main.ts:124-126`);
- HEAD as the diff base (`git.py:143`) against "main" at `routes_read.py:230`.

## Not read

The two synthesis files were searched by grep for Workspace terms, not read in full. The daemon, controller and electron-main plans were grepped, not read. The estimated line counts of the targets (for example, 330 for `daemon_client.ts` and 420 for `watch.ts`) were not recomputed at 100 columns. No gate or test was run. `web/vm/window_link.ts` and `electron_client.ts` (section 5) were not opened.
