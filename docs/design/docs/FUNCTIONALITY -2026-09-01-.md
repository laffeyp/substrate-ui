# FUNCTIONALITY.md — the interaction checklist

*Every interaction the prototype owns, with the version that introduced it and where it lives. Purpose: any suspected regression is a two-minute check against this list plus a diff against the owning version's file — never archaeology. Update this file in the same round as any prototype change (D25 parity discipline applies to functionality too). Current: Prototype v6 · checkpoint 2, 2026-08-31.*

Legend: ✓ = present in v6, verified this round · file = the version whose implementation is the reference if v-current breaks.

## Levels & keyboard

| # | Interaction | Since | ✓ |
|---|---|---|---|
| 1 | ⌃` toggles terminal ⇄ reveal (button + keyboard; label names the next stop) | v1 | ✓ |
| 2 | esc dismisses in order: menus/dialogs → surfaces | v3 | ✓ |
| 3 | ⌘D / ⌘⇧D split (once the preview has click-focus) | v4 | ✓ |
| 4 | Tweaks: columns / rows / view drive splits & level without keyboard (apply-on-change only — must never fight the buttons) | v6 | ✓ |

## Panes & sessions

| # | Interaction | Since | ✓ |
|---|---|---|---|
| 5 | Split creates a session (auto-named, inherits workspace as worktree) | v4 | ✓ |
| 6 | Focus follows click; focus = BRIGHTNESS (unfocused panes dim, Ghostty-style; no outline) | v4/v5, v6 | ✓ |
| 7 | Inline rename: double-click name · ↵ commits · esc cancels | v4 | ✓ |
| 8 | Identical full header per pane at EVERY width — records · studio · ⌃` never removed; ladder compresses (gap, ⌥ glyph, bare ⌃`, name floor); only the driver chip yields <340px | v5, fixed v6 | ✓ |
| 9 | Per-pane driver ▾ dropdown (real option set; patches that pane) | v4 | ✓ |
| 10 | Per-pane ⌥ worktree popover (path · shape · branch · frozen at seq 1) | v4 | ✓ |
| 11 | records / studio / ⌃` reveal act on the pane whose header was clicked | v5 | ✓ |
| 12 | Drag pane boundaries to resize (bare boundary — hover cursor, no handles) | v6 | ✓ |
| 13 | Drag ⠿ grip onto another pane to swap | v6 | ✓ |
| 14 | Sessions persist when their pane closes (registry); splits appear in records; rename syncs there | v6 | ✓ |
| 14b | New panes open as preset mock sessions WITH transcripts; every pane has a real typeable prompt (↵ appends to that pane) | v6 | ✓ |
| 14c | Tweaks: columns/rows/view/type-size (±50%); tweak splits never steal focus | v6 | ✓ |
| 15 | Single pane: one full header carrying the lights, no strip; >1 pane: blank lights strip | v5 | ✓ |

## Terminal

| # | Interaction | Since | ✓ |
|---|---|---|---|
| 16 | Prompt-line router: type `/` → real slash inventory grows upward; /list → records · /studio → studio; others fill the prompt | v1 | ✓ |
| 17 | ↵ sends (appends with the honest no-daemon note) | v3 | ✓ |
| 18 | Delegate line click-expands the child inset; folds back to one line; earlier children stay folded | v1/v3 | ✓ |

## Revealed view

| # | Interaction | Since | ✓ |
|---|---|---|---|
| 19 | Lens chips: stream+graph · i/o · structure · scene | v1 | ✓ |
| 20 | all / app granularity toggle (lifecycle events hidden as a view choice) | v3 | ✓ |
| 21 | ⇅ / → graph direction toggle — the side graph is PINNED above the stream (its own ↔ scroll; lane labels as words over fading content; model lane one span per D29) | v1/v3, v6 | ✓ |
| 22 | Click a stream row → inspector attaches under it; click again closes; lane tracks continue through the inset | v2 | ✓ |
| 23 | Side-graph bars are clickable (same element as the row) | v2 | ✓ |
| 24 | Reveal follows the FOCUSED pane (transcript, chips, minimal record for fresh sessions) | v4/v5 | ✓ |
| 25 | Revealed header driver ▾ + ⌥ popover are LIVE, bound to the focused pane (was static v5–v6-early: the one regression that shipped) | v6 | ✓ |
| 26 | Drag the transcript/machinery boundary to resize (bare boundary) | v6 | ✓ |
| 26b | Stream ↕ and side-graph ↔ scroll TRACK each other (one seq axis, both directions, feedback-guarded) | v6 | ✓ |
| 27 | Delegate click-through works in the revealed transcript too | v3 | ✓ |

## Surfaces

| # | Interaction | Since | ✓ |
|---|---|---|---|
| 28 | records: workspace-grouped; dynamic session rows (open-in-pane vs no-pane); assay click-through | v2/v6 | ✓ |
| 29 | assay board: bars, verdict words, banners | v2 | ✓ |
| 30 | studio form: every field edits; add/remove producers · views · triggers · routes; initial toggles; termination selector + params; responder switch + seed/model | v3 | ✓ |
| 31 | studio validate / build & launch: real checks over the authored state (unknown starts/view, no initial, kind neither consumed nor terminal) | v3 | ✓ |
| 32 | studio canvas: cards drag; edges + labels + slot nodes re-route live; form⇄canvas one state | v3 | ✓ |
| 33 | Surfaces toggle back (click again or esc) to wherever you were | v3 | ✓ |

## Chrome rules under test

| # | Rule | Since | ✓ |
|---|---|---|---|
| 34 | Labels never wrap (shrink → ellipsis → tooltip); prose wraps | D32 | ✓ |
| 35 | No narration chrome; hints in tooltips only | D40 | ✓ |
| 36 | One status dot per header (the logo dot); no cost display anywhere | D31/D45 | ✓ |
| 37 | Logo dot = session status (dim parked · blue running · red failed) | D31 | ✓ |

## Known-not-implemented (by design, not regressions)

Drop-on-half re-split and divider mechanics beyond drag-resize (D39 destination) · editor level / media modes (speculative, sheet turns 16–17) · mobile (turn 18) · rename-existing daemon endpoint (FD-1) · real daemon wiring (D60 production step).


## Prototype v7 parity (2026-09-08) — turns 19–20 in the working prototype

Wired and testable:
- [x] ⌘D / ⌘⇧D split → the fresh pane IS the workspace picker (19a): recents + typed path, ↵ binds + starts; the session appears in records only after bind (D66f); one bind rule — repo ⇒ worktree, else flat (D68)
- [x] Delegate descend (20a): "· descend ⏎" on the ⑂ line → child-only view, depth-hued prompt ("message reviewer-a"), crumb path above the prompt, esc climbs one level; messages queue "delivers at the child's next park"
- [x] Depth 2 (20b): reviewer-a's verifier line descends again — deeper violet, non-talkable (no prompt box), carries the 19j depth-cap refusal line
- [x] Nested descent (20d/e): settings toggle keeps the dimmed parent text around the child
- [x] Fan-out (20g): "⑂ delegate → 3 children" expands to the child list; click a row to descend (floor_a talkable, b/c watching)
- [x] ⌘F find, transcript scope (19k/19l): matched lines full, rest dim to .3, in terminal AND revealed views; esc closes
- [x] Settings ⌘, (19c): appearance / type size / nested descent / bindings
- [x] /export → export-record dialog (19f); /exit → end-session confirm → SessionEnded + finalised footer (19g)
- [x] First run (19m) and rate-limited (19i) as Scenario tweaks (firstRun, simulateRateLimit)

All wired (2026-09-08, second pass):
- [x] Stream-scope find (19h): scope follows focus — click the stream lens and the find bar's scope moves to it (matching events highlighted, rest dim to .3); click the transcript back
- [x] ↑↓/↵ keyboard walk of the fan-out list; selection highlights, ↵ descends
- [x] Descend from the revealed view: the ⑂ line's "· descend ⏎" works at both levels; the revealed transcript pane becomes the child (crumbs + depth-hued prompt), stream stays live (19l composition)

Genuinely build-phase (not prototype-expressible):
- [ ] Native macOS menu bar — a browser page cannot own the system menu; MENU-BAR doc is the spec
