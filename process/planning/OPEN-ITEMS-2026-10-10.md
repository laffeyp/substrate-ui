# OPEN ITEMS (2026-10-10)

*Written at the Architect's request on 2026-10-10, late night, after the harness tool-call work (K282–K286, U129–U131). One list for both repos. An item leaves the list when its card closes.*

## Where the list stands (2026-10-14)

*Checked against each item's card on 2026-10-14. The items below stay in their sections as written; this section says which are closed and what is new.*

**Closed since this list was written** (card in `process/sprints/` unless named):
- 5 `electron_smoke` on first launch: U133. 7 the model chip as an indicator: U139 (U125's card, still marked open, is superseded by it). 10 the login card: U134.
- 16 Length and Tone rows: U143. 17 language measurement: kernel K309–K312, app U168–U175. 28 guidance, length and tone in the pane and changed mid-session: U161, the bar line U172.
- 20 one input bar: U141. 21 fold tool output by key and slash command: U140. 22 naming sessions: U145. 23 a new pane from meta returns to panes: U146. 24 new windows and the menu bar: U147. 26 the records page in the bar's style: U153, U156, U157. 27 "git" for a git workspace: U154.

**Still open:**
- 6 the `deterministic` stand-in compacts every turn (the display half closed).
- 11 the parallel test suite: kernel K269, pending.
- 12 distribution.
- 18 a terminal opened with ⌘T.
- 29 excluding turns from what is sent.
- 30 a window of its own for a run with several sessions.
- **19 child runs inside Substrate:** half done. A run's sessions open view-only panes (U182) and a delegate child opens an interactive pane (U183). The depth view and breaking out are not built.
- **25 Substrate makes the topology the user needs: open again.** The create-topology tool built 2026-10-14 (kernel K335–K339, app U185–U189) gave a model a plan language of the agent's own: five fixed parts, `on`, `with`, `if`, `max` and three ends. It hid Substrate's own primitives: producers, views, triggers with their predicates and policies, routes, terminations, instruments and composition. It is zeroed out in both repos (kernel `7380a0c4`, app `dd8f390`); vocabulary v0.16–v0.16.3 is withdrawn; the Studio change (U188) is reverted (`3b2ed96`). Postmortem: `substrate/process/planning/POSTMORTEM-2026-10-14-create-topology-without-substrate-r2.md`. K339's next-move text for `build`, `review`, `run` and `delegate` stays.

**New (2026-10-14):**
- 31. **Pause and resume for held runs.** Roadmap `ROADMAP-2026-10-14-core-topologies-r3.md` closes K330 on "stop, pause, resume, step and replay"; K330 was built without pause and resume, and `run` refuses `pause`.
- 32. **The autonomous build and the swarm** (roadmap r3's last line; research r9 § 8.2, § 8.4). K327–K334 and U182–U185 are closed: U185's live run on `glm-5.2:cloud` reviewed a branch and built a card in the installed app.
- 33. **`finalise_on(K)` misses `K` when a trigger also waits on `K`.** The runtime consults termination with the last event of a cycle, which is then the trigger's `TriggerFired`. The recipe's docstring says it finalises "when the event just appended is of kind". Found 2026-10-14; the kernel is unchanged.
- 34. **The footer's status reads "● live" in every state.** It comes from `state.ended`, which nothing sets, and from a `simulateRateLimit` prop. U186 made it read the focused session; that change was undone with the rest on 2026-10-14.
- 35. **The Studio is inert, and its build and validate calls go to endpoints the server no longer has** (`/api/validate`, `/api/build`). Its form speaks Substrate's own terms: producers, views with predicates, triggers, routes into slots, termination policies.

## Closed tonight

- **The compaction row's "?–?".** See item 6.
- **The graph's time column.** Every event read `t+0.0s` or `t+2s`, and the selected event always said "into turn 9". The labels came from a table copied from the design prototype's sample record (`seqToTimeLabel`, keyed on seqs 214–244), plus a fallback keyed on seq ranges (`reveal_component.ts:1587-1588`). They never read the record's own clock. `web/reveal/timeline.ts` now uses each envelope's `t`, the commit time to the microsecond.
  - **The column** is the time since the session's first event. It only increases, and the gap between turns shows.
  - **The selected event's line** adds its time into its turn, for example `t+42.6s · 1.38s into turn 0`.
  - **Units fit the span:** `t+143ms`, `t+2.31s`, `t+12.4s`, `t+2m05s`.
  - **A first version reset the column at every message.** The Architect caught it, and it was corrected the same night.
  - **Checked in a running build:** the second message landed at `t+2.27s`.

## Guidance

Items 1–3 closed on 2026-10-10 (roadmap `substrate/process/planning/ROADMAP-2026-10-10-guidance-levels.md`, K287, K288, U132):
1. **The imported text.** It is generic: no model, vendor or person named, the operator's memory index removed, one voice, `dellm`-ed. A test scans all 17 shipped texts.
2. **Four levels.** `harness` (291 tokens), low (562), medium (1,218) and high (2,995).
3. **The control.** A GUIDANCE line in the workspace bar, with a default level that follows the model.

## Harness drivers

4. *Closed (K289).* Product round 15, tech round 9 and design round 4 describe MCP calls as Substrate's `ToolCall` with `origin = mcp`, along with the guidance levels.
5. **`electron_smoke` fails on the first launch after an install.** It has failed on the first gate run after two of the night's installs (U131: 1 bug; the activity-strip install: 2 bugs), passed on the first run after the others, and passed on every rerun. It has never failed on a rerun. Cause not found; the first launch of a freshly copied app is the common factor.
6. **The `deterministic` stand-in compacts every turn.** The `standard` guidance (head, system part and reminder line) measures about 4,988 tokens, more than the stand-in's declared 4,096-token context. So every turn after the first drops the earlier turns. Real drivers declare far more room (CLI drivers 100,000 tokens; Ollama models their advertised context), and none of the 70 sessions on this machine holds a `TranscriptCompacted` event. To decide: raise the stand-in's context, or keep it small as the compaction test bed.
   - *Closed, the display half.* The console read `dropped_seq_start` and `dropped_seq_end`, but the kernel's event carries one pair, `dropped_seq_range`. So every compaction row printed "?–?". Fixed, with a unit test.

## The workspace bar (picker roadmap)

7. **U125.** The header model chip becomes an indicator with a detail card.
8. **U126.** `model_half_starts_session.ts` still clicks a model row that is not in the real roster. `bindPaneAsUser` now picks models as a user does.
9. **U127.** Spec rounds for the picker move.
10. **The login card.** Remove "ready to pick a session" (`AuthPromptCard.tsx:213`) and check the layout of that bottom row.

## Queued from earlier

11. **K269.** The parallel test suite.
12. **Distribution.** Named by the Architect as the next direction.

## The workspace bar: a hint beside each heading (Architect, 2026-10-10)

*13–14 tried 2026-10-11 and taken out (Architect: not appropriate); see sprint 142.* 13. **Workspace.** The WORKSPACE heading (`web/reveal.html:122`) gets a grey hint on the same line that says what the column is for: choosing where to work, or opening a previous session. The Architect's wording to start from: "choose where you want to work · or open a previous session".
14. **Model.** The MODEL heading (`web/reveal.html:143`) gets the same kind of hint: "choose a model to work with".
*15 dropped 2026-10-11 (Architect): no GUIDANCE hint.* 15. **Guidance.** This section needs design work before it gets a hint. It is to grow from one level picker into a set of controls chosen after the model: induced language patterns (verbosity, tone, controlled languages, specification forms, order, argument and evidence shape, range, language) and subtle behaviour dials (delegation, topologies, autonomy, reporting, scope). Research: `substrate/process/planning/RESEARCH-2026-10-10-guidance-controls-r4.md`.

## Guidance: two rows first, measurement later (Architect, 2026-10-11)

16. **Length and Tone rows.** Two rows beside GUIDANCE in the workspace bar, chosen after the model, as a short sprint toward release. Length: terse, normal, full. Tone: blunt, neutral, formal, dry. Each position is one or two sentences of guidance sent at session open, the same on every driver. Warm stays out of this sprint: a study in round 4 §5 found warmth tuning raised agreement with wrong beliefs. Length is relative, never a word count; LIFEBench found models miss exact length targets. This project builds no measurement; the rows are checked by reading replies. Source: `substrate/process/planning/RESEARCH-2026-10-10-guidance-controls-r4.md` §7. Later candidates, in order: answer order, output form, then the behaviour dials of §8 once it is known whether `delegate` and `run_topology` reach the `claude`, `codex` and `cursor-agent` harnesses.
17. **Language measurement, a separate project after release.** The `LanguageProfile` and `LanguageDrift` events in the run, and the process outside the run that appends `<workspace>/.substrate/language/<session_id>.jsonl`. Designed in `substrate/process/planning/RESEARCH-2026-10-10-language-metrics.md` and rounds 2–4. Nothing is built: no code in either repo names these events or the path. When it lands, the Length and Tone rows get their measures (tokens and sentences per reply; hedge, intensifier and politeness rates).

## Before release (Architect, 2026-10-11)

18. **A terminal, opened with Cmd+T.** A plain terminal session inside the app, with no tie to Substrate's runs or record, for ordinary shell work. It uses whatever terminal the machine uses by default, and the user can set another. Nothing exists yet: the only terminal-related code in substrate-ui is the ANSI colour renderer for transcripts (`web/reveal/transcript/ansi.ts`). To settle in design: whether the session is a pane inside the app (a terminal emulator running the user's login shell from `$SHELL`) or a window of the user's terminal app opened at the workspace path. macOS has no single "default terminal" setting; which app counts as the default has to be found or chosen.

## Before release, added 2026-10-11 (Architect)

20. **Text entry in the input bar.** Shift+Enter makes a new line (it does not today), and a sweep for the other standard behaviour a text box like this has. Release roadmap step 8, in place of the picker sequence. *Found 2026-10-11:* the panes view and the meta view draw two different input bars with two handlers; the meta view takes the panes view's bar, so there is one. Card `process/sprints/sprint-141-one-input-bar.md`.
21. **Tool output: no clickable control.** Fold and unfold every tool card with ⌘E or the slash commands `/fold` (flips: fold, unfold, fold) and `/unfold`.

22. **Naming sessions.** A user names a session, and the name holds in the top bar, in records, in the list of previous sessions, and across a restart.
23. **A new pane from the meta view returns to the panes view.** ⌘D in meta makes the pane and leaves the user in meta, where it cannot be seen.
24. **New windows, and the macOS menu bar.** After the window is closed nothing makes a new one. Check the menu bar against macOS conventions while building it.

26. **The records page: workspaces in the main view's style.** The list of workspaces takes the panes view's workspace-bar style (darker background, rounded corners) and is centred. Style only; the page's content stays its own.
27. **"sessions get work trees".** Check whether it is true for a git workspace; wherever the phrase appears, a workspace with worktrees reads "git · worktree".

*Item 8 (U126) moves with the picker sequence to after distribution: the workspace, model and guidance steps stay as they are for now.*

## Future direction (Architect, 2026-10-11)

28. **Future: the session's guidance, length and tone, shown in the pane and changeable mid-session.** A session's picks (for example low, normal, neutral) are visible in the panes view while it runs, and can be changed during the session (the kernel already records a change as SessionChanged and rewrites the text, § T.3). Where they go is undecided and needs best-practice research first. Two shapes named (Architect, 2026-10-11): the values alone appended to the session bar line ("turn 3 · 12s · 2 tools · returned · low · normal · neutral", no labels), or one chip per control in the top bar ("guidance-low", "length-normal", "tone-formal"), with more controls adding more chips.
25. **Substrate makes the topology the user needs.** A make-topology tool builds topologies that replicate the user's own workflows. Example: a parallel swarm whose typed input is sprint cards and a roadmap; a stronger model finds the dependency graph, the smallest capable models each implement one card in their own worktree, the main model merges and tests, and the result returns to the session topology, where the user keeps or replaces the topology. Any topology's inputs, outputs and whole history can feed another topology (the adversarial pair, made real, is one such flow). The roadmap's "After distribution" section has it in full.

19. **Child runs shown inside Substrate.** When a session delegates or starts a topology, the child run can be watched where it happens.
    - **In a new pane.** The child opens in a pane of its own with the same controls as any pane. If the topology takes messages, its input bar takes them; if not, the pane only watches. Its header says plainly that it is a child and whose, and the controls a child cannot use are restricted.
    - **Along the Z axis, the long-term default.** Panes tile across the window, and child runs also tile in depth, behind the pane that started them. The front pane is the one in use; the children sit behind it, blurred, their text still moving, several levels deep. With the input bar not focused, WASD or the arrow keys move forward and back through the levels, with a short animation.
    - **Breaking out.** A child held in depth can move out to its own pane or its own window, and keeps the child header.
    - An experimental design for the depth view exists outside this repo; the build starts from it. Also on the roadmap, under "After distribution".

*2026-10-11: the order and scope for items 5–18 and the new picker items are in `ROADMAP-2026-10-11-before-distribution.md`, which supersedes item 18's open design question.*

## Future direction (Architect, 2026-10-13)

29. **Exclude turns from what is sent to the model.** In the transcript, the user selects a stretch (for example four off-topic turns) and excludes it. Nothing is deleted: the turns stay in the transcript and the record, and the history sent to the model leaves them out from then on. The exclusion is an event on the record, so it can be undone and replayed, and each later prompt shows what it left out. Finding such stretches: the language measures can suggest turns whose relation to the session's main thread drops (research and design first). "Click highlight and click exclude."

## Topologies (2026-10-13)

30. **A run with several sessions opens a window of its own** (research r8 § 3.6). Panes for runs (UI sprint 176) open one pane per run session beside the caller; Swarm is the first run with several sessions, and its card carries this window and its gate. The app has no second-window code yet.

## Future direction (Architect, 2026-10-27)

31. **The session topology carries the five reply failures and the re-read list in its own prompt.** The `session_prompt` producer gains two session-open sources:
    - the five reply failures, as instructions (`sdd-kit-4/ADDENDUMS.md` E);
    - the project's core documents (the `## Core corpus` table in its working agreement).
    After one of Substrate's own compactions (K290–K294), the session puts the list of files the model read before the cut in front of the model, with the instruction to re-read them before writing. The session topology already records what the model read (`ToolCall` on the record), and its prompt's start survives compaction, so both sources stay in every prompt. Every topology copied from the session topology carries them.

## The code editor (Architect, 2026-11-10)

32. **What is on screen is what the model sees.** Every unsaved buffer of the session is saved when a message is sent, before the model starts. Roadmap `2026-11-09-code-editor/ROADMAP-2026-11-09-code-editor-r13.md` E10.0; design `SAVE-BEFORE-SEND-2026-11-10.md`. Built in sprint 444.
33. **The editor gates make complicated multi-line edits, not single-line ones.** Applied in sprint 444 to `editor_save_on_send` and `editor_follow`.

## Core bugs before new development (Architect, 2026-11-18)

36. **The core stalls.** Esc while a turn loads, the quit, the session the app stopped mid-turn. Roadmap `2026-11-18-core-stalls/ROADMAP-2026-11-18-core-stalls-r1.md`; C1–C5 built (sprints 518–522, kernel 354–357); the Substrate Next install remains.
37. **The window layer productionized.** The grey screen (the page died twice on 2026-11-18 holding a 28,513-envelope session) and ⌘Q that sometimes does not quit are cases of one finding: the window is still partly prototype. Research first — the patterns the code follows, the standard parts missing, the design questions, then the architecture against Electron's, React's and comparable apps' published practice — then a roadmap and cards. Folder `2026-11-18-window-productionizing/`.

## The model reads images (2026-11-28)

38. **Vision tools for the session.** kimi-k3:cloud reports `vision` in its `/api/show` capabilities and answered a live image probe on 2026-11-28; the kernel's `ModelRequest` has no images field and the tool suite has no image tool. Research and plan: `2026-11-28-vision-tools/` (`RESEARCH-2026-11-28-vision-tools.md`, `PLAN-2026-11-28-vision-tools-r1.md`). V1–V5 touch no file the kernel's stage-7 refactor is moving; V6 (the session topology's attachment branch) sequences after the registry split. A prior step for any work that needs a page or screen read as pixels; the website research's visual pass (`2026-11-28-website/`) is one consumer and runs in parallel.

## The connection architecture (2026-11-30)

39. **The connection architecture.** The editor's intermittent failures (a tree that lists only its top level; a document that opens as a blank tab) are the browser's six-connections-per-origin HTTP/1.x budget held by long-lived SSE streams — one record stream per attached pane by design, two workspace watch streams per editor (FileTree and Search each mount their own whether or not their tab is showing) — queuing the editor's reads past usefulness; proven by a Chromium repro against a stdlib server in `2026-11-30-connection-architecture/repro/`. Alongside it: the watch walk's 20,000-file cap fills with `node_modules`/`dist-*` in sorted order before the first `web/` file (index 28,276 of 28,742), so the watcher is dead in this repo; and a record SSE reattached at or past its tail is held open forever, parking a socket and a server thread. Round 2, `2026-11-30-connection-architecture/RESEARCH-2026-12-02-connection-architecture-r2.md` (2026-12-02), supersedes round 1: the renderer owns every socket because the app was a browser page wrapped in Electron and the networking never moved; Electron's process model and VS Code's 2022 sandboxing move give the shape — record, watch and pty streams in a utility process, envelopes to each pane over a MessagePort, `fetch` kept for short requests, no server change. Counts re-measured (29,267 files, `web/` from index 28,800); the by-path route's beyond-tail claim withdrawn. No rulings outstanding. Sequence in r2 §8: fix the watch-walk exclusions and `_session_events`' caught-up-cursor end now; then the transport round.

## substrate-ui's own refactor (Architect, 2026-12-02)

40. **Do for substrate-ui what the kernel's refactor papers did for substrate.** Three documents, in the kernel's form: a code design review of substrate-ui (architecture, design patterns, code patterns, code style; each pattern with what is there, what replaces it, why, and the published refactoring technique), as `../substrate/process/planning/substrate-boundary-and-runbook-2026-11-09/RESEARCH-2026-11-09-substrate-design-and-boundary-r4.md` did; the ordered stages of the refactor with their effect on substrate, as `SEQUENCE-2026-11-09-substrate-refactor.md` did; and the planning method from stage to sprint card, as `RESEARCH-2026-11-09-refactor-breakdown-workflow.md` did. The connection-architecture research and designs (item 39) are the starting research. The code is read in full by the author of the review. Folder `2026-12-02-substrate-ui-refactor/`.

## Analysis tooling (Architect, 2026-12-03)

41. **The standard analysis tools, run by the tools.** The research `2026-12-02-substrate-ui-refactor/RESEARCH-2026-12-03-standard-analysis-tooling.md` names ten stock checks neither repository runs, and finds hosted CI failing on every push in both. A plan in this project's structure gets them implemented: the tools do the analysis, each landing with a baseline. Plan: `2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling.md`; the kernel's half: `../substrate/process/planning/2026-12-03-analysis-tooling/`.
