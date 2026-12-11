# GAPS — surface cards (controller, window-editor, electron-main)

Each "?" in `BREAKDOWN-2026-12-10-master-refactor-surface.tsv`, with the plan line that leaves it open.

1. **controller 16, needs.** The hosts-and-workspace card that ships the "a file changed" predicate is unnamed. Controller plan line 505: "Before card 16: one predicate "a file changed" over an Event, in a module `web/controller/` may import."
2. **controller 18, needs.** The daemon card for the View route (turns, run graph, language view by record root) is unnamed. Controller plan lines 498-500.
3. **controller 20, needs.** The test-harness card that replaces the `window.__vm.<action>` calls is unnamed. Controller plan line 523; card text line 456-457 ("once the harness and the window call `registry.active()`").
4. **controller 21, needs.** The orchestration card that puts `Run` and `ParentLink` on the wire is unnamed. Controller plan lines 465, 501-503.
5. **window-editor W3, needs.** The orchestration card fixing the manifest field names of a Run's initials is unnamed. Window-editor plan line 574 ("Field names follow the kernel's `SessionManifest` (section 5)") and 707-708.
6. **window-editor E1, needs.** The hosts-and-workspace card that puts the Workspace id on the wire is unnamed. Window-editor plan lines 631, 703-706.
7. **window-editor D1, needs.** The daemon's PUT `/file` default codec must be confirmed; no card named. Window-editor plan lines 655-656, 709-710.
8. **window-editor D7, checks.** The card names no spec or gate. Window-editor plan lines 689-691.
9. **electron-main M13, needs.** The hosts-stage card on whether the service host writes its own trace is unnamed. Electron-main plan lines 220-223, 299-300.
10. **electron-main D5, needs.** The controller card that deletes the `open-record` and `close-window` branches of `web/reveal.ts` is unnamed; no controller card in the controller plan does it (and `web/reveal.ts` moves in window-editor M7). Stage assigned 9* on that basis. Electron-main plan lines 275-278.
