# THE EDITOR VIEW, THE INSPECTOR AND THE PLAN SURFACE — design rationale (2026-11-04)

*The reasoning document for sheet turns 24–25 (Substrate Shell Directions v7). It records what was chosen, what it rests on (published research and established precedent), and what was rejected. Decisions are numbered as in DESIGN-DECISIONS (D81–D87). Where a choice rests on precedent rather than research, it says so.*

---

## 0. The governing principle (D90, D91)

The views below are a cockpit, not a workbench. The person directs a model; the model does the work; the loop is prompt → response → see the action take place in the UI → prompt again. Each view is judged by one test: after a prompt, can the person see the result, and how it was produced, without asking? The data (files, media, cards, runs) and the metadata (events, tool calls, arguments, seqs, authors, timings, settings) are shown side by side. Editing by hand is always possible and never the primary use. It implies tool parity (D92): everything a view lets a person do by hand, the model can do through a tool whose calls land in the record — that is what the view reads to show the action. The tools drive the UI state as they run (D93): each tool event moves the view live, and when the person is looking elsewhere the change is marked where it happened instead. This is why the inspector carries Activity and History (what the session did to this file, and when), why every planning step shows the terminal that produced it, and why controls send requests to the session instead of acting directly.

## 1. Scope

Three things are designed here:

1. **The editor view** — a file explorer, a central editor, the substrate terminal below, and a right column. Reached from the pane by its own key.
2. **The inspector** — what the right column shows for each kind of file, and how its sections are ordered.
3. **The plan surface** — roadmaps, cards and the board, read from the repository's own kit files, with an optional Jira mirror.

Out of scope, per D53: debuggers, source-control UI, language servers, extensions.

---

## 2. Views, not levels: the pane is the base view (D86)

**Decision.** There is no cycle and no notion of "levels". The **pane** (the substrate terminal) is the base view. Every other view has its own key, goes straight there from anywhere, and the same key or esc returns to the pane:

| View | Key | What it is |
|---|---|---|
| pane | esc | the substrate terminal — the base view |
| reveal | ⌃` | the pane with the record (all five lenses) beside it |
| editor | ⌘⇧E | explorer · editor · terminal below · inspector right |
| records | ⌘1 | the records surface |
| studio | ⌘2 | the studio surface |
| assays | ⌘3 | the assay surface |
| plan | ⌘4 | the plan surface (⌘4 was freed when collections became ephemeral, D68) |

Inside the editor view, ⌃⇧` swaps the right column between the inspector and the record. That is a toggle of one column, not a view.

**Why — research.**
- **Modes and predictability.** Raskin (*The Humane Interface*, 2000) argues that a gesture whose effect depends on hidden state causes mode errors; a cycle is exactly that, because what ⌃` does depends on where in the cycle you are. A key that always means the same view removes the hidden state.
- **Cost of reaching a view.** The Keystroke-Level Model (Card, Moran & Newell, CACM 23(7), 1980) prices each keystroke and each mental act of checking state. With n views in a cycle, reaching a given view takes on average about n/2 presses plus a check of where you are after each; a direct key takes one press and no check.
- **Novice to expert.** Cockburn, Gutwin, Scarr & Malacria (ACM Computing Surveys 47(2), 2014) review how people move from menus to shortcuts: the transition depends on the shortcut being visible where the novice already looks (menus, tooltips) and on stable, rehearsable mappings. Hence every view key is listed in the View and Go menus (D63) and in the header chip, and never changes meaning.

**Why — precedent.** VS Code (⌘⇧E explorer, ⌘⇧F search), Xcode (⌘0 navigator, ⌥⌘0 inspector, ⇧⌘Y debug area), Finder and browsers (⌘1… for places). None of them cycles through workspaces with one key.

**Rejected.** The ⌃` cycle terminal → reveal → full (D48) and its "the button names the next stop" rule. Superseded.

**Header chip.** It names the way back, not the next stop: "⌃` reveal" in the pane, "⌃` pane" in reveal, "⌘⇧E pane" in the editor, "esc pane" on surfaces.

---

## 3. The layout of the editor view

**Decision.** Three columns and a bottom panel: navigator left (files · search · open · activity), editor centre, inspector right, the substrate terminal below. Each collapses to a labelled rail (D51). The terminal can dock bottom (default) or right; the sides can swap; widths are remembered per mode.

