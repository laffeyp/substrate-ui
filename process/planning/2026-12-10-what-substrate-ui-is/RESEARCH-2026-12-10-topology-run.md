# 4. Topology and run

*Branch `modular-refactor` as it stands on 2026-12-10. Paths are given from `substrate-ui/` for the UI, and from `../substrate/src/substrate/` (written `kernel:`) for the kernel.*

*Read for this section: `daemon/runs/routes_topology.py` 31–175, `daemon/runs/applications.py` 106–160, `daemon/sessions/routes_work.py`, `daemon/sessions/routes_events.py` 17–110, `daemon/sessions/build.py` 238–262, `web/vm/controller/attach.ts` 126–190, `web/app/App.tsx` 600–640. In the kernel, `runtime.py` `resume` and grep results across `session/registry.py`, `session/delegate.py`, `session/runs/` and `composition.py`.*

*Not read: the bodies of `session/registry.py` (2,212 lines) beyond the lines cited, `session/runs/build.py` beyond grep, the pair-coding application in the kernel, and the hosts beyond their stream URLs.*

## The answers to glossary questions 1–3

**Q2. Is a session one paused run, or a run per turn?** It is one run, paused between turns. The session topology ends each turn under `pause_await_input(Returned)` (`kernel:session/ci.py:5`, `session/registry.py:1843`). Each later turn is `Runtime.resume`, which reopens the existing record for append, restores `next_seq` and the Views, and appends the user's message as the resume event (`kernel:kernel/runtime.py:187`). `turn_sync` calls `Runtime.run` on an empty record and `Runtime.resume` on every turn after that (`session/registry.py:1061–1144`). A session is therefore one run on one record with one unbroken sequence. In the glossary's terms it is a Run whose TerminationPolicy returns `PAUSE_AWAIT_INPUT`.

**Q1. Are delegate children and embedded substrates one kind of nesting?** No. There are two kinds, and the UI knows only one of them.

- **A delegate child is a sibling record joined by a pointer.** `_session_child` calls `registry.create(..., composite_of=parent.session_id)` (`kernel:session/delegate.py:161–171`). The child gets its own record under the sessions folder. The parent's record gets only a `ToolResult` whose payload carries `child_root` (`delegate.py:201`). Nesting is a field in the registry (`composite_of`), plus a path written into one event.
- **An embedded substrate is a Producer that runs an inner Runtime at its own root and exports chosen inner Events onto the outer Bus** (`kernel:composition.py:101–150`). Only one topology uses it (`kernel:topologies/r3_codesynth`). The daemon, hosts, controller and window have no code that names an embedded or inner run: a grep for `embedded`, `inner_root` and `EmbeddedRun` finds nothing in `daemon/`, `electron/` or `web/`.

The kernel's README says "the kernel composes with itself". The kernel means the second kind. The app's nesting is the first kind, and the kernel's own glossary has no word for it.

**Q3. Which of the UI's words are one noun?** Every one of them names a Run with a record. They differ only in who started the run and how the UI finds its record root.

