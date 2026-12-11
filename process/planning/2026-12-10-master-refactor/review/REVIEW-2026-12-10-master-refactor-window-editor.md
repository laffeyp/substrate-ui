# REVIEW — window-editor layer plan, against the code

*2026-12-10. Plan under review: `PLAN-2026-12-10-master-refactor-window-editor.md` (WE below),
bound by `PLAN-2026-12-10-master-refactor.md` (M below). Paths under `substrate-ui/web/` unless
given.*

## Verdict

**Not ready to execute as written.** The plan's line evidence is mostly accurate: 22 of 24 spot
checks hold. Its own checks are the weak part. Check 5 and check 7 cannot pass at the target
the plan describes, and check 9 fails on comments. W5 misses one of the paths that binds a pane,
so deleting `showsBinding` breaks reload-restore. E1 plans a rekey card that does not exist, for an
ordering the master's stages already rule out. Six findings below need plan edits before cards
start; the rest are smaller.

## Findings

1. **Check 5 is unreachable by the plan's cards.** CONFIRMED.
   Claim: only `editor_pane_state.ts` and `ToolText.tsx` touch `globalThis` (WE:449-451).
   Evidence: every store keeps its singleton on `globalThis`: `app/state/find.ts:24`,
   `meta.ts:32`, `settings.ts:62-65` (whose comment explains it: the page once loaded two
   copies), `editor.ts:103`; `grep -l globalThis app/state` lists all 16 state files.
   Wrong: M1, M3 and M7 move these stores as "move" (no behaviour change), so they carry
   `globalThis` into `surface/`, `views/` and `window/`. No card removes the singleton pattern,
   and removing it is a behaviour change. The baseline never shrinks to the target.

2. **Check 7 contradicts the plan's own mapping.** CONFIRMED.
   Claim: `grep -rnwE 'Lens|Fold'` over the new folders prints nothing (WE:454-457).
   Evidence: WE:395 keeps the `LensCell`, `LensRow`, `LensLane` and `Lens` types in
   `views/language_view.ts`; the type exists at `reveal/language_lens.ts:135`, and `Lens` is a whole
   word. WE:108 and WE:106 still say "the lens's arrow keys" and "the lens's number formats".
   Wrong: the check fails on the plan's own target. M ruling 17 says the word "lens" is retired,
   so these types need names in the plan's section 4 list. "Lens" in lower case also escapes the
   grep, so the check is weaker than the ruling it enforces.

3. **Check 9 fails on comments and text.** CONFIRMED.
   Claim: a whole-word grep for `vs`, `st`, `ws`, `fp` and others prints nothing (WE:462-465).
   Evidence: `app/derive/status_line.ts:4, 7` contain "vs main" and "vs <base>", and WE:154
   keeps the "`vs base` counts" as that module's decision. The grep reads comments and string
   literals. Wrong: the check cannot tell an identifier from text the product shows. It needs an
   identifier-aware tool (`check_names.py`, M section 7) rather than a grep.

4. **W5 misses a binding path, and deleting `showsBinding` breaks it.** CONFIRMED path;
   consequence INFERRED.
   Claim: `bindPane` replaces "the five paths that bind a pane today" (WE:569-572); D3 lists
   `reveal.ts:114, 148` as pane-1 attaches.
   Evidence: `reveal.ts:72-74` attaches `?session=<id>` to pane 1's controller (`reveal.ts:47`)
   before App mounts, with no pane fields set. `App.tsx:192` `showsBinding` ORs `!p.unbound` with
   the snapshot's `sessionId` to cover this case, and `App.tsx:1002-1008` emits PANE_BOUND from it.
   Wrong: W5 deletes `showsBinding` (WE:574). The `?session=` reload then leaves pane 1 marked
   unbound while it holds a session, and W9 writes the very URL this path reads, so W9's
   reload-restore gate depends on a path that W5 never routes.

5. **E1's rekey card does not exist, and the stage order makes it moot.** CONFIRMED (plan text).
   Claim: Documents are "keyed by session and path until the Workspace id lands, then rekeyed in
   one card" (WE:609-610, also WE:138, WE:685).
   Evidence: the cards in WE section 4 are W0-W10, M1-M7, E1-E3 and D1-D7, and none rekeys. M
   section 8 runs hosts and workspace (Workspace id, ruling 7) in stage 7 and the Document in
   stage 9.
   Wrong: by the time E1 runs, the Workspace id is on the wire. Keying by session first builds
   the two-key state that ruling 7 removes, and then nothing removes it.

6. **WE reopens a ruling the master settled, and no card amends the plan.** CONFIRMED.
   Claim: WE:706-712 says whether the four per-record caches are allowed Views is "settled by the
   controller plan". WE:698-705 asks the master to add `surface/`.
   Evidence: M ruling 12 already places those caches in `views/` as Views. M section 7 already
   carries window → editor → views → surface → controller. M section 6's preamble requires
   "that plan's first card amends its own text"; W0 (WE:478-480) amends nothing.
   Wrong: section 6 of WE is stale against the master, and no card fixes it.

7. **D2 contradicts the master's defect table without saying so.** CONFIRMED.
   Claim: the editor re-reads from "the watch stream … or the controller's file-changed View"
   (WE:639-641, WE:676-677).
   Evidence: M section 8 assigns the `writeCount` defect to controller card 10.
   `Centre.tsx:72` reads `writeCount` through `shell`, which W2 deletes.
   Wrong: WE leaves the fix's owner open and does not list the conflict in its section 6. W2 also
   removes the source `Centre.tsx:72` reads before D2 decides the replacement, and no card
   orders the two.

