# SUBSTRATE SHELL — DESIGN SPEC (round 4, 2026-11-04)

*Supersedes round 3 of the same day. Changes in round 4: §6.1 the plan surface (roadmaps · board · cards · drafts · build · Jira mirror); the header's surface words become records · studio · plan. Sheet of record: Substrate Shell Directions v6 (turn 25; turn 24 with every section drawn open).*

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
- **Editor (SPECULATIVE, D48–D53, amended D81)**: explorer left rooted at THIS session's workspace (modified dots from the worktree diff; ⌘⇧F workspace search at its top), center editor (no splitting at this level — splits only at the tiled level), substrate terminal as the bottom panel (tool rows with arguments and ◂ carets, the locked bar line, a prompt that never collapses). The RIGHT COLUMN is the INSPECTOR for the open file — what an ordinary program for that file type shows there. The record (all five lenses: stream+graph · i/o · structure · language · scene) is revealed into the same column with ⌃⇧`; the label names the next stop ("⌃⇧` record" / "⌃⇧` inspector"), as ⌃` does. Every column collapses to a labelled rail (D51).

## 5. Editor modes and their inspectors (SPECULATIVE, D49 + D81)

What the center shows are MODES, not levels: code · documents · images · video · audio · design · plain shell. Each mode brings its own inspector:

