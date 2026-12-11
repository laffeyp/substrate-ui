# 6. The surface

*What the person sees, in the glossary's nouns: the window, its panes, the picker, the editor area and the processes that carry them. Branch `modular-refactor` at `b21e3042`.*

*Read in full: `web/vm/pane_registry.ts`, `web/app/state/panes.ts`, `shell.ts`, `picker.ts`. Read in part: `web/app/App.tsx` lines 60–200 and 600–640. Grepped only: the rest of `App.tsx`, `web/reveal.ts`, `web/app/derive/panes.ts`, `web/app/state/editor.ts` and `settings.ts`, `electron/main.ts`, `electron/window_host/main.ts`, `web/vm/controller/attach.ts`, and the kernel and daemon (for the word "pane"). Not read: `PanesView.tsx`, `TopBar.tsx`, `MetaView.tsx`, `RecordsPage.tsx`, `StudioPage.tsx`, `state/top_bar.ts`, `state/meta.ts` and the service host.*

## The answer in one paragraph

A pane is meant to be a View of one record, and in practice it nearly is. It gets there by three binding paths with three names. It also carries the picker's state, which is not a projection of anything. The window lays panes out as a flat grid of at most eight cells, with no link between a pane and the pane that opened it. The tree of runs (a session, its delegate children, the runs it starts) therefore becomes a row of siblings. The editor inside a pane tiles its file groups with the same grid code, so the tiling is written once and used at two levels, while the tree it should mirror is written at neither.

## The kernel and the daemon: no pane

The kernel has no pane noun. Its one statement about panes is in a docstring: a delegate child "has a record, a pane a person can write to, and its caller as its parent (`composite_of`)" (`../substrate/src/substrate/session/delegate.py`, module docstring). The parent link exists in the kernel's registry. Other kernel uses of "pane" mean a tool's output panel (`topologies/tool_loop/__init__.py:131`). The daemon names a pane only in `daemon/process.py` and `daemon/sessions/routes_end.py` (by grep; not read). So the pane is the surface's own noun. The kernel's nearest nouns are the **Record** (what a pane shows) and the **Session** (what a person writes to).

## The renderer: what a pane is

**The registry.** `PaneRegistry` (`web/vm/pane_registry.ts:41`) maps a pane id to one `SessionController` (`byPane`, line 42). Its header says "One SessionController per session" (line 5). The code keys by pane, not by session (`spawn(paneId)`, line 51). The comment and the code name different nouns for the same map. The registry also keeps an "active" pane and 26 forwarding methods so older callers of `window.__vm` reach the active pane's controller (lines 118–147). Those methods are the registry acting as a controller, which is a second front over the same object.

**Binding: one act, three paths.** The kernel's model gives a pane one act: open a record and project it. The surface does it three ways:

| Binding | Field on `AppPane` (`App.tsx:105–131`) | Controller call | Opened by |
|---|---|---|---|
| a session the person picked | `unbound: false` plus the snapshot's `sessionId` | `attachExisting(sessionId)` or `openSession` | picker (`App.tsx:477–478`, `734–736`) |
| a run's session record | `runRoot` (line 129) | `attachRun(root, topology, runId)` → `attachRecordRoot(root, RUN)` (`attach.ts:126–127`) | `openRunPanes` (`App.tsx:606–621`) |
| a delegate child | `childSid` (line 130) | `attachExisting(sessionId)` | `openSessionPane` (`App.tsx:624–638`) |

A record opened from the menu or a deep link takes a fourth route, `attachRecordRoot(path, OPEN_RECORD | DEEP_LINK)` (`web/reveal.ts:114`, `148`; `App.tsx:342`). A delegate child is a session, so it binds like a picked session but is marked by a separate field. A run's session is also a session (glossary: *Run session*), but it binds by record root. The signals keep the split. `PANE_BOUND.binding` is `RECORD` or `SESSION`, and `how` is `RUN`, `CHILD` or `DIRECT` (`App.tsx:1006–1008`). `PANE_OPENED.cause` is `START`, `RUN`, `DELEGATE` or `SPLIT` (line 999). In the kernel's terms every row is "a View of one record". The vocabulary records the route taken, not the thing bound.

**Is each pane a View of exactly one record?** Yes, while it is bound: one controller per pane, and one record per controller. An unbound pane is not a View at all. It is a form: `unbound: true` (`App.tsx:111`, set by `newPaneFields`, line 202) draws the picker. Whether a pane is bound is decided twice. `showsBinding` (line 191) is `!p.unbound || !!snaps[p.id]?.sessionId`, which reads the window's own flag and the controller's snapshot together.

## State on the surface that projects no record

