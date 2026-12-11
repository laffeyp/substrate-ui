# REVIEW — controller layer plan

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-controller.md` (cited as `C:`) against `PLAN-2026-12-10-master-refactor.md` (`M:`) and `substrate-ui/web/vm/` at the worktree `modular-refactor`.*

## Verdict

**Not ready.** The plan's counts and line citations mostly hold: 24 of the 27 claims checked are exact. Its one-writer target does not hold. Five `PaneView` fields keep two or three writers after the cards (findings 1–2). The `Input` module as drawn cannot do what `sendTurn` does today without breaking the plan's own check 1 (finding 1). Check 9 can never pass (finding 4). The plan contradicts master rulings 14 and 17 without saying so (findings 5–6). It also leaves one folder in `web/vm/`, the locked vocabulary, with no home (finding 7).

## Findings

**1. `Input` must open sessions and reattach the stream, and check 1 forbids both. CONFIRMED.**
Claim: `input/` may import record types, vocabulary, signals and transport only. Rule `input-imports-no-session` forbids `session/` (C:78, C:194–196).
Evidence: `sendTurn` calls `openSession()` when no session is bound (`web/vm/controller/turns.ts:44`). It clears `endedReason` and calls `attachStream` to resume an ended session before posting (`turns.ts:50–53`). It reads `viewOnly` and writes a control row (`turns.ts:39–41`).
What is wrong: the plan never says who performs open-on-first-send or resume-on-send. Either `Input` reaches `SessionLifecycle` and `Follower`, which check 1 forbids, or the behaviour moves somewhere the plan does not name. Card 13 also lists `chat_one_turn.ts` and `resume_ended_session.ts` among its gates, and those cover exactly this path.

**2. Several fields keep more than one writer, against the target table. CONFIRMED.**
Claim: each field has one writer. `endedReason` and `parkReason` are `RecordView`'s, and `connection` is `Follower`'s. `driver`, `bundleSlug`, `length` and `tone` are `ManifestEdit`'s while a session is bound and `SessionForm`'s before it opens (C:69–70, C:80, C:83).
Evidence:
- `endedReason` is written by `closeStreamOnEnd` (`attach.ts:330`, which goes to `SessionLifecycle`) and by `sendTurn` (`turns.ts:51`, which goes to `Input`).
- `connection` is written by `attach.ts:330` and `attach.ts:182–185`.
- `parkReason` is cleared by `sendTurn` (`turns.ts:68`). Card 13 gives it to `RecordView` alone (C:374–375) and does not say what replaces that clear. The clear is what lets Esc act after a send (`rows_turn.ts:36–38`).
- `driver` and `bundleSlug` are written from the open's ack (`attach.ts:87–88`) and from the manifest (`attach.ts:232`). Both go to `SessionLifecycle`, and card 11 keeps that: it "patches the Run's own fields from the manifest or the ack" (C:342–343).
What is wrong: the plan's correction to master section 7 (C:501–506) finds three multi-writer fields and misses these. The PaneView `driver` field has three writers after the cards: form, edit and lifecycle.

**3. `seenSeqs` is placed with the cursor, but it belongs to the record's arrays. CONFIRMED.**
Claim: `seenSeqs` goes to `Follower` (C:70, C:260).
Evidence: the field's own definition reads "The seqs in `rawEnvelopes` … cleared wherever `rawEnvelopes` is" (`stream_fold.ts:35–36`).
What is wrong: by what it is, this is an index over `RecordView.rawEnvelopes`. Splitting it from the array splits one reset invariant across two owners, which is the exact fault card 11 exists to remove. It belongs in `RecordView`.

**4. Check 9 fails on a file the plan creates, and card 9's count is wrong. CONFIRMED.**
Claim: "Nine places mint a negative seq" (C:320). Check 9 allows `Date.now()` only in `record_view.ts`, `session_lifecycle.ts` and `input.ts` (C:220).
Evidence:
- The plan's own list holds 13 distinct mints: `turns.ts:57, 141, 170`; `slash.ts:59, 91, 102, 152, 207`; `picks.ts:66`; `settings.ts:111, 137, 145`. The lines `turns.ts:77` and `101` are derived from the echo's seq, not minted.
- `rows_tool.ts:35` calls `Date.now()` to age a delegate call, which is not a mint. That file becomes `record_view/tool_rows.ts`, so check 9 fails on it permanently.
- `attach.ts:267` calls `Date.now()` too. It goes to `session_lifecycle.ts`, so it is allowed, but by a filename exemption and not by what the call does.
What is wrong: the check tests a proxy, the token `Date.now()`, and not minting. Grep for `seq: -` instead. Card 9's `before: seq` field also changes the row's shape, and the window's transcript sort must read it. The card lists no window-layer change, and that layer moves in stage 9 (M:143).

**5. Card 2 keeps `window.__vm`; master ruling 17 renames it. CONFIRMED.**
Claim: "`window.__vm` keeps its name, because the harness reads it" (C:246–247). `sdd.ts`'s `snapshot()` becomes `bufferedSignals()` (C:158).
Evidence: M:94 rules that `__vm`, its `snapshot()`, `LENS_CHANGED` and `data-lens-chip` get one vocabulary card in the controller stage, with a version bump, and the gates follow.
What is wrong: the plan contradicts the ruling outright. Its contradiction list (C:493–517) does not mention it, and no card carries the vocabulary bump. The reason given, that the harness reads the name, is an argument from today's placement, which principle 2 rejects (M:17).

**6. The seventeen controller specs of ruling 14 have no row and no card. CONFIRMED.**
Evidence: M:91 assigns to the controller the seventeen specs in `web/reveal/__tests__` and `sdd_send_loss.spec.ts`. The plan names only `reattach.spec.ts` (C:278) and, in passing, `before_turn.spec.ts` (C:485).
What is wrong: these specs are graded inputs for cards 9–14, for example `record_folds.spec.ts`. Their move, their imports and their paths under check 4 are unplanned, and the plan does not say so.

**7. The locked vocabulary folder `web/vm/signals/` has no home. CONFIRMED.**
Evidence: `instrumentation/vocabulary.ts:7` imports `../signals/versions/current.json`. The project's own `CLAUDE.md` names `web/vm/signals/versions/current.json` as the vocabulary. Card 2 renames `web/vm/` to `web/controller/` (C:242). Check 4 bans the string `web/vm/` in every `.ts` file (C:208), and `vocabulary.ts:4` contains it.
What is wrong: either the vocabulary ends up in `web/controller/signals/`, which places it by where it sits and not by what it is, or it is orphaned. It is vocabulary and belongs under `web/vocabulary/`. That needs a row, a card, and the generator path in `scripts/generate_signals.py`.

**8. A shared `RunController` rides on one pane's port. CONFIRMED on the code, INFERRED on the effect.**
Claim: one controller per record root, shared by its panes (C:92, card 19).
Evidence: each pane has its own client, and `releasePaneClient` closes it when the pane goes (`electron_client.ts:124–129`). `PaneRegistry.drop` releases by pane id (`pane_registry.ts:76–83`).
What is wrong: the plan does not say which pane's client a shared controller's `Follower` uses. If it is the first pane's client, closing that pane kills the stream for every other pane on the record. Master ruling 13 (M:90) puts fan-out in the window host, which suggests the client should be per record. The plan is silent.

**9. Modules with no decision and no state break principle 3. CONFIRMED from the plan.**
`input/input_types.ts` (C:79) and `catalog/catalog_types.ts` (C:90) list "none" for both the decision and the state. M:20 says such a module merges into its caller. `catalog/topology_studio.ts` (C:91, 62 lines) hides only "validate before build". It is shallow, and it is placed by job: posting a spec to build a run is launching a Run, not one of the machine's lists. `session/` is named after the word the master plan replaces with `Run`/`RunRecord` (M:47), though its module is `SessionLifecycle` of "one Run" (C:82).

**10. The plan misquotes the master's TypeScript chain. CONFIRMED.**
Claim: master section 7's chain is "window → editor → views → controller → transport, vocabulary" (C:509–510).
Evidence: M:113 reads "window → editor → views → surface → controller → transport, vocabulary".
What is wrong: the plan's contradiction 4 is half right, since instrumentation and display settings are missing. It drops `surface/`, though.

**11. The generated-file exemption omits `signals.gen.ts`. CONFIRMED.**
Contradiction 5 (C:514–517) names only `language_measures.gen.ts`. `web/vm/signals.gen.ts` is 1,141 lines raw. Card 1 moves it (C:236), and it exceeds 500 whatever the width rule says. Check 3 hides both files by `! -name '*.gen.ts'` (C:205), which goes further than M:12 and M:118 allow. The plan does not state that wider exemption.

**12. The window-editor plan contradicts the controller plan's import rule, and this plan does not flag it. CONFIRMED.**
`window-editor` row `editor/save_before_turn.ts` imports `vm/controller/turns` (window-editor plan line 139), and `surface/` holds "a Run's snapshot" (line 57). The controller plan requires reading through `index.ts` (C:184–186, C:476) and the word `PaneView`. One of the two plans must give way, and neither says which.

**13. Card 7's fix drops a constraint the code states. CONFIRMED.**
`attach.ts:199–201` gives the reason the old rows are cleared before the fetch: otherwise they stay drawn under the new attach for the length of the fetch. "Fetch first, switch on success" (C:303) brings that back. The spec should assert both outcomes.

## Claims checked and found exact

- Ten host interfaces (`host.ts:9–182`), and `controlRow` at 26, 31, 45 and 97.
- 41 forwarding methods (`session_controller.ts:196–238`), and `controlRow` closures at 90, 92, 95 and 104.
- 23 proxies (`pane_registry.ts:125–147`), the pane-keyed map (43), the "one per session" header (5), and `active()` spawning pane 1 (97–101).
- The ack at `stream_fold.ts:274–278`, the turn raise at 280, and `isWrite` at 281.
- The two activity copies (285–309, 310–331), the 1 s reconnect (126–133), and `disconnect` (92–96).
- `attach.ts`: 181 passes `-1`, 185 stops without retry, 202–205 and 223–226, `resetRecord` at 343–351, the clears at 279–280, and `openRecord` at 191.
- The echo match at `rows_turn.ts:44–47` and the warning move at 56–58. The fractional seqs at `rows_turn.ts:164` and `rows_notice.ts:127`.
- The `-now-7` collision between `settings.ts:137` and `picks.ts:66`.
- `TranscriptRole`'s six roles against `types.ts:26`'s nine.
- `language.ts:26–27`'s early return, and `picks.ts:34–36` sending no PATCH.
- The daemon's PATCH accepts `driver` (`routes_edit.py:52, 100`).
- `route_family.ts:115`, the duplicated answer reader (`client.ts:75–95`, `electron_client.ts:67–103`), and `Centre.tsx:72`.
- Widths of 477, 448 and 292 at 100 columns.

## Not read

All of `slash.ts`, `settings.ts`, `rows_tool.ts`, `wire.ts`, `types.ts`, `daemon.ts`, `window_link.ts` and `check-vocabulary-parity.ts`, beyond the lines cited. Nothing in `substrate/`. The harness gates the cards name, none of which was confirmed to exist. The other layer plans, apart from grep hits in the window-editor and test-harness plans. The synthesis reviews. Each target module's line estimate was not checked.
