// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window trace of a scripted session (sprint 656; connection-architecture refactor, stage 1).
//
// What it pins. The window's own signals as main writes them to window-<id>.jsonl, for one session
// driven the way a person drives it, in this order:
//   attach     pane 1 attaches the session (the stream opens and replays the record);
//   two turns  "turn 1" and "turn 2" typed in the input bar, each until the session parks;
//   the editor opens (⌘⇧E), a file is opened from the tree, a second file is written on disk (the
//   watch shows it
//              in the tree), the editor closes;
//   close      "/exit" ends the session, which closes the stream;
//   detach     the pane leaves the session for its record, opened by the record's path as a run's
//              record is; that stream ends in an error, so the pane draws STREAM_RECONNECTING;
//   reattach   the pane attaches the session again, from the start of its record; the replayed
//              SessionEnded closes it.
// (A live session's stream has no error to draw in the app today: dropping the window's
// connections, with session.closeAllConnections or the page's offline mode, leaves the EventSource
// open and draws nothing. The record's own stream is the one that errors, so it stands for the
// detach.) From that trace it keeps the STREAM_* signals, the editor's, and the session and turn
// signals that order them, each as tag, pane and payload. Stages 3 to 5 move the streams and the
// file requests into the window host; the window must say the same thing afterwards, so each of
// those stages compares its trace with this one.
//
// What it ignores, and why. Timestamps and proc_seq (they differ every run). Ids: each session id
// and each record root becomes S1, R2, ... by first appearance. EDITOR_FILE_SHOWN's `ms` (a
// latency). STREAM_BATCH_FOLDED is the one signal whose count per record depends on where animation
// frames fell, so its records are not compared one by one: the records between one STREAM_ATTACHED
// and the next are summed to one entry (envelopes folded, first seq, last seq), written just before
// the next STREAM_ATTACHED (and at the end). Records after the script's last step (the app's own
// shutdown ends the daemon's streams) are cut: the cut is the last record in the window's own
// signal buffer when the script finishes.
//
// Modes (from substrate-ui/):
//   --capture            run the scripted session and write
//                        harness/fixtures/window_trace/scripted_session.json.
//   (no flag, --compare) run it and compare the trace with the fixture. Exit 0 same; 1 the first
//   difference is
//                        named; 2 the run itself failed (no verdict).
//   --check <file>       no app: compare a normalised trace in <file> (the shape of the fixture,
//                        which is also what --write-observed leaves) with the fixture. How a
//                        dropped STREAM_ATTACHED is shown.
//   --write-observed <file>  with a run: also write the normalised trace of the run there.
//   --dump               with a run: print every record of the window's trace up to the cut, and
//                        compare nothing.
//   --fixture <file>     read and write that fixture instead of the committed one.
// Every compare runs first plants a fault in its own copy of the trace (one STREAM_ATTACHED
// dropped) and requires the checker to report it; a checker that passes the planted drop is a
// failed run (exit 2).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vocabulary/signals.gen";
import { launchArgs } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { windowRecords, type WindowRecord } from "../library/trace_reading";
import {
  ATTACH_BOUND,
  READ_BOUND,
  REPLY_BOUND,
  focusPane,
  paneState,
  sendFromPane,
  sessionApi,
  setEditor,
  smallWorkspace,
  startAttach,
  until,
} from "./lib/window_load";

const FIXTURE = join(__dirname, "..", "fixtures", "window_trace", "scripted_session.json");

// ── what is kept
// ──────────────────────────────────────────────────────────────────────────────────

const KEPT = new Set<string>([
  Signal.STREAM_ATTACHED,
  Signal.STREAM_CLOSED,
  Signal.STREAM_RECONNECTING,
  // The signals that put the stream's edges in order with what the person does. Not TURN_PARKED or
  // SESSION_ENDED_LOCAL: the controller emits those while it folds the envelopes of a frame, so on
  // a replay their place against the stream's own edges depends on where the frame fell.
  Signal.SESSION_ATTACH_STARTED,
  Signal.SESSION_END_REQUESTED,
  Signal.TURN_SUBMITTED,
  Signal.TURN_ACK,
  // The editor's.
  Signal.EDITOR_OPENED,
  Signal.EDITOR_DRAWN,
  Signal.EDITOR_FILE_OPENED,
  Signal.EDITOR_FILE_SHOWN,
  Signal.EDITOR_CLOSED,
]);
/** Payload fields that are ids: replaced by S1, S2 in the order they appear. */
const IDS = new Set(["session_id", "record_root"]);
/** Payload fields that are measurements, not facts: dropped. */
const MEASURED: Record<string, string[]> = { [Signal.EDITOR_FILE_SHOWN]: ["ms"] };

/** One entry of the normalised trace. An entry for STREAM_BATCH_FOLDED is the sum over a stream
 * interval. */
