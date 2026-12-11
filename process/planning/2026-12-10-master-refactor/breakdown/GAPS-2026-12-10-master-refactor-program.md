# Gaps in BREAKDOWN-2026-12-10-master-refactor-program.tsv

Fields written "?" or otherwise unresolved, with the plan line that leaves them open.

1. **orchestration O-2, needs.** "Needs 5.1" (orchestration plan :271; 5.1 item 1, :439-447) names agent-library public names but no agent-library card id. Written `agent library A*?`.
2. **orchestration O-12, needs.** 5.1 item 5 (:463-464) says pattern modules land in stage 4; no card id. Written `agent library patterns?`.
3. **orchestration O-27, needs.** "Lands in the test harness after the move" (:421-422); no card names the move of `ci.py`. Written `?`.
4. **daemon DM9.4, needs.** Ruling 5 requires `substrate.assay_format` and the research writing `report.json` (daemon plan :274, :336); no building-blocks card id given. Written `building blocks assay_format?`.
5. **daemon DM9.6, writes.** "`tasks`, `runs` ... go to orchestration's `background_work`" (daemon plan :276); the orchestration plan has no `background_work` module. Written `orchestration/?`.
6. **daemon DM18, writes.** "The allowed-roots check goes to orchestration's `records.served_root`" (daemon plan :292); orchestration's `records/` table (:95-97) has no such module. Written `orchestration/records/?`.
7. **hosts workspace H-10, needs.** "Electron main stops making it (electron main plan)" (hosts plan :149); no Electron main card id. Written `electron main ?`.
8. **hosts workspace H-12, needs.** "Needs the daemon plan's append route to honour the id" (hosts plan :153); no daemon card covers the save id. Written `daemon ? (append route honouring save id)`.
9. **hosts workspace H-3, writes.** `harness/fixtures/workspace_walk_cases.json` (hosts plan :73) has no card that creates it; assigned tentatively to H-3 with "?".
10. **Card naming.** Master section 8 (:145, :155-156) names "daemon D19"; the daemon plan numbers it DM19 (:252, :293). The index uses DM ids.
11. **hosts workspace H-13.** Listed as "Removed" (hosts plan :155); no line written. Its spec belongs to O-18 or test harness 1 T16.
12. **daemon DM9.** One card per owner (daemon plan :270); indexed as DM9.1-DM9.8, the numbering the plan itself uses (:63, :64).