| State | Where it lives | What it is |
|---|---|---|
| layout: `panes`, `focused`, `cols`, `rows`, `colW`, `rowW`, `metaSplit`, `winW` | `AppState` (`App.tsx:157–179`) | the window's own; projects nothing |
| the picker: `wsQ`, `armed`, `pickerHalf`, `wsSelIdx`, `modelSelIdx`, `guidanceSel`, `lengthSel`, `toneSel`, `guidance`, `length`, `tone`, `ws`, `shape`, `driver` | each `AppPane` (lines 105–128) | the *input* to a session not yet opened (a topology's initial) |
| the picker's open rows and session pages: `pickerExpandedWs`, `pickerPagedByWs`, `driverExpanded*` | `AppState` (lines 166–172) | a cached View of the session catalog |
| the top bar's open card: `ddFor`, `wsFor` | `AppState` (lines 163–164) | window state |
| every pane's controller snapshot | `AppState.controllerSnapshots` (line 174) **and** `shell.snapshots` (`state/shell.ts:17`, written by `mirrorSnapshot`, line 33, from `reveal.ts:87`) | the projection, held twice |
| settings: theme, type size, key binding, look, tool view, reveal rates | `state/settings.ts`, in `localStorage` (line 102) | the viewer's preferences |
| the editor's group layout per pane | `state/editor.ts:163–172` | window state, one grid per pane |

The picker is the clearest case of a missing noun. Its fields are the inputs a person sets before a session opens: model, workspace, guidance, length, tone. In the kernel these are a topology's **initials** and its session manifest (`SessionManifest`, `session/registry.py:129`). The surface keeps them as per-pane UI fields. The controller's `Picks` keeps a second copy (section 3's area). Neither copy carries the kernel's name.

The snapshot store is written twice. `reveal.ts:87` mirrors every snapshot into `shell`, and `App` copies `shell` into its own state (`App.tsx:706–707`) because its views are built from one committed state.

## The tiling and the tree of runs

The tiling is a grid: `Cell { id, col, row, cw, rh }` and `Grid { cols, rows, colW, rowW }` (`web/app/derive/panes.ts:13–14`). It holds at most eight panes (`MAX_PANES = 8`, line 18), and a split goes right or down (line 15). A run's sessions and a delegate child both open "beside its caller's pane" by a right split (`App.tsx:619–620`, `636–637`). After that, nothing remembers the caller. `AppPane` has no parent field. The opener is known only at the moment of the split (`callerPaneId`, lines 606 and 624). When eight panes are open, the child gets no pane and the caller's transcript gets a note (lines 612–614, 630–632). The kernel's registry holds the parent (`composite_of`). The surface does not hold or show it. The tree is flattened into a grid, and its edges are lost.

The editor tiles its file groups inside a pane with the same `Cell`, `Grid` and `SINGLE` (`state/editor.ts:8`, `170`). Window panes and editor groups are one tiling noun used at two levels. That is the same structure repeating, as the glossary's composition predicts. But it is a structure of *layout*, not of runs.

## The processes

Electron's main process forks one window host per window (`windowHosts`, `electron/main.ts:732`; `forkWindowHost`, line 738) and one service host per app (`serviceHost`, line 898). The pane registry opens a port per pane to its window host (`paneLink`, `pane_registry.ts:18`). The window host runs that pane's record stream and its short requests over the port (`electron/window_host/main.ts:12–33`, header). So the process tree is app → window → pane, and each pane's port carries one record's stream. The process structure follows the pane, not the run. Two panes showing the same record open two streams.

## Code that maps to no kernel noun

- **Infrastructure:**
  - the processes and ports (`electron/main.ts`, `window_host/`, `service_host/`, `paneLink`);
  - the grid geometry (`derive/panes.ts`);
  - the settings store;
  - the single-instance stores on `globalThis` (`state/panes.ts:34–36`, `shell.ts:24–28`, `picker.ts:39–41`);
  - the menu command channel (`shell.ts:39–52`).
- **Words the vocabulary lacks:**
  - *pane* (a place on the surface bound to one record, or a form);
  - *picker* (the form that collects a session's initials);
  - *focus* and *active pane* (which pane receives keys and the forwarding calls);
  - *binding* (the act of pointing a pane at a record).
- **Design-tool remains:** `TWEAK_PROPS` and `AppProps` (`App.tsx:137–155`). Their header says that with no editor each prop "takes its default, which changes nothing".

## Facts the synthesis needs

1. Binding a pane to a record is one act done by four routes: `attachExisting`, `attachRun` → `attachRecordRoot`, `attachRecordRoot` from the menu or a deep link, and `openSession`. It is marked by three pane fields (`unbound`, `runRoot`, `childSid`) and two signal enums (`PaneBoundBinding`, `PaneBoundHow`).
2. A bound pane is a View of exactly one record. An unbound pane is a form for a session's initials, and the kernel's name for those inputs appears nowhere on the surface.
3. The tree of runs is flattened. The kernel holds the parent (`composite_of`), and the surface drops it after the split. The grid caps the visible tree at eight panes.
4. The same tiling code lays out window panes and editor groups. The repetition across levels is real for layout, and absent for runs.
5. Each pane's snapshot is held twice (`shell.snapshots`, `AppState.controllerSnapshots`). The registry's header names a session where its code keys a pane.
