# 1. Bus, Event and run record

*2026-12-10, branch `modular-refactor`. This section follows the log from the kernel up to the pane. Paths under `substrate/` are in the kernel repository; all other paths are in substrate-ui.*

**What I read.** I read the following in full or close to it:

- `substrate/.../kernel/bus.py:98–117` (`build_envelope`)
- `kernel/runtime.py:808–830` (`append_at_rest`)
- the header of `kernel/log/live.py`
- `daemon/sessions/routes_events.py`
- `daemon/record_io.py`
- `daemon/workspace/routes_write.py:124–150`
- `electron/window_host/main.ts:18–30` and `640–670`
- `web/vm/controller/attach.ts:126–200`

I grepped, but did not read, `web/vm/controller/stream_fold.ts`, `web/vm/client.ts`, `web/vm/electron_client.ts` and `web/vm/daemon.ts`. I did not read three things at all: the body of `kernel/log/live.py`, the SSE parser in `electron/window_host/requests.ts`, or the body of `SessionRegistry.append_event` past its docstring.

## The kernel: one shape, two writers, one follower

- **The envelope.** Every frame the kernel writes has one shape, built in one place: `build_envelope` (`kernel/bus.py:98`) returns `{seq, kind, schema, producer, t, payload}`. The docstring says this is so "the frame layout has a single home and cannot drift site to site".
- **Two writers.** The kernel has two ways to put an Event on a record:
  - `Runtime.inject_event` writes to a live run.
  - `append_at_rest` (`kernel/runtime.py:808`) writes to a record whose run is paused. It starts nothing: "no topology is built, no Trigger is evaluated, no Producer runs". It appends the event with `producer` set to null, "like every external event", and then a copy of the record's last frame, so that the record still ends paused.
- **One follower.** `kernel/log/live.py` (`attach`, `LiveRecord`) reads a growing record without writing to it. It polls the segment's size every 100 ms and skips a half-written last line.
- **The record as files.** `read_record` and `read_last_envelope` (`kernel/log/record.py:416`, `332`) read a record that has stopped growing.

## The daemon: the Bus as HTTP

**Who appends outside a live run.** `SessionRegistry.append_event` (`substrate/.../session/registry.py:954–993`) picks the writer. Between turns it calls `append_at_rest`; during a turn it calls `inject_event` on the turn's own loop. In substrate-ui the one caller found is `_append_file_written` (`daemon/workspace/routes_write.py:124`). It puts a person's save on the record as `FileWritten`. Both the daemon's write route and the service host's `POST /api/session/<id>/file/written` reach it. The docstring calls it "the one place a save reaches the record".

**Two stream routes that follow the same thing.** Both stream routes are in `daemon/sessions/routes_events.py`, and both run `api.attach(root, resolve_blobs=True)` and loop on `read_new()`:

| | `session_events` (line 73) | `record_events_by_path` (line 17) |
|---|---|---|
| URL | `/api/session/<id>/events` | `/api/records/by-path/events?path=` |
| How it finds the record | the session's manifest, through the registry | a filesystem path, checked against `runs_dir()` and `<home>/sessions` |
| Resume | `since_seq`, or `Last-Event-ID` if that is further along | `since_seq` only |
| Frame | `id: <seq>` then `data:` | `data:` only |
| Polling | every 0.2 s, plus a 15 s `: ping` | every 0.1 s, no keep-alive |
| Ending | `event: end` when the last frame is a `RunFinalised` past the cursor | at the first `RunFinalised` it sees; no `end` event |

These are the same act, following a record, written twice. The two copies disagree in four ways. One stays open across a session resumed after it ended, and the other does not.

That difference reaches the hosts. `electron/window_host/main.ts:24–26` documents it: "The by-path route sends no `end` event, so its stream ends as `{ ev: "error" }` when the socket closes". The pane therefore sees a finished child or run as an error, and a finished session as a clean close.

**Two names for the same thing.** The route module sits in `daemon/sessions/`, though one of its two routes serves runs and delegate children (docstring, line 18). The daemon names the follower by its key, not by what it follows: a "session's" stream versus a "record" stream. Both follow a run record.

**One-off readers of the record.** These daemon modules read whole records with `api.read_record` and build their own answers, outside the kernel's `Record` read model:

- `daemon/runs/records.py:154`
- `daemon/runs/routes_records.py:121`
- `daemon/runs/routes_topology.py:200`
- `daemon/sessions/routes_end.py:150`
- `daemon/sessions/attachments.py:288` (a scan of the whole record to find one seq)

`daemon/record_io.py:22` `tail_seq` wraps `read_last_envelope`. The turn and end routes use it to know where a turn began. Whether these readers duplicate `Record` projections belongs to section 2.

## The hosts: the stream carried, not interpreted

The window host carries the log and does not read it:

