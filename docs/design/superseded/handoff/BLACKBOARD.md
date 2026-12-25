# BLACKBOARD — Substrate Shell (design phase)

*Working scratchpad per sdd-kit-2. Single-writer per section. This project is the DESIGN phase for the substrate shell; "sprints" here are design rounds (checkpoints). The build phase inherits this file.*

---

## Surfaced for review

- **2026-09-01 · comprehension affirmation (design phase):** the Agent affirms the working frame: substrate is the recorded-execution engine; the shell is a pure lens + session driver; every shown command/struct/statistic must exist in source or ratified spec (D6 correctness contract); sheet and prototype stay equal (D25); no narration chrome (D40); identical pane headers (D42).
- **2026-09-01 · HALT-resolved (mobile):** turn 18 redone on real iPhone frames (18d–18h), superseding 18a–c; safe areas, real keyboard, records canon verified, two input levels (D64: voice-first + accessory row). Closed same day.
- **2026-09-03 · verdicts landed (D66):** SQLite; wrapper deferred to build; ⌥; mobile sync-only; 16–17 wait; workspace binding = prompt-line picker with inherit default; rate-limited = transcript event + status dot. Open questions section cleared accordingly.
- **2026-09-01 · observation:** the prototype's registry behavior matched sprint-054's substrate-side SessionRegistry before we knew it existed — the design was derived from the record model, and the code converged on the same shape. Logged as evidence the correctness contract works.

---

## Decisions

*Architect-only. The entries below are the Architect's calls from working sessions, transcribed verbatim-in-substance by the Agent at the Architect's instruction ("make your own blackboard and make those entries"). The Architect owns and may amend them.*

