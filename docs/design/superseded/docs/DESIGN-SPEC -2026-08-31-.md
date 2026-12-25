# SUBSTRATE SHELL — DESIGN SPEC (round 1 · checkpoint 2, 2026-08-31)

*The coherent design specification for the substrate shell, sitting beside `current-design-direction/product-spec/PRODUCT-SPEC-2026-08-17-round12.md` and `tech-spec/TECH-SPEC-2026-08-25-round6.md` as their design counterpart. The decision trail lives in DESIGN-DECISIONS.md (D1–D53); this document is the consolidated current state. Sections marked SPECULATIVE are past the turn-15 lock (D47) and not yet ratified for build. Artifacts: sheet = `Substrate Shell Directions v3.dc.html` (turn 15 = the locked catalog), prototype = `Substrate Prototype v5.dc.html`.*

## 1. What the shell is

A native-feeling program, not a terminal emulator and not an IDE: the session driver for substrate. At rest it is one calm terminal-looking surface you type into; everything else — the record machinery, the surfaces, the editor — is revealed or summoned, never ambient. The UI is a pure lens over substrate records and the session API; it owns no state (D1, D2).

## 2. Identity

- Logo = the wordmark: `substrate` in the system mono, weight 600, + one dot. The dot IS the session status: blue running · dim parked · red failed. No glyph mark; one status dot per header (D31).
- Palette (D7): ground #212327 · raised #2a2d33 · sunk #1a1c20 · select #2e3138; text #d7dade / #9aa0a8 / #62676f; ONE ui accent #82a5c8 (steel blue); #c26058 failed only. No yellow, no gold, no green, ever. Success is silence. Event-kind syntax hues (data only): ToolCall #a08fc9 · ToolResult #7fb3b8 · FinalAnswer #88b0d0 · TriggerFired #c9a0b8 · Park #82a5c8.
- Dividers by surface value, hairlines rgba(255,255,255,.055) only between equal surfaces (D8). Type: system mono only (D9). Labels never wrap — shrink by priority → ellipsis → tooltip; prose wraps (D32). No narration chrome; behavior hints live in tooltips (D40). No cost/spend/money display anywhere, ever (D45→D46 note).

## 3. Sessions, windows, panes

- Session creation IS splitting: ⌘D right, ⌘⇧D down, up to 8 panes (4×2) per window; new windows likewise. No tabs (D44). A new pane inherits the focused workspace (repo → worktree on `substrate/<name>`, dir → flat, blank → sandbox); `/workspace /name /isolate /bundle` queue create-time params (D35). Destination mechanics: full iTerm/Ghostty pane behavior — drag to reorder, drop-on-half to re-split, drag dividers (D39, not yet modeled).
- Names: auto short-id default, inline rename (double-click, ↵/esc). FD-1: renaming an existing session needs a new daemon endpoint (D36).
- Headers: single pane = ONE full header carrying the lights; split = a blank lights-only strip + identical full headers per pane (logo·status, name, driver ▾, ⌥ worktree, records · studio · ⌃`); full-window states (reveal, surfaces) get the full-window header (D42, D43, D46). Width ladder: <480px pane drops label words; <300px drops the driver/⌥ chips; glyphs never clip.
- Driver ▾ swaps mid-session (PATCH /api/session {driver}, same wire as /model — D37). Workspace is read-only after create (frozen at seq 1); its chip opens an informational popover (D33).

### 3.5 The collection — the meta-level (D57)

The whole-UI configuration is itself an object: windows (⌘N adds one, terminal state), pane grids, pane→session bindings, levels, lens choices, collapsed states, focus. It is called the **collection** — the set of windows, panes, and sessions you have gathered, as you left them. Not "workspace": that word belongs to a session's directory. Quitting or closing is always safe: relaunch restores the collection exactly — panes rebind to their sessions, which were parked runs on disk all along (record + manifest survive the daemon itself dying). A terminal loses your terminals on quit; substrate must not. The collection persists client-side as layout config + session ids; nothing about it is run state.

## 4. The levels (⌃` cycle)

terminal (most collapsed) → reveal → editor "full" (most expanded) → terminal. One button; its label always names the NEXT stop (D48). The reveal always acts on the focused pane, full-window, losslessly.