- **Code** — outline (classes/functions, current symbol highlighted, line number), CHANGES IN THIS FILE (each hunk vs main with its author: "by the session · turn 9 · seq 231 edit_file" or "by hand"), find in file (⌘F). vim/nano bindings; status line "-- NORMAL -- · file · line:col · +2 −1 vs main".
- **Documents** — write mode by default (D52; markdown underneath, "source" one toggle away). Inspector: outline (headings), PARAGRAPH styles (title · heading · body · quote · code · list; current highlighted), SELECTION formatting (B · I · U · code · link), document (words, saved-as path).
- **Images** — TOOLS (crop · resize · annotate · convert · analyze; crop opens in place on the image, 17c·1), ADJUST (exposure · contrast · saturation · temperature, centered sliders, reset), INFO (size · format · colour space · file size), HISTORY (each step with its author).
- **Video** — single file (D58). CLIP (renameable name, in · out · duration · speed · volume · fades), EDITS (author per edit), EXPORT (format, size, ⌘E). Timeline + transport in the center.
- **Audio** — single file (D58). SELECTION (in · out · gain · fades), EFFECTS (insert chain from plugins scanned on the machine — e.g. Apple's AUNBandEQ / AUDynamicsProcessor / AUPeakLimiter — with on/off), FILE (loudness · peak · saved-as).
- **Design** (D71) — chat left, canvas center, inspector right: ELEMENT (path, text), TYPE, BOX, COMMENTS (a pinned comment goes with the next message).
- **Plain shell** — a tab beside the substrate terminal (⌘⇧T); it has nothing to inspect, so the column keeps showing the file open in the editor.
- **Scope** (D53): IN — search (global + in-file), vim/nano bindings, the above modes. OUT — debugger, source-control UI, containers, language plugins, extensions.
- **One list of hands**: whatever an inspector edits, the session can do through tools, and both land in the same history/edit list with their author (D54 generalised).

### 5.0 The common spine (every inspector, D82)

Every inspector ends in the same three sections, each collapsible (▾ open / ▸ closed with a one-line summary):
- **ACTIVITY** — this file in the record: every turn and seq where the session read or wrote it, taken from ToolCall arguments (read_file · edit_file · write_file · bash paths). ◂ on a row opens that seq in the record. Only substrate can offer this; it ties the file to the session.
- **HISTORY** — every edit, "by hand" or "by the session · seq N", with step-back. Images and video already carried one; code, documents, audio and design now do too.
- **INFO** — path, size, modified; for text, encoding and line endings; for media, dimensions, codec, rate.
Plus, for text modes: **FIND / REPLACE** (⌘F, ⌥⌘F; plain or regex). And **quick open** (⌘P): fuzzy file names from the workspace, modified dots carried over, recent files below; ↵ opens, ⌘↵ opens beside (24i).

### 5.1 The left column and column configurations (D82)

Precedent: Xcode is the closest — navigator left with a tab row, inspector right that follows the file, a bottom area, one key to toggle each. VS Code (activity bar + primary/secondary sidebar + movable panel), JetBrains (tool windows on three edges), Nova and Zed (stacked collapsible sections; terminal docks bottom or side) were the other references.
- **Left column tabs** (text, like the lens row): files · search · open · activity.
  - files — today's explorer, modified dots from the worktree diff.
  - search — workspace find and replace, results grouped by file with line previews, replace one or all (⌘⇧F; 24j).
  - open — what is open in the editor, with modified dots.
  - activity — every file the session touched, newest first (the workspace-wide ACTIVITY).
  Out, per D53: source control, run/debug, extensions, problems.
- **Configurations:** (1) one key each for left column, right column, bottom terminal — each collapses to a labelled rail (D51); (2) terminal docks bottom (default) or right; (3) swap sides; (4) focus — everything collapsed but the prompt (16c); (5) widths remembered per mode and restored with the collection.

### 5.2 Not drawn yet (open list, in order)

1. Document suggestion mode — the session's edits arrive as suggestions to accept or reject; comments pinned to a passage; inline tables, images, links; export PDF · HTML · docx.
2. Audio transcript view (words synced to the waveform; select or cut by words) and video captions — one shared transcription path (the session runs whisper through bash).
3. Compare in every mode — code side-by-side for a hunk, documents inline, images split/onion-skin, video and audio A/B.
4. Per mode: code breadcrumbs, folding, references by name (plain text match); images zoom 100%, rulers/measure, eyedropper, annotate styles, export presets; video markers/chapters, frame stepping, poster frame, waveform under the clip; audio spectrogram, markers, loop region, export formats; design element tree, viewport presets, version compare.
5. Reveal in Finder / open in the default app.

## 6. Surfaces (a different axis from the levels)

records (grouped by workspace; sessions with nested children; the raw pile collapsed) · assays (the scientific surface — arms × cases × trials, preregistration gates, verdict words, loud red where the data can't speak) · studio (form ⇄ canvas topology authoring at full parity with web/studio.html: producers/views/triggers/routes/termination, responder + seed/model, validate / build & launch). Summoned by header words or `/list` `/studio`; esc (or click again) returns to where you were (D5, D24, D27, D28).

### 6.1 The plan surface (D84, SPECULATIVE)

A third surface, summoned like records and studio; every pane header's surface words read **records · studio · plan**. It is a lens over the kit files the project already keeps — nothing is stored elsewhere, every edit writes the file:
- **Sources.** `process/planning/ROADMAP-*.md` (roadmaps, versioned in rounds rN; earlier rounds stay on disk) and `process/sprints/sprint-NNN-*.md` (cards), in every repository the roadmap names (substrate's roadmaps list kernel K-cards and app U-cards). BLACKBOARD.md and KIT_DIARY.md render as documents in their own tabs.
- **Hierarchy.** Roadmap → its cards. A card is the kit's sprint (one card, ≤2 files, one concept). "Epic" = a roadmap; there is no time-boxed sprint in the kit.
- **Left column tabs:** roadmaps · board · blackboard · diary; the roadmap list below, newest first.
- **Roadmap view (25a).** The roadmap opened as the document it is — its own table (Card · What · Closes when) with each card's live status from frontmatter; "then" rows for follow-ons. Inspector: file, round, source, progress, cards per repository, the selected card.
- **Board (25b).** Columns are the statuses the repository actually uses: pending · open · active · halted/held · closed; withdrawn · superseded · reverted hidden behind a count. Dragging a card writes its frontmatter. Inspector checks a card against the roadmap of record (e.g. a card whose depends_on points at a reverted round).
- **Card (25c).** The card opens in write mode like any document. Inspector: frontmatter (id, status, phase, pass_kind, depends_on, roadmap), the SPRINT_CARD review checklist checked against what the card contains (missing sections named; scope is always the Architect's call), the build action, BLACKBOARD mentions.
- **Drafts (25d).** A session writes roadmaps and cards as ordinary files (write_file); they show as unreviewed until the Architect approves each or sends it back with a note. Kit preconditions are flagged (a `bridge` card needs its bridge mapping in WORKING_AGREEMENT.md first).
- **Build (25e).** build ▸ (⌘B) asks the focused session to call the kernel's build tool with `card_file=` (K332): one run in its own worktree on `build/<run id>`, the card as its first message; the run opens a view-only pane beside the caller (U182). The card's status never changes by itself — the Architect closes it.
- **Jira mirror (25f).** One-way by default (files → Jira), Jira status and comments return as proposals accepted on the card. Mapping: roadmap → Epic; card → Story; depends_on → "is blocked by"; pending/open → To Do; active → In Progress; closed → Done; halted/held → Blocked; withdrawn/superseded/reverted → Done (Won't Do). Jira sprints are not mapped. Saving writes the bridge mapping to WORKING_AGREEMENT.md.

## 7. Correctness ground rules

Every command, event kind, term, and number shown must exist in substrate/substrate-ui source or the ratified specs (D6). Slash inventory, session Structs, assay statistics, delegate fold-back semantics, workspace shapes, studio endpoints: all verified against source this round. Functional divergences get logged (FD-1: rename-existing-session endpoint) — never silently designed around.

## 8. Keyboard map (current)

⌃` cycle levels · ⌃⇧` inspector ⇄ record (full level) · ⌘P quick open · ⌘B build a card (plan) · ⌘F find · ⌥⌘F replace · ⌘⇧F workspace search · ⌘D split right · ⌘⇧D split down · ⌘⇧T plain shell tab (SPECULATIVE) · esc back (dialogs → surfaces) · ↵ send · double-click rename · / router.

## 9. Production & mobile (D60–D61)

The prototype is React in one file (template + state class); production lifts it into a typed React codebase and wires the session API/SSE in place of fixtures. Prototype v6 carries the real pane mechanics (drag-resize gutters, grip drag-reorder). Mobile (SPECULATIVE) is a native app that SYNCS state — sessions travel, you read records and send turns; windows/panes/collection/editor stay on the desktop; tiling becomes a session stack and lenses become full-screen pages (sheet turn 18).

## 10. Open questions

Strip contents beyond the lights stay blank until earned (D46; exploration doc on file). Pane drag mechanics (D39). Editor-level build order and which mode ships first. Session-application tool brainstorm (what the session topology should expose so the editor modes stay thin lenses) — next working session.