**Why — research.**
- **Overview, then detail.** Shneiderman's "visual information-seeking mantra" (overview first, zoom and filter, then details on demand; IEEE VL 1996) maps onto the columns left to right: the navigator is the overview and filter, the editor is the zoomed object, the inspector is details on demand for what is selected.
- **Navigation is most of the work.** Ko, Myers, Coblenz & Aung (IEEE TSE 32(12), 2006) observed developers on maintenance tasks spending about a third of their time on the mechanics of navigating between code fragments. Hence quick open (⌘P), workspace search as a first-class view, and the activity view that lists what the session touched — each removes navigation steps.
- **Information scent.** Pirolli & Card's information foraging theory (Psychological Review 106(4), 1999) holds that people follow cues that predict where information is. The navigator's tabs and the inspector's section headers are those cues; they use the same words everywhere.

**Why — precedent.** Xcode is the closest match (navigator · editor · inspector · bottom area, each toggled by one key). VS Code (activity bar, primary and secondary sidebars, a movable panel), JetBrains (tool windows on three edges), Nova and Zed (stacked collapsible sections; terminal docks bottom or side) were also compared. The text tab row follows the app's own lens row rather than VS Code's icon bar, to stay text-first.

**Rejected.** An icon activity bar (icons would be the only non-text navigation in the app); splitting inside the editor view's terminal (D49c).

---

## 4. The inspector: what goes in it and in what order

### 4.1 The rule

**Decision.** The right column shows what an ordinary program for that file type shows there, then a common spine, in the same order everywhere:

1. **Mode sections** — the controls of that file type (below).
2. **Find / replace** for text modes.
3. **Activity** — this file in the record: each turn and seq where the session read or wrote it.
4. **History** — every edit, "by hand" or "by the session · seq N", with step-back.
5. **Info** — path, size, modified, and the format facts of the type.

Sections collapse (▾/▸); the sheet draws them open.

**Why — research.**
- **Task context.** Kersten & Murphy's Mylyn study (FSE 2006) showed that ranking the files and elements a task has touched, and showing those first, measurably improved programmers' edit ratio. Activity is that idea with exact data: the record already holds every ToolCall with its file path, so nothing is guessed.
- **Hidden dependencies.** Green & Petre's cognitive dimensions of notations (JVLC 7(2), 1996) name hidden dependencies — links between parts that the notation does not show — as a main source of error. The link between a file and the session that edited it is such a dependency; Activity and History make it visible.
- **Mixed-initiative control.** Horvitz's principles of mixed-initiative interfaces (CHI 1999) ask that automated actions stay visible, attributable and reversible. History lists every edit with its author and steps back through them; document suggestions (open list) are the same principle for prose.
- **Stable positions.** People find controls faster when their positions do not move (spatial memory; the expertise transitions reviewed by Cockburn et al. 2014). The spine is always last and in the same order, so the eye learns where Activity is regardless of mode.
- **Progressive disclosure.** Mode sections first, the common spine after, all collapsible: the frequent controls are on top and the rest a click away (Nielsen, "Progressive Disclosure", 2006).

### 4.2 Per mode — what and why

| Mode | Sections | Precedent |
|---|---|---|
| Code | outline · changes in this file (hunk, author, seq) · find / replace · spine | Xcode and VS Code outline; the gutter diff of every editor |
| Documents | outline · paragraph styles · selection formatting · document · find / replace · spine | Google Docs and Pages: styles over raw markup (D52) |
| Images | tools (crop, resize, annotate, convert, analyze) · adjust (exposure, contrast, saturation, temperature) · info · history · activity | Preview, Lightroom and Photoshop's adjustment panels |
| Video | clip (name, in, out, duration, speed, volume, fades) · edits with authors · export · activity · info | the clip inspector of Final Cut Pro and DaVinci Resolve |
| Audio | selection (in, out, gain, fades) · effects chain from plugins scanned on the Mac · file loudness · activity · history | Audacity and Logic's region and insert panels |
| Design | element (path, text) · type · box · comments · activity · history · info | Figma's properties panel |
| Plain shell | none; the column follows the editor's file | Terminal and iTerm have no inspector |

### 4.3 One list of hands

Whatever an inspector can do, the session can do through tools (bash with magick or ffmpeg, edit_file, write_file), and both kinds of edit land in the same History with their author. This generalises D54. It follows from Horvitz (1999) and from the product's own rule that the record is the truth.

---

## 5. Planning (D89 — supersedes D84's plan surface)

### 5.1 The sequence

Planning follows the standard software-engineering sequence. Nothing here is new; the surface shows each step as a file and drafts each from the one before.