- `electron/window_host/requests.ts:89–94` builds the same two URLs as `sessionEventsPath` and `recordEventsPath`.
- `main.ts:640–670` opens either one according to the page's `op` (`"stream"` or `"stream_path"`). It sends each socket read's envelopes to the page as a single `{ ev: "envelopes", envelopes }` message.
- It keeps no cursor and no dedup, and "holds no reconnect" (`main.ts:72`).

The SSE wire is parsed in three places:

1. The window host parses the daemon's stream (`requests.ts:193`, a WHATWG line parser).
2. `web/vm/daemon.ts:48` `WindowEventSource` rebuilds an `EventSource` for the page's other streams: the two file watches and the sign-in pty.
3. The browser's own `EventSource` parses it when the page runs outside Electron (`web/vm/client.ts:110`, `_openSse`).

`harness/daemon_events_parity.ts` holds the second equal to the third. None of the three knows that a frame is an Event. They carry text with an `id` and a `data` field.

## The controller: the one place the Bus becomes state

`SubstrateClient` (`web/vm/client.ts:36–39`) offers both streams as `streamRecord(sessionId, sinceSeq)` and `streamRecordByPath(recordRoot, sinceSeq)`. Two implementations each build the URLs again: `BrowserSubstrateClient` (`client.ts:98–106`) and the Electron client (`electron_client.ts:209–213`).

**The cursor, dedup and queue.** `StreamFold` (`web/vm/controller/stream_fold.ts`) is the follower's other end:

- the resume cursor (`lastSeq`, line 33);
- the dedup set (`seenSeqs`, line 36, checked at line 141 before anything is queued);
- the seqs that drew a row (`rowSeqs`, line 39);
- the envelope queue with its compaction (lines 40–45, 185–195);
- the reconnect timer (lines 68, 131–134).

It is the only module in the UI that turns frames into state.

**Not every stream gets that machinery.** Only session streams do:

- `StreamFold.attachStream` (line 103) opens `streamRecord` with `this.lastSeq` and reconnects itself.
- `Attach.attachRecordRoot` (`attach.ts:141`) opens `streamRecordByPath` itself, always at `-1` (line 181). It hands the result to the fold through `bindStream`. It sets no reconnect, and its `onError` only marks the pane `RECONNECTING` (line 185).

So a run or a delegate child, followed by its path, has no resume cursor and no reconnect. A session, followed by its id, has both. The difference comes from which route the pane used, not from anything in the record.

**The envelope type.** `web/vm/types.ts:13` `RecordEnvelope` is the kernel envelope: `seq`, `kind`, `payload`, `t?`, `schema?`, `producer?`. The name says what it is, and it is the clearest naming of the kernel's Event in the UI.

## The window and panes

`web/app/` sees the log only through the controller's snapshot:

- `rawEnvelopes` (read at `App.tsx:686`, `1250`);
- the derivations in `web/app/derive/activity_fold.ts` and `activity_files.ts`, which fold `RecordEnvelope[]` again to find files the session touched.

Whether that second fold is a View the kernel or the controller already holds belongs to section 2.

## Answers to the glossary's open questions

**Question 2: is a session one run or one run per turn?** A session is one record that runs pause on and resume on. Between turns the record "ends paused", which is why `append_at_rest` copies the pause frame. An ended session can resume on the same record, so "a record holds one RunFinalised per earlier end" (`routes_events.py:134–140`). One record therefore holds several pause and finalise points. The UI's stream code has to know this: `session_events` ends only on a `RunFinalised` past the cursor. The by-path route does not know it.

**Question 5: is a person's save a Producer's output?** No, and the parent's earlier statement that "the person is one more producer" is wrong in kernel terms. A save is an *external event*: `FileWritten` goes onto the Bus through `append_at_rest` or `inject_event` with `producer: null`. No Producer is started, and no Trigger fires at rest. The kernel has a word for this, "external event" (`runtime.py:819`), and the UI's code never uses it.

**Question 3 (in part).** Seen from the log, "session", "run", "topology run" and "child" all name one thing: a run record at a root. The UI keys them two ways, by session id or by path. It builds two code paths on that split, and they disagree on resume, reconnect and ending.

## Facts the synthesis needs

1. The kernel has one envelope shape, one follower (`attach`) and two writers (`inject_event` for a live run, `append_at_rest` for a paused one). Every record the UI shows comes through `attach`.
2. The daemon has two stream routes over one follower, keyed by session id or by path. They differ in resume, framing, keep-alive and ending, and the path route treats every `RunFinalised` as final.
3. The controller has two attach paths over those routes. Only the session path has a resume cursor and a reconnect. Runs and delegate children have neither, and they end as an error.
4. The SSE wire is parsed in three places: the window host, `WindowEventSource` and the browser's `EventSource`. None of them interprets an Event. `StreamFold` is the single place a frame becomes state.
5. A person's save is an external event (`producer: null`), not a Producer's output. The kernel names it, and the UI does not.
6. Five daemon routes read whole records with `read_record` outside the kernel's `Record` read model. `attachments.py:288` scans a whole record to find one seq.