- **Terminal**: transcript + prompt. The prompt line is the router: `/` grows the real slash inventory upward — no floating palette (D3). Delegate calls render as ⑂ lines; the live child opens as an attached inset (own record id, depth n/2 — engine cap 2, nesting stops there but click-through never does), folds to one line on answer (D38, D41).
- **Reveal**: transcript left; right pane = the lenses: stream+graph (default) · i/o · structure · scene, with all/app granularity toggle and ⇅/→ graph direction toggle. The down graph is a sequence diagram: lanes per producer KIND, bars are call spans (ToolCall→ToolResult), horizontal connectors are the messages, sub-tracks appear only under real concurrency; width = max concurrency, never run length (D26–D30). The inspector attaches to the clicked row/bar (click again closes), renders the real anatomy: badge · schema · time · producer · content blocks · payload JSON; provenance is labeled CAUSED BY → LEADS TO (D11, D22).
- **Editor (SPECULATIVE, D48–D53)**: explorer left rooted at THIS session's workspace (modified dots from the worktree diff), center editor (splittable is OFF at this level — splits only at the tiled level), substrate terminal as the bottom panel (collapse hides history only; the input never disappears), machinery pane right (same lenses), everything collapsible with labeled affordances.

## 5. Editor modes (SPECULATIVE)

What the center shows are MODES, not levels (D49): code · documents · images · video · plain shell.
- **Documents**: WRITE mode default — looks and edits like a document, markdown underneath always; `source` is one toggle (D52). Never raw-first.
- **Images**: open in place like any file; crop / resize / annotate / convert (webp·jpg·ico·pdf) / analyze (histogram · stats · EXIF) / "ask the session"; converted files write beside the original and land on the record (D50).
- **Video**: a basic but real editor — transport, scrub, timeline with in/out handles, split-at-playhead, cut list, ffmpeg export. Dragging a handle and telling the session "cut the dead air between 0:41 and 1:02" are the SAME operation; the timeline and the record agree by construction (D50).
- **Plain shell**: the user's own shell as a tab beside the substrate terminal (⌘⇧T), rooted at the workspace; pure commodity (D49).
- **Scope** (D53): IN — search (global + in-file), vim/nano bindings, the above modes. OUT — debugger, source-control UI, containers, language plugins, extensions. The bar: nobody flees to VS Code mid-session.

## 6. Surfaces (a different axis from the levels)

records (grouped by workspace; sessions with nested children; the raw pile collapsed) · assays (the scientific surface — arms × cases × trials, preregistration gates, verdict words, loud red where the data can't speak) · studio (form ⇄ canvas topology authoring at full parity with web/studio.html: producers/views/triggers/routes/termination, responder + seed/model, validate / build & launch). Summoned by header words or `/list` `/studio`; esc (or click again) returns to where you were (D5, D24, D27, D28).

## 7. Correctness ground rules

Every command, event kind, term, and number shown must exist in substrate/substrate-ui source or the ratified specs (D6). Slash inventory, session Structs, assay statistics, delegate fold-back semantics, workspace shapes, studio endpoints: all verified against source this round. Functional divergences get logged (FD-1: rename-existing-session endpoint) — never silently designed around.

## 8. Keyboard map (current)

⌃` cycle levels · ⌘D split right · ⌘⇧D split down · ⌘⇧T plain shell tab (SPECULATIVE) · esc back (dialogs → surfaces) · ↵ send · double-click rename · / router.

## 9. Production & mobile (D60–D61)

The prototype is React in one file (template + state class); production lifts it into a typed React codebase and wires the session API/SSE in place of fixtures. Prototype v6 carries the real pane mechanics (drag-resize gutters, grip drag-reorder). Mobile (SPECULATIVE) is a native app that SYNCS state — sessions travel, you read records and send turns; windows/panes/collection/editor stay on the desktop; tiling becomes a session stack and lenses become full-screen pages (sheet turn 18).

## 10. Open questions

Strip contents beyond the lights stay blank until earned (D46; exploration doc on file). Pane drag mechanics (D39). Editor-level build order and which mode ships first. Session-application tool brainstorm (what the session topology should expose so the editor modes stay thin lenses) — next working session.
