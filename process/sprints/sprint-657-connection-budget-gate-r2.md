# Sprint 657 — the connection-budget gate, round 2: every request the window's own code makes

```yaml
---
id: 657
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gaps D03, D04, D05, D10-D18, C17, P02; card 665)
round: 2
supersedes: process/sprints/sprint-657-connection-budget-gate.md (unchanged, closed)
---
```

## scope

Round 1 (closed) drives six streaming session panes, two editors and a seventh session, and measures which requests wait behind the six-connection pool. Card 665's inventory found what round 1 does not load. This round adds it to the same gate, `npm run gate:budget`, and changes no round-1 step.

1. **The turn the window starts.** Round 1 starts each streaming turn from the Node process (`api.post(.../turn)`). In the app, a message goes through `SessionController.sendTurn`, whose `POST /api/session/<id>/turn` is answered only when the turn parks (`session_controller.ts:869`, its note at `:290`; `server.py:5081` `turn_sync`). Each running turn the window started therefore holds a connection beside its stream, and a message queued behind it holds another (the daemon serializes on the session's lock). Add `BUDGET_TURNS=window`: each pane's streaming turn starts from the window, through the pane's input bar as `extraSession` already does, and a second message is queued in one pane. `BUDGET_TURNS=node` is round 1's behaviour and stays the default. The gate reports the held `POST .../turn` requests with their age, beside the streams.
2. **The editor families no step drives** (inventory rows D03, D04, D05, D10 to D18):
   - the tree's find (⌥⌘F, a query);
   - quick open (⌘P): `/files/list` and `/diff`;
   - a search replace on a file on disk and on an unsaved buffer, then "undo replace" (`/search/replace` and the `PUT /file`s);
   - the save before send: edit a file in the editor, send a message from the pane, assert the file is on disk before the turn's first envelope (`saveForSend`, view `send`);
   - a link followed from code and from rendered Markdown (`links.ts`);
   - the real `LinesView` and `BytesView`, reached through the window, not through a page `fetch`: round 1's own Rubber Duck Pass records that its files never mount them. Read the server's bound for a text file (`server.py` `_workspace_read`, the `too_large` answer) and make a file past it, and a file the centre shows by its bytes. Scroll each so more than one page and one chunk load.
3. **A grammar chunk** (row P02). Open a `.py` or `.ts` file in an editor: `Centre.tsx`'s `lang.load()` is a dynamic import of one chunk from the daemon's origin, and it queues in the same pool. Round 1 opens only `.txt` files. Assert the language is set on the editor (the status line names it) within 5 s.
4. **Watch what the page loads, not only `/api/`.** `watchNetwork` filters on `<origin>/api/`. Track `<origin>/assets/` and `<origin>/` too, so a chunk held in the queue is named in the failure.

Each step keeps round 1's shape: a bound (5 s for reads, 2 s for a watch change, 10 s for a reply) and a name, a miss recorded and not thrown, the pending list printed with ages. Verifiable property: with `BUDGET_TURNS=window` and `BUDGET_PANES=3` the gate exits 1 naming `POST /api/session/<id>/turn` among the pending or held requests (three streams, three held POSTs and an editor's watch streams fill the six); with `BUDGET_TURNS=node` and three panes it still exits 0 as round 1 does. If the three-pane run passes today, the report says so plainly and gives the smallest pane count at which `BUDGET_TURNS=window` fails. If the new steps of item 2 or 3 all pass today under six streams, the report says so and prints the pool's state when each ran. The gate passes at milestone 1 in both modes, with the window opening no connection.

## prerequisites

- 657 round 1 (closed).
- 664 (its builder may have moved the drivers into `harness/shakeout/lib/`; edit them where they are at build time, and keep `four_windows_load.ts` working).
- 665.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md`, `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `process/sprints/sprint-657-connection-budget-gate.md`.
- `harness/shakeout/connection_budget.ts` and `harness/shakeout/lib/`.
- `web/vm/session_controller.ts` (`sendTurn`, `:822-900`; `attachStream`); `web/app/editor/Centre.tsx` (`saveForSend`, the language load, `LinesView` and `BytesView` mounts at `:1153-1181`); `FileTree.tsx`; `Search.tsx`; `QuickOpen.tsx`; `links.ts`; `LinesView.tsx`; `BytesView.tsx`.
- `server.py` `_workspace_read`, `_session_turn`.
- `harness/shakeout/editor_search.ts`, `editor_quick_open.ts`, `editor_save_on_send.ts`, `editor_markdown_links.ts`, `editor_large_text.ts`, `editor_bytes.ts` (how each drives the window; they run idle).

## signal contract

### Emits

None new. Reads the editor tags the families write (`EDITOR_TREE_FOUND`, `EDITOR_QUICK_OPENED`, `EDITOR_SEARCH_REPLACED`, `EDITOR_SEARCH_REPLACE_UNDONE`, `EDITOR_SAVED_FOR_SEND`, `EDITOR_LINK_FOLLOWED`, `EDITOR_FILE_SHOWN`) and the server's file tags.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`; every fixture is written by the gate.
- Round 1's steps, bounds and exit codes do not change.

## artifact contract

### Files created

- None.

### Files modified

- `harness/shakeout/connection_budget.ts`, or the shared driver module under `harness/shakeout/lib/` if card 664 moved the drivers there: the new steps and the `BUDGET_TURNS` switch. One of the two, named in the report.

### Content assertions

- The gate reads `BUDGET_TURNS` and accepts `window` and `node` only.
- `watchNetwork` tracks `/assets/` and `/` requests.
- `npx eslint` and `npx tsc -p harness --noEmit` exit 0 on the files changed.

### Command exit codes

- `BUDGET_TURNS=window BUDGET_PANES=3 npm run gate:budget` exits 1, naming the held turn POSTs.
- `BUDGET_TURNS=node BUDGET_PANES=3 npm run gate:budget` exits 0.
- `BUDGET_TURNS=node BUDGET_PANES=6 npm run gate:budget` exits 1 as round 1 does.

## observation contract

### UI driving steps

- As round 1, plus: type in the input bar of each pane and press Enter; ⌥⌘F with the tree focused; ⌘P; the replace and undo controls of the search tab; ⌘-click a link; open `big.py`, a text file past the server's text bound, and a binary file; scroll each.

### Expected log substrings

- The gate's own lines, one per step with its bound and time, and the held and pending request lists.

### Expected runtime signals

- Each new step's tags in the window trace, as listed under Emits.

### Expected screenshot / visual state

- One screenshot at the moment of the first miss, as round 1.

## done criteria

The budget gate loads every request the editor and the turn make from the window's own code, and a held turn is counted in the pool; milestone 1 has the extended gate that must pass.

## notes

- 657 round 1 is `status: closed` and stays untouched. This file is round 2; the plan names it beside the original.
- The inventory's disagreement 1 is why three panes pass today: the turns are started from Node.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the turn path, each editor family and the gate.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One file changed; one concept (what the window's own code holds open).