| UI word | What it is | Started by | Record lives at | Identified by |
|---|---|---|---|---|
| session | a paused Run (Q2) | a person, `POST /api/session` | `<home>/sessions/<id>/` | `session_id`, through the registry |
| delegate child | a session with `composite_of` set | a parent session's `delegate` tool | same as a session | `session_id` |
| composite (pair coding) | two sessions, one pointing at the other by `composite_of` | `POST /api/topology/<name>/run` with `runs = "session_composite"` (`routes_topology.py:55`) | same as a session | `session_id` |
| run (a session's run) | a Run that a session started, a "topology run" in the kernel (`kernel:session/runs/__init__.py:3`) | a session's `/run` or build tool (`daemon/sessions/build.py:238`) | `<home>/sessions/runs/` (`build.py:252`) | `run_id` `r_…`, through `app.runs` |
| topology run / application | a one-shot Run of a registered topology | `POST /api/topology/<name>/run` (`routes_topology.py:31`) | `runs/s_topo_<hex>.record` (`routes_topology.py:67–70`) | `run_id` `s_topo_…`, through `app.topology_runs` |
| record | the record root of any of the above | — | — | a filesystem path |

The same field means two things. `composite_of` is a delegate's parent (`delegate.py:7`) and also the pair-coding reviewer's partner (`daemon/runs/applications.py:107–109`).

The same phrase means two things. The kernel calls a session's runs "Topology runs" (`kernel:session/runs/__init__.py:3`), while the daemon uses "topology run" only for one-shot applications (`routes_topology.py:3`). So the phrase "topology run" refers to different things in the kernel and in the daemon.

## The noun at each level

**Kernel.** A Run is `Runtime(record_root).run(...)`, which `resume(...)` continues (`kernel/runtime.py:126`, `187`). A run's parent is not recorded in the kernel's own nouns. For sessions it lives in the registry's manifest (`composite_of`, `session/registry.py:170`). For a session's runs it lives in `app.runs`, keyed by owner (`daemon/sessions/build.py:245`). For an embedded run it is the outer Producer. The tree of records exists, but it is stored in three places under three names.

**Daemon.**

- *Starting a run.* Three routes start a Run:
  - `POST /api/session`;
  - `POST /api/topology/<name>/run`;
  - a session's tools, which go through `app.runs`.

  A fourth path, `_topology_run_composite`, starts two sessions (`routes_topology.py:240`).
- *Listing the runs under a session.* Three GET routes each list one part of that tree:
  - `/children`, from the registry (`routes_work.py:33`);
  - `/runs`, from `app.runs` (`routes_work.py:55`);
  - `/tasks`.

  The controller polls them on three timers (section 2).
- *Reading a run.* A record is streamed by two routes. Both end in the same kernel call, `api.attach(root, resolve_blobs=True)`:
  - `/api/session/<id>/events` looks up the root by session id (`routes_events.py:87–107`);
  - `/api/records/by-path/events` takes the root as a path and checks that it lies under `runs_dir()` or `<home>/sessions` (`routes_events.py:17–37`).

  The only difference between the two routes is how they find the root.
- *Run state across files.* One-shot runs keep their state in `app.topology_runs`, with a linger of 3,600 s (`applications.py:145`). Their status is read by polling the record's tail (`routes_topology.py:145`).

The noun "Run" appears nowhere as a type in the daemon. The daemon has `session_*`, `topology_*`, `runs_*` and `record_*` functions, split across `daemon/sessions/` and `daemon/runs/`.

One stale comment: `handler.py:196` names `POST /api/session/composite`, a route that does not exist in the route tables.

**Hosts.** The window host builds the same two stream URLs (`electron/window_host/requests.ts:90`, `94`). `window_host/main.ts:24` says the by-path route "answers with the same events". The hosts carry no run noun of their own.

**Controller.** A pane opens a record in three ways, all in `web/vm/controller/attach.ts`:

- `attachExisting(sessionId)` (196) fetches the manifest and streams by session id;
- `attachRecordRoot(root, how)` (141) resets 27 snapshot fields by hand, then streams by path;
- `attachRun(root, topology, runId)` (126) calls `attachRecordRoot` and then patches `viewOnly` and a name.

A fourth entry point, `openRecord(sessionId)` (191), is an alias kept for a test harness. The three paths differ in two things only: whether the record is found by id or by path, and whether the pane may write to it.

**Window and panes.** `App.tsx` opens two kinds of nested pane, and each kind has its own pane field:

- `openRunPanes` (606) splits a pane per session in a run, tags it `runRoot`, and calls `attachRun` by path, read-only.
- `openSessionPane` (625) splits a pane for a delegate child, tags it `childSid`, and calls `attachExisting` by id, so the person can write to it.

The two functions follow the same steps: find a pane already showing the record, focus it, refuse past eight panes, split right, attach. They are written out twice (606–622 and 625–638).

The open-record dialog adds a third way in: `attachRecordRoot(path, OPEN_RECORD)` (342). Opening a session from the picker or the session list adds a fourth: `attachExisting` (478, 736).

A run that a session starts creates registry-free sessions in `kernel:session/runs`, with a `RunSession` and its own `record_root` (`kernel:session/runs/build.py:124`). A delegate child is a registry session. This is why one kind of child pane is read-only and attached by path, while the other is writable and attached by id.

## How faithfully the code states the noun

The thing is one noun, a Run with a record, which may be paused and may have a parent. The code states it as five words in the window, four routes that start one, two routes that stream one, three attach paths, and three places that store the parent link: `composite_of`, `app.runs` and the `ToolResult` payload. The kernel's own composition, an inner Run inside a Producer, is a second kind of nesting that the UI never shows.

## Facts the synthesis needs

1. A session is one Run on one record, paused between turns by `PAUSE_AWAIT_INPUT` and continued by `Runtime.resume` (`kernel/runtime.py:187`).
2. Session, delegate child, composite, a session's run, a topology run and a record are all a Run with a record root. They differ in who started it, whether the person may write to it, and whether it is found by id or by path.
3. The parent link of the tree of runs is stored three ways: `composite_of` in the registry (which also means "pair partner"), `app.runs` by owner, and `child_root` inside one event. The kernel has no noun for it.
4. Two kinds of nesting exist. The app uses the sibling-record kind. The kernel's `composition.py` kind is used by one topology and has no UI.
5. The duplications: two stream routes that differ only in how they find the root; three attaches; two pane openers; and "topology run" meaning a session's run in the kernel but a one-shot application run in the daemon.