interface Entry {
  tag: string;
  pane: number | null;
  payload: Record<string, unknown>;
}
interface Trace {
  entries: Entry[];
}

/** A record's tag is `tag`. The record's name is a string; the tag is a member of the generated
 * enum. */
const is = (name: string, tag: Signal) => name === String(tag);

/** One record's payload without its measurements, ids numbered in the order they first appear. */
function payloadOf(record: WindowRecord, ids: Map<string, string>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record.payload ?? {})) {
    if ((MEASURED[record.name] ?? []).includes(key)) continue;
    if (IDS.has(key) && typeof value === "string") {
      if (!ids.has(value)) ids.set(value, `${key === "record_root" ? "R" : "S"}${ids.size + 1}`);
      payload[key] = ids.get(value);
    } else payload[key] = value;
  }
  return payload;
}

/** The STREAM_BATCH_FOLDED records of one stream interval, summed. */
class BatchSum {
  private pane: number | null = null;
  private count = 0;
  private first = Infinity;
  private last = -Infinity;

  add(record: WindowRecord): void {
    const {
      count,
      first_seq: first,
      last_seq: last,
    } = record.payload as { count: number; first_seq: number; last_seq: number };
    if (this.count === 0) this.pane = record.pane_id;
    this.count += count;
    this.first = Math.min(this.first, first);
    this.last = Math.max(this.last, last);
  }

  /** The entry for the interval, if any record fell in it; the sum starts again. */
  take(): Entry[] {
    if (this.count === 0) return [];
    const entry = {
      tag: Signal.STREAM_BATCH_FOLDED,
      pane: this.pane,
      payload: { count: this.count, first_seq: this.first, last_seq: this.last },
    };
    this.count = 0;
    this.first = Infinity;
    this.last = -Infinity;
    return [entry];
  }
}

/** The window's records as the normalised trace: kept tags only, ids numbered, measurements
 * dropped, batches summed. */
function normalise(records: WindowRecord[]): Trace {
  const ids = new Map<string, string>();
  const out: Entry[] = [];
  const batches = new BatchSum();
  for (const record of [...records].sort((a, b) => a.proc_seq - b.proc_seq)) {
    if (is(record.name, Signal.STREAM_BATCH_FOLDED)) batches.add(record);
    else if (KEPT.has(record.name)) {
      if (is(record.name, Signal.STREAM_ATTACHED)) out.push(...batches.take());
      out.push({ tag: record.name, pane: record.pane_id, payload: payloadOf(record, ids) });
    }
  }
  out.push(...batches.take());
  return { entries: out };
}

// ── comparison
// ────────────────────────────────────────────────────────────────────────────────────

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => (left < right ? -1 : 1)))
      : item,
  );

const show = (entry: Entry | undefined) =>
  entry ? `${entry.tag} pane ${String(entry.pane)} ${canonical(entry.payload)}` : "no entry";

/** The first difference between two traces, or null. */
function firstDifference(want: Trace, got: Trace): string | null {
  const shared = Math.min(want.entries.length, got.entries.length);
  for (let index = 0; index < shared; index++) {
    if (canonical(want.entries[index]) === canonical(got.entries[index])) continue;
    return `entry #${index}: want ${show(want.entries[index])}; got ${show(got.entries[index])}`;
  }
  if (want.entries.length === got.entries.length) return null;
  const longer = want.entries.length > got.entries.length ? "want has" : "got has";
  const extra = (want.entries.length > got.entries.length ? want : got).entries[shared];
  return `entry #${shared}: ${longer} more entries (${want.entries.length} wanted, ${got.entries.length} got); the first extra is ${show(extra)}`;
}

/** A copy of `trace` with its first STREAM_ATTACHED removed: the planted fault. */
function withoutAnAttach(trace: Trace): Trace {
  const at = trace.entries.findIndex((entry) => is(entry.tag, Signal.STREAM_ATTACHED));
  if (at < 0) throw new Error("the trace holds no STREAM_ATTACHED to drop");
  return { entries: trace.entries.filter((_entry, index) => index !== at) };
}

/** One entry a line, so a change to the fixture reads as a diff of entries. */
const render = (trace: Trace) =>
  `{\n  "entries": [\n${trace.entries.map((entry) => `    ${canonical(entry)}`).join(",\n")}\n  ]\n}\n`;
/** A trace file, every tag of which must be one the generated vocabulary names. */
function readTrace(file: string): Trace {
  const trace = JSON.parse(readFileSync(file, "utf8")) as Trace;
  const known = new Set<string>(Object.values(Signal));
  const stray = trace.entries.find((entry) => !known.has(entry.tag));
  if (stray)
    throw new Error(
      `${file} holds the tag ${stray.tag}, which web/vocabulary/signals.gen.ts does not name`,
    );
  return trace;
}