- **2026-08-31** — Project scope: design the substrate shell — a terminal-flavored desktop program (Claude Code ⇄ Claude Desktop midpoint), command-first, machinery hidden until revealed (⌃`), that carries ALL current substrate-ui functionality (session driving, records, assays, studio/topology authoring). Success: a locked design catalog + working prototype + decision trail a build phase can execute without re-litigating. Out of scope: building the production app; changing substrate itself.
- **2026-08-31** — Correctness contract: 100% of shown functionality must exist in substrate/substrate-ui source or ratified specs, even at the design stage. No invented commands, stats, or endpoints.
- **2026-08-31** — Core locks: command-first; very-terminal at rest; record machinery collapsed by default (the Ableton reveal); dark + light; sheet turn 15 = the locked catalog (D47).
- **2026-08-31** — Panes: identical full header per pane at every width (D42); focus by brightness, Ghostty-style, no outlines; no drag handles — grab the header; no hover glow; the lights strip is header-gray and blank.
- **2026-09-01** — One word: the COLLECTION (subsumes layout; "arrangement" is banned vocabulary). Save via Window menu; browse via Go ▸ Collections.
- **2026-09-01** — Ship as web-tech UI wrapped native (VS Code precedent); design for the REAL macOS menu bar; the web prototype never draws a fake one (D63). Substrate imports as a package; no sidecar, no local checkout.
- **2026-09-01** — Mobile: real iPhone frames, fully fleshed mechanical translation (supersedes the first turn-18 attempt).

---

## Built

*One paragraph per design round (checkpoint).*

- **Rounds 1–2 (2026-08-31, sheets v1–v2):** direction exploration → command-first/very-terminal synthesis locked; prompt-line router (no floating palette); summoned surfaces; the reveal. Correctness pass replaced invented slash commands with the real inventory.
- **Rounds 3–8 (2026-08-31, sheet v3 turns 5–15 + prototypes v1–v3):** workspace honesty, tiling model, delegation lifecycle; full-parity studio; stream granularity (all/app); lens set (stream+graph, i/o, structure, scene); turn 15 locked catalog. Prototype reached parity (D25).
- **Rounds 9–12 (2026-08-31, prototypes v4–v6):** pane/session model — identical headers, lights strip, width ladder that compresses (never strips identity), focus-following reveal, drag mechanics (zones + preview), scroll-synced pinned side graph, registry-true session behavior, mock session presets, Ghostty dimming. FUNCTIONALITY.md checklist instituted after repeated regressions.
- **Round 20 (2026-10-13, language measurements):** DESIGN language r2 drawn as turn 22 — 22a the language lens (13 columns, window lines, band, change rule, drift marks, linked selection), 22b the drift-only bar-line indicator with hover, 22c the median short session, 22d header + drift-mark explanations. Bar line format grounded in reveal.html's activity strip. D74 logged. Prototype parity pending.
- **Round 19 (2026-09-14, r4 transparency + interrupt):** DESIGN r4 integrated — claims verified against substrate-ui-working (row builder 698, interrupt 912/953, cancel_producer 817). Turn 21 drawn: 21a tool rows (arg preview + state glyphs + seconds), 21b tool card (args/output/footer), 21c ToolProgress streaming, 21d two-tier ESC. D73 logged. Prototype parity for turn 21 pending — next round.
- **Round 18 (2026-09-08, prototype parity):** Prototype v7 — turns 19–20 wired: ⌘D pane opens UNBOUND as the workspace picker (rows + typed path, ↵ binds+starts, session registers in records only on bind, D66f/D68 one-rule shape); delegate descend (click "· descend ⏎" on the ⑂ line → child-only view, depth-hued prompt "message reviewer-a", crumb path above prompt, esc climbs; verifier at depth 2 non-talkable with the 19j depth-cap refusal line); nested-descent SETTING (⌘, toggle → 20d/20e form); fan-out turn 10 (⑂ 3 children expands, click a row descends, 20g); ⌘F find, transcript scope, terminal + revealed (19k/19l — matches full, rest dim .3); settings ⌘, (appearance/type/nested/bindings), /export dialog (19f), /exit → end-session confirm → SessionEnded line + finalised footer (19g); first-run 19m and rate-limited 19i as Scenario tweaks. Second pass same day: stream-scope find (scope follows the clicked lens), fan-list ↑↓/↵ walk, and descend-from-revealed all wired — the only genuinely build-phase item left is the native menu bar.
- **Round 17 (2026-09-06, delegate polish + design mode):** turn 20 finalized — 20a–c child-only default, 20d/20e nested-descent setting with long-run data, 20f five-deep depth-hue ramp (D70 universal rule: blue→violet interpolation), 20g delegate-to-many (D72: fan-out line → child list, ↑↓/↵/esc). 17g design mode added (D71, speculative). Prototype parity for descend/esc + fan-out still pending — next round.
- **Round 16 (2026-09-05, delegate interaction):** turn 20 (20a descend one level / 20b two levels, message queues to next park / 20c non-talkable tool-only child — no prompt box). D70 logged incl. the two known-pending engine notes (child park/resume wiring; deliver-at-park semantics). Prototype parity for descend/esc pending — next round.
- **Round 15 (2026-09-03, gap close — design only, implementation open):** designer-feedback note verified point-by-point; D66 verdicts ratified in chat (SQLite, ⌥, sync-only mobile, 16–17 wait, workspace inherit default, rate-limited placement, D40 confirm-dialog clarification); P-DATA closed with real fixtures + byte audit; sheet turn 19 drew the ten missing frames (19a–19j).
- **Round 14 (2026-09-01, mobile redo):** turn 18 rebuilt on the iOS device frame — session stack, keyboard-owned prompt, swipe-up reveal sheet (scroll-sync carried over), records (desktop canon), and the two input levels: voice-first mic (Speech, on-device, dictation lands in the input bar) + system keyboard with terminal accessory row (D64). BLACKBOARD + KIT_DIARY instituted in handoff/.
- **Round 13 (2026-09-01, architecture):** APP-ARCHITECTURE (package model, registry in-core, FD-1 closed), MENU-BAR spec, PANE-MECHANICS spec, collection vocabulary settled, handoff reorganized (docs/ prototypes/ sheets/, dated titles).

---

## Deferred

- **FD-2 — split-tree layout** (pairwise dividers, true drop-splits). Re-visit: first build sprint that touches pane layout.
- ~~P-DATA~~ — CLOSED 2026-09-03: real fixtures shipped (handoff/fixtures/), byte-level audit in docs/P-DATA-AUDIT. Two render gaps found (finalization tail rows; RunFinalised.reason as failed-badge source) — ride the wiring sprint.
- **Editor level + media modes (sheet turns 16–17)** — designed, not ratified. Re-visit: after core shell ships.
- **Mobile build (turn 18)** — design redo in progress; build waits on desktop shell.
- **Audio mixing** — different entry point entirely (D58). Re-visit: not before the media modes ratify.
- **`ended` status row treatment in records** — small; ride any records-surface sprint.

---

## Open questions

- Electron vs Tauri: build-phase pick (Python-embedding story decides; no design dependency).

---

## Drift watchlist

- **Regression-by-edit:** three separate rounds lost shipped functionality during unrelated edits (revealed-header controls went static; ladder stripped header identity; tandem duplication from a stale anchor). Mitigation in force: FUNCTIONALITY.md same-round updates + version-diff discipline. Watch: any round touching the template without updating the checklist.
- **Narration chrome creep:** in-frame explainer text has been cut four times (D40). Watch every new frame.
- **Vocabulary drift:** "arrangement" (banned), "intermediate layer" (corrected), "daemon" in UI copy (corrected to in-process). Watch docs and UI strings for stale terms.
- **Sheet/prototype divergence:** parity (D25) has needed explicit re-sync twice. Watch at every checkpoint.

---

## Sprint tail

- 2026-09-01 · architecture round closed (checkpoint 3): package model, menu bar, mechanics doc, collection vocabulary, handoff reorg.
- 2026-09-01 · conformance pass: prototype ↔ sprint-054 registry mapped 1:1; queued-note copy corrected to in-process.
- 2026-08-31 · checkpoint 2: v6 mechanics (dimming, real per-pane prompts, mock presets, pinned+synced side graph, strip color).
- 2026-08-31 · checkpoint 1: locked catalog (turn 15) + prototype v5 parity.

---

## Single-writer-per-section discipline

Per sdd-kit-2/AGENTS.md. | Surfaced: Agent+Architect | Decisions: Architect only | Built/Drift/Tail: Agent | Deferred/Open: anyone.
