# SUBSTRATE SHELL — DESIGN HANDOFF

*Checkpoint 7 · 2026-11-05. The complete design package for the substrate shell: the session-driver UI that replaces the current substrate-ui front end. Produced by the Architect and an agent, using the sdd-kit-2 working method. The build phase starts here, with the Vocabulary Session and sprint cards.*

## The governing principle (read first)

substrate is a **cockpit for directing a model**. You direct; the model does the work; the loop is **prompt → response → see the action take place in the UI → prompt again** (D90, D91).
- **The prompt is primary.** The substrate terminal is in every view.
- **Tool parity.** Every view action has a model tool behind it (D92).
- **The UI follows the tools.** It updates live as the tools run (D93).
- **Data and metadata, side by side.** The work and its record are shown together.
- **By hand is secondary.** Editing directly is always possible and never the primary use.

## What is in this folder

- **sheets/** — the design document as full-size authored frames, newest turn on top. Current: **`Substrate Shell Directions v11.dc.html`**. Earlier versions v1–v10 are kept, nothing deleted. `support.js` and `ios-frame.jsx` sit beside them.
- **prototypes/** — the clickable app. Current: **`Substrate Prototype v7.dc.html`**. Versions v1–v6 are kept, with `support.js`.
- **docs/** — every written document, dated in its title (see Reading order).
- **assets/** — mascot and art the sheets reference.
- **fixtures/** — real `.record` directories the prototype reads (delegate, child, failed, paused, solo chat).
- **tools/** — the generators behind data-true frames: `lang-data.js` (an exact port of the PageHinkley drift detector) and `lang-views.js`.
- **BLACKBOARD.md**, **KIT_DIARY.md** — the sdd-kit-2 working files.

Open any `.dc.html` file directly in a browser; it needs only the `support.js` beside it.

## Reading order

1. **`docs/DESIGN-SPEC -2026-11-04- r6.md`** — the current spec:
   - §0 the cockpit principle and tool parity
   - §1–3 identity, sessions, panes
   - §4 views (no cycle: esc pane · ⌃` reveal · ⌘⇧E editor · ⌘1–⌘4 records, studio, assays, planning)
   - §5 editor modes and inspectors
   - §6 surfaces and planning
   - the keyboard map
2. **`docs/DESIGN-DECISIONS -through 2026-11-04-.md`** — D1–D98 with reasoning; superseded paths kept in place. The earlier `-through 2026-09-01-` file is the historical copy.
3. **The sheet, v11:**
   - turn 15 first: the locked core catalog;
   - then turns 19–26: the work since the lock;
   - then downward for history.
4. **The prototype, v7:** drive it. ⌘D splits, double-click renames, swap a driver, ⌃` reveals, click stream rows, open records and studio, type `/` in the prompt.
5. **The research documents:**
   - `EDITOR-INSPECTOR-PLAN-RATIONALE -2026-11-04-.md` — views, layout and inspector contents, each choice tied to published research.
   - `PLANNING-TOOLS-FEATURE-ANALYSIS -2026-11-04- r2.md` — the planning process from its sources; a feature inventory of Jira, Azure Boards, Linear, GitHub Projects, YouTrack and Shortcut; the distilled concept set.
   - `DISPLAY-EMULATION-AND-SKINS -2026-11-04-.md` — CRT, film and modern-panel emulation and skins, with the published data each model is computed from.
6. **Reference specs:** `FUNCTIONALITY`, `PANE-MECHANICS`, `APP-ARCHITECTURE`, `MENU-BAR` (all 2026-09-01), `P-DATA-AUDIT` (2026-09-03), and `WINDOW-STRIP-EXPLORATION` (2026-08-31; one worked exploration).

## The sheet, turn by turn (v11)

| Turn | Content | Status |
|---|---|---|
| 26 | Display emulation and skins: subtle CRT default; display families (CRT, film stocks, modern panels) computed from published data; the skin editor (substrate inside substrate, colour or image fill per surface) | speculative |
| 25 | Planning: roadmap → requirements → breakdown → estimates → sprint cards → board, each step a file the session drafts and you approve; Jira mirror | speculative |
| 24 | The editor view: inspector per file type (common spine: activity, history, info), the views diagram, quick open, search view, add-to-message chips | speculative |
| 23 | Language as a stream: ribbons, bars and deviation views | designed |
| 22 | Language measurements: the locked bar line (named settings with ↑/↓), short session, explanations | bar line locked |
| 21 | Session transparency: tool rows with arguments and ◂ cards, interrupt | designed |
| 20 | Talking to delegates: descend, depth hue, delegate to many | designed |
| 19 | Round-2 gaps: workspace binding, first run, find, dialogs, engine states | designed |
| 17–16 | Editor modes and editor level (first pass; right column superseded by turn 24) | superseded in part |
| 15 | **Design lock: the whole core app, every state** | **locked** |
| 1–14 | History, append-only | audit trail |

## The boundary

- **Locked (build-ready):** sheet turn 15 / prototype v5–v7 core. This covers:
  - panes are sessions;
  - identical pane headers plus the lights strip;
  - the reveal;
  - the lenses: stream+graph, i/o, structure, language, scene;
  - inspector anchoring;
  - the records, studio and assays surfaces;
  - the delegate lifecycle;
  - palette, type, logo;
  - the no-wrap and no-narration rules.

  The 22b bar line is locked (D79).
- **Designed, not yet ratified:**
  - the editor view and its inspectors (D81–D85, D94);
  - views by key, with no cycle (D86);
  - planning (D89);
  - display emulation and skins (D95–D98);
  - turns 19–23.
- **Not in the prototype yet:** D81–D98.

## Correctness contract

Everything shown must exist in substrate or substrate-ui source, in their process files, or in the ratified specs (D6):
- tool rows use real tools;
- numbers appear only when computed from the files;
- example data is labelled where it is illustrative;
- media are real renders (D83);
- display models cite their data (DISPLAY-EMULATION-AND-SKINS §8).

## Parent documents

- `current-design-direction/product-spec/PRODUCT-SPEC-2026-08-17-round12.md`
- `current-design-direction/tech-spec/TECH-SPEC-2026-08-25-round6.md`

Where they conflict, this package supersedes PRODUCT-SPEC §13's two-view UI shape. It does not touch pieces A–F of the build queue.

## Build entry

1. **Vocabulary Session** (sdd-kit-2 `grammar/BOOTSTRAP.md`):
   - lock the UI vocabulary, including the planning concept set (PLANNING-TOOLS-FEATURE-ANALYSIS §4);
   - lock the view names.
2. **Sprint cards** against the locked core first: shell, panes, reveal, lenses. Then, one card each:
   - the editor view;
   - planning;
   - display emulation.
3. **Kernel-side cards these designs imply:**
   - planning fields on sprint cards (estimate, rank, epic, requirements, assignee), which changes the kit's SPRINT_CARD template;
   - any view action that still lacks a model tool (D92).