1. **Roadmap** — a prose document: why, what will be done, what is out of scope, order and risks. The product roadmap of any product team.
2. **Requirements** — drawn from the roadmap and a read of the existing system: numbered, typed (functional, non-functional, constraint), each with its source and what the code does today. Requirements engineering; traceability starts here.
3. **Breakdown** — the work breakdown structure: epics from the roadmap's sections, work items under them, each with the files it touches, the requirements it meets and what it comes after.
4. **Estimates** — each work item sized in story points (1, 2, 3, 5, 8); 5 and over is split or justified.
5. **Sprints** — the work turned into executable units. SDD's variant (sdd-kit-2): one sprint card per work item, ≤2 files, one concept, with scope, context files and its contracts; numbered in dependency order. A Scrum team would instead group items into a time-boxed sprint backlog; both come from the same breakdown.
6. **Board** — execution: the plan's cards by status (Kanban's visualised workflow); build from a card; the Architect closes cards.

Then review: the kit's signal report and grading, outside this surface.

### 5.2 How the steps relate

Each step is derived from the previous one and approved before the next is drafted. Every downstream item traces back: a card names its work item, which names its requirements, which name their section of the roadmap. The board is a view over the cards' statuses; it holds nothing of its own.

### 5.3 Files

All of it lives in the repository under `planning/<plan>/`: ROADMAP.md, REQUIREMENTS.md, BREAKDOWN.md (with estimates), and the sprint cards. The surface is named for the activity: **planning** (⌘4).

### 5.4 Jira

The plan maps onto Jira's objects: the roadmap to a page or epic description, requirements to linked issues, epics to Epics, work items and cards to Stories, points to Story points, depends_on to "is blocked by", statuses to To Do / In Progress / Done / Blocked. A kit sprint is one card, not a Jira sprint; a Jira sprint, if used, groups several cards. Files are the source of truth; Jira changes come back as proposals.

### 5.5 Rejected

Inventing a model of "roadmaps, boards and a plan" as peers (D84): roadmap, requirements, breakdown, estimates, sprints and board are steps of one known process, not parallel objects.

## 6. Correctness rules carried through

- Everything drawn exists in substrate or substrate-ui source, or in their process files (D6). Tool rows use real tools (bash with magick and ffmpeg, edit_file, write_file, build).
- Media examples are real renders: the audio waveform is drawn from samples, per-column min/max with an RMS core (D83).
- Numbers appear only when computed from the files; otherwise they are left out (verifier finding, 2026-11-04).
- Illustrative data is labelled as such on the sheet (25d's drafts, 25f's Jira state).

---

## 7. Open

1. Document suggestion mode; audio transcript and video captions; compare in every mode; per-mode extras (breadcrumbs, folding, rulers, markers, element tree, viewport presets).
2. Whether ⌘⇧E is the final key for the editor view; ⌘4 for plan.
3. The prototype does not yet carry D81–D88.

## References

- Anderson, D. J. (2010). *Kanban: Successful Evolutionary Change for Your Technology Business.* Blue Hole Press.
- Card, S. K., Moran, T. P., & Newell, A. (1980). The keystroke-level model for user performance time with interactive systems. *Communications of the ACM*, 23(7), 396–410.
- Cockburn, A., Gutwin, C., Scarr, J., & Malacria, S. (2014). Supporting novice to expert transitions in user interfaces. *ACM Computing Surveys*, 47(2), Article 31.
- Green, T. R. G., & Petre, M. (1996). Usability analysis of visual programming environments: a "cognitive dimensions" framework. *Journal of Visual Languages and Computing*, 7(2), 131–174.
- Horvitz, E. (1999). Principles of mixed-initiative user interfaces. *Proceedings of CHI '99*, 159–166.
- Kersten, M., & Murphy, G. C. (2006). Using task context to improve programmer productivity. *Proceedings of FSE-14*, 1–11.
- Ko, A. J., Myers, B. A., Coblenz, M. J., & Aung, H. H. (2006). An exploratory study of how developers seek, relate, and collect relevant information during software maintenance tasks. *IEEE Transactions on Software Engineering*, 32(12), 971–987.
- Nielsen, J. (2006). Progressive disclosure. Nielsen Norman Group.
- Pirolli, P., & Card, S. (1999). Information foraging. *Psychological Review*, 106(4), 643–675.
- Raskin, J. (2000). *The Humane Interface.* Addison-Wesley.
- Shneiderman, B. (1996). The eyes have it: a task by data type taxonomy for information visualizations. *Proceedings of the IEEE Symposium on Visual Languages*, 336–343.