8. **Spec counts disagree with the tree and with the master.** CONFIRMED.
   Claim: "16 of the 29 `reveal/__tests__` specs" (WE:39); 17 controller specs (WE:721).
   Evidence: `ls web/reveal/__tests__` lists 32 specs, and WE's own mapping has 32 rows
   (WE:361-392). M ruling 14 says "the seventeen controller specs in `web/reveal/__tests__` and
   `sdd_send_loss.spec.ts`", which makes 18; WE's rows give 16 plus `sdd_send_loss`, which is 17.
   Wrong: one of the two documents miscounts, and W0 moves specs on the strength of the count.

9. **Modules that own no state and hide no decision of their own.** CONFIRMED (plan text).
   M principle 3: "A module with neither merges into its caller."
   - `editor/tabs.ts` writes "via `editor_groups`" and `editor/editor_layout.ts` writes "via
     `editor_pane_state`" (WE:144-145). Each is a list of actions over another module's state,
     which makes it a job cut, not an owner.
   - `views/transcript/thinking_open.ts` and `use_tool_settings.ts` have noun "—" and write
     nothing (WE:131), at 15 and 20 lines. `editor/selection_chip.ts` (WE:149) and
     `window/session_status_look.ts` (20 lines, WE:182) are the same shape.
   - `window/window_selectors.ts` (WE:178) holds "the footer's text, the workspace card, a pane's
     title and driver", four unrelated readers grouped because they are selectors.
   - `window/window_keys.ts` imports `editor/*`, `views/*` and `surface/*` (WE:174), which is the
     whole surface. That is what an interface listing most of its caller's needs looks like (M
     principle 5).

10. **`surface/run_snapshot.ts` is named for a noun it does not carry.** CONFIRMED.
    Claim: "RunSnapshot: reading one pane's controller snapshot" (WE:77).
    Evidence: `reveal/transcript/useController.ts:81-90` subscribes by `paneId` and filters
    `updatedPaneId === paneId`. M section 4 defines `run` as the kernel's one Runtime and
    `RunRecord` as the record root; a pane's link to a record is a `Binding`.
    Wrong: the module reads a pane's controller, not a run. WE uses "Run" throughout (WE:168,
    WE:673) for what M calls a RunRecord. The surface would carry a third meaning of "run".

11. **Line estimates rest on an unchecked factor.** INFERRED.
    Claim: estimates are today's count times 1.3 for files with lines past 150 columns (WE:65-66).
    Evidence: by `awk`, `app/editor/Search.tsx` has 87 of 279 lines over 100 columns, and line
    157 runs past 300 characters. `app/Dialogs.tsx` has 63 of 250, and `app/editor/EditorView.tsx`
    83 of 283. WE estimates 380, 400 and 370 lines for them. Prettier is not installed in
    either checkout, so no estimate was run through it.
    Wrong: Prettier breaks a 300-character JSX line into many lines, often six or more. The three
    files nearest 500 need a real Prettier run before their cards are sized as moves, not splits.

12. **Small citation drift.** CONFIRMED.
    The PUT sites sit at `editor/buffers.ts:124` (WE:33 says 123) and `save_for_send.ts:38`
    (WE:33 says 37). The substance of D1 holds: `Search.tsx:157, 173` send no `encoding` and skip
    `wrote()`, `DISK` and `SHAS`, while `buffers.ts:121-131` and `save_for_send.ts:35-44` do all
    three.

13. **No stage for M1-M7 and W0.** INFERRED.
    M section 8 puts the window and editor in stage 9 only. The M cards need nothing from other
    layers, and W0 moves specs "in the same commit as those layers' plans take them" (WE:479),
    which ties a stage-1 card to stage-8 controller cards. WE does not say which stage runs
    which card.

14. **The surface list differs from the master's.** CONFIRMED.
    M section 7 lists the store, viewer settings, find, the context menu, the Input draft and bar,
    tiling, and the view hook. WE:73-86 adds `appearance/*`, `menu_commands`, `control_notes` and
    `FindBar.tsx`. The dependency rule is the same; the list should match.

## Claims verified against the code (CONFIRMED)

The nine maps (`buffers.ts:18-49`), the five PUTs, `widgets.ts` having no product caller, the
`MAX_PANES` sites (`App.tsx:613, 630, 644, 651`), `get(1)` (`App.tsx:342`),
`reveal.ts:47, 87, 94, 114, 148`, `showsBinding` (`App.tsx:192`), the pane fields (109, 129-130),
the snapshot copy (174, 706-707), `chrome.set` (942), PANE_BOUND and PANE_DRAWN (1006-1008, 1037),
`setActive` in `computeViews` (1243-1244), D6's chain (`input_bar.ts:20, 132`,
`dialogs.ts:45-47`, `Dialogs.tsx:217-227`), `Centre.tsx:72`, the watch stream
(`FileTree.tsx:91-98`), `derive/editor_groups.ts:9`, `StreamLens.tsx:23, 173`, `Row.tsx:21,
131-132`, `stream_index.ts:329-336`, `record_folds.spec.ts:110`, `App.tsx:135-137`, the three
`*Fold` classes, and the row tally (211 = 139 + 27 + 10 + 7 + 9 + 19).

## Not read

The plan file (735 lines) and the master were read in full. Of the code, only the lines cited
above, plus `buffers.ts:15-50, 110-136`, `save_for_send.ts:18-64`, `Search.tsx:145-180` and
`reveal.ts:69-150`. `App.tsx` was not read whole, so the eleven App line ranges in WE's mapping
row 210 were not checked one by one. Neither SYNTHESIS file was read in full; one was grepped for
Binding, Document and save. The `substrate/` repository and the other layer plans were not read,
so the cross-layer dependencies in WE section 5 were checked only against M.