// ── the scripted session
// ──────────────────────────────────────────────────────────────────────────

interface Buffered {
  proc_seq: number;
  name: string;
  payload: Record<string, unknown>;
}

/** The window's own signal buffer (web/instrumentation/signal_emitter.ts): the records it has
 * emitted so far. */
const buffered = (win: Page) =>
  win.evaluate<Buffered[]>(
    "(window.__vmSignals || []).map(function (s) { return { proc_seq: s.proc_seq, name: s.name, payload: s.payload }; })",
  );
const countOf = (records: Buffered[], tag: Signal) =>
  records.filter((record) => is(record.name, tag)).length;
const waitCount = (win: Page, what: string, bound: number, tag: Signal, atLeast: number) =>
  until(
    what,
    bound,
    () => buffered(win).then((records) => countOf(records, tag)),
    (seen) => seen >= atLeast,
  );

const treeRows = (win: Page) =>
  win.evaluate<string[]>(
    "Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })",
  );
const activeTab = (win: Page) =>
  win.evaluate<string | null>(
    "(function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })()",
  );

/** A STREAM_BATCH_FOLDED after the record numbered `after` whose last seq has reached `seq`. */
const foldedPast = (win: Page, after: number, seq: number) =>
  buffered(win).then((records) =>
    records.some(
      (record) =>
        is(record.name, Signal.STREAM_BATCH_FOLDED) &&
        record.proc_seq > after &&
        Number(record.payload.last_seq) >= seq,
    ),
  );
const lastFoldedSeq = (records: Buffered[]) =>
  Math.max(
    -1,
    ...records
      .filter((record) => is(record.name, Signal.STREAM_BATCH_FOLDED))
      .map((record) => Number(record.payload.last_seq)),
  );
const procSeqOf = (records: Buffered[], tag: Signal, nth: number) =>
  records.filter((record) => is(record.name, tag))[nth - 1]?.proc_seq ?? -1;

/** Runs the script; returns the proc_seq of the last record the window emitted for it: the trace's
 * cut. */
async function script(
  win: Page,
  workspace: string,
  session: string,
  recordRoot: string,
): Promise<number> {
  // attach
  await startAttach(win, 1, session);
  await until(
    "pane 1 connected",
    ATTACH_BOUND,
    () => paneState(win, 1),
    (state) =>
      state?.sessionId === session && state.connection === String(PaneDrawnConnection.CONNECTED),
  );
  // two turns, each until the session parks
  for (const turn of [1, 2]) {
    await sendFromPane(win, 1, `turn ${turn}`);
    await waitCount(win, `turn ${turn} parked`, REPLY_BOUND, Signal.TURN_PARKED, turn);
  }
  const folded = lastFoldedSeq(await buffered(win));
  await until(
    "the turns' envelopes folded",
    REPLY_BOUND,
    () => buffered(win),
    (records) => lastFoldedSeq(records) >= folded && countOf(records, Signal.TURN_PARKED) === 2,
  );
  // the editor, a file, a file written on disk, the editor closed
  await focusPane(win, 1);
  await setEditor(win, true, READ_BOUND);
  await until(
    "the tree lists note.txt",
    READ_BOUND,
    () => treeRows(win),
    (rows) => rows.includes("note.txt"),
  );
  await win.locator('[data-tree-row="note.txt"]').first().click();
  await until(
    "note.txt active",
    READ_BOUND,
    () => activeTab(win),
    (tab) => tab === "note.txt",
  );
  await waitCount(win, "the file's text shown", READ_BOUND, Signal.EDITOR_FILE_SHOWN, 1);
  writeFileSync(join(workspace, "touched.txt"), "touched on disk\n");
  await until(
    "the tree shows touched.txt",
    READ_BOUND,
    () => treeRows(win),
    (rows) => rows.includes("touched.txt"),
  );
  await setEditor(win, false, READ_BOUND);
  await waitCount(win, "the editor closed", READ_BOUND, Signal.EDITOR_CLOSED, 1);
  // close: /exit ends the session and the stream with it
  await sendFromPane(win, 1, "/exit");
  // STREAM_CLOSED fires twice for this one close: once from endSession, once from the server's
  // `end` event.
  await waitCount(win, "the stream closed twice", ATTACH_BOUND, Signal.STREAM_CLOSED, 2);
  await waitCount(win, "the session ended", ATTACH_BOUND, Signal.SESSION_ENDED_LOCAL, 1);
  const endedAt = procSeqOf(await buffered(win), Signal.SESSION_ENDED_LOCAL, 1);
  await until(
    "the SessionEnded envelope folded",
    ATTACH_BOUND,
    () => foldedPast(win, endedAt, folded + 1),
    (done) => done,
  );
  const ending = lastFoldedSeq(await buffered(win));
  // detach: the pane leaves the session's stream for its record, opened by its path as a run's
  // record is. The record has ended, and that route sends no `end` event
  // (daemon/sessions/routes_events.py record_events_by_path), so the stream ends in an error and
  // the pane draws STREAM_RECONNECTING with the record's root
  const detachedAt = (await buffered(win)).slice(-1)[0].proc_seq;
  await win.evaluate(`window.__vm.get(1).attachRecordRoot(${JSON.stringify(recordRoot)}, "run")`);
  await waitCount(win, "the record's stream attached", ATTACH_BOUND, Signal.STREAM_ATTACHED, 2);
  await waitCount(win, "the record's stream errored", ATTACH_BOUND, Signal.STREAM_RECONNECTING, 1);
  await until(
    "the record replayed",
    ATTACH_BOUND,
    () => foldedPast(win, detachedAt, ending),
    (done) => done,
  );
  // reattach: the pane attaches the session again, from the start of the record; replaying
  // SessionEnded closes it
  const reattachedAt = (await buffered(win)).slice(-1)[0].proc_seq;
  await startAttach(win, 1, session);
  await waitCount(
    win,
    "the session's stream attached again",
    ATTACH_BOUND,
    Signal.STREAM_ATTACHED,
    3,
  );
  await waitCount(
    win,
    "the replayed SessionEnded closed it",
    ATTACH_BOUND,
    Signal.STREAM_CLOSED,
    3,
  );
  await until(
    "the record replayed again",
    ATTACH_BOUND,
    () => foldedPast(win, reattachedAt, ending),
    (done) => done,
  );
  await win.evaluate(
    "new Promise(function (r) { requestAnimationFrame(function () { requestAnimationFrame(function () { r(null); }); }); })",
  );
  const end = await buffered(win);
  return end[end.length - 1].proc_seq;
}

async function runScripted(dump: boolean): Promise<Trace | null> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let failed = true;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    const bw = await app.browserWindow(win);
    await bw.evaluate((handle) =>
      (handle as unknown as { setContentSize(width: number, height: number): void }).setContentSize(
        1512,
        945,
      ),
    );
    const id = await bw.evaluate((handle) => (handle as unknown as { id: number }).id);
    const api = sessionApi(new URL(win.url()).origin);
    const workspace = smallWorkspace("window-trace");
    const made = await api.post("/api/session", {
      driver: "deterministic",
      name: "window-trace",
      workspace,
      make_repository: false,
    });
    const session = made.session_id as string;
    const manifest = JSON.parse(
      readFileSync(join(launch.state, "sessions", session, "manifest.json"), "utf8"),
    ) as { record_root: string };
    const cut = await script(win, workspace, session, manifest.record_root);
    await app.close();
    const records = windowRecords(launch, id).filter((record) => record.proc_seq <= cut);
    failed = false;
    if (dump) {
      for (const record of records)
        console.log(
          `${String(record.proc_seq).padStart(4)} pane ${String(record.pane_id)} ${record.name} ${JSON.stringify(record.payload).slice(0, 400)}`,
        );
      return null;
    }
    return normalise(records);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: failed });
  }
}

// ── main
// ──────────────────────────────────────────────────────────────────────────────────────────

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const after = (flag: string) => {
    const at = args.indexOf(flag);
    return at >= 0 ? args[at + 1] : undefined;
  };
  const fixture = after("--fixture") ?? FIXTURE;
  const checkFile = after("--check");
  const observedFile = after("--write-observed");
  let observed: Trace | null;
  if (checkFile) observed = readTrace(checkFile);
  else {
    observed = await runScripted(args.includes("--dump"));
    if (observed === null) return 0;
    if (observedFile) writeFileSync(observedFile, render(observed));
  }
  if (args.includes("--capture")) {
    mkdirSync(join(fixture, ".."), { recursive: true });
    writeFileSync(fixture, render(observed));
    console.log(
      `window_trace_characterization: captured ${observed.entries.length} entries into ${fixture}`,
    );
    return 0;
  }
  const want = readTrace(fixture);
  const planted = firstDifference(want, withoutAnAttach(observed));
  if (planted === null) {
    console.error(
      "window_trace_characterization: FAIL (no verdict) — the checker passed a trace with a STREAM_ATTACHED dropped",
    );
    return 2;
  }
  const difference = firstDifference(want, observed);
  if (difference === null) {
    console.log(
      `window_trace_characterization: ok — ${observed.entries.length} entries, identical to the fixture; a dropped STREAM_ATTACHED is reported (${planted})`,
    );
    return 0;
  }
  console.error(`window_trace_characterization: DIFFERS — ${difference}`);
  return 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(
      `window_trace_characterization: FAIL (no verdict) — ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(2);
  });
