// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import {
  closeSync,
  cpSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  statSync,
} from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { Signal } from "../../web/vocabulary/signals.gen";
import { launchArgs } from "../library/launch";
import { buildLongRecord } from "../library/long_record_build";
import { waitForApp } from "../library/window_reading";
import { forEachJsonlLine, latestBoot } from "../library/trace_reading";
import { sleep } from "../shakeout/lib/window_load";
import { RESULT_PREFIX } from "./baseline_settings";

const SESSION_TURNS = 2500;
const OPEN_BUDGET_MS = 120_000;

// ── the W1 gate's record, and opening it
// ──────────────────────────────────────────────────────────

/** Builds the gate's record once and keeps the launch's folders: its `sessions/` is what each run
 * opens. */
export async function w1Build(): Promise<void> {
  const launch = launchArgs();
  const sessionId = await buildLongRecord(launch, SESSION_TURNS);
  const manifest = JSON.parse(
    readFileSync(
      join(
        launch.state,
        "sessions",
        readdirSync(join(launch.state, "sessions")).find((d) => d.startsWith("s_")) as string,
        "record",
        "manifest.json",
      ),
      "utf8",
    ),
  ) as { hot_segment: string };
  const segment = join(
    launch.state,
    "sessions",
    readdirSync(join(launch.state, "sessions")).find((d) => d.startsWith("s_")) as string,
    "record",
    manifest.hot_segment,
  );
  let envelopes = 0;
  forEachJsonlLine(segment, () => {
    envelopes++;
  });
  launch.cleanup({ keep: true });
  console.log(
    RESULT_PREFIX +
      JSON.stringify({
        kind: "w1-build",
        state: launch.state,
        sessionId,
        envelopes,
        segmentBytes: statSync(segment).size,
      }),
  );
}

/** Reads the new complete lines of one file since `offset`; a cut-short last line waits for the
 * next read. */
function newLines(file: string, tail: { offset: number; rest: string }): string[] {
  const size = statSync(file).size;
  if (size <= tail.offset) return [];
  const fd = openSync(file, "r");
  const chunk = Buffer.alloc(size - tail.offset);
  readSync(fd, chunk, 0, chunk.length, tail.offset);
  closeSync(fd);
  tail.offset = size;
  const text = tail.rest + chunk.toString("utf8");
  const parts = text.split("\n");
  tail.rest = parts.pop() as string;
  return parts;
}

interface Scrolled {
  atMs: number;
  atBottom: boolean;
  following: boolean;
  pinned: boolean;
  cause: string;
}

/** What the window's trace and the page held when the open ended (sprint 708): the record the
 *  window drew from, read from the window's own trace after the app closed, and the page's state
 *  read before it closed. A run that draws no last row keeps this and its launch folders. */
interface OpenEvidence {
  /** Envelopes the window folded (the sum of STREAM_BATCH_FOLDED counts) against the record's
   * envelopes. */
  folded: number;
  rowsDrawn: number;
  maxDrawnSeq: number | null;
  traceLost: number;
  scrolled: Scrolled[];
  page: Record<string, unknown> | null;
}

export interface OpenResult {
  kind: "w1-open";
  envelopes: number;
  firstRowMs: number | null;
  lastRowMs: number | null;
  detectedMs: number | null;
  workingSetMb: number | null;
  rendererGone: number;
  crashed: boolean;
  invariantBroken: number;
  evidence: OpenEvidence | null;
  kept: string | null;
  /** The wall time the link was followed (the origin of `evidence.scrolled[].atMs`) and the page's
   * state when the wait ended. */
  startedAt: number;
  pageAtEnd: Record<string, unknown> | null;
}

/** Follows the window traces of one boot for the TRANSCRIPT_ROW_DRAWN records of the opened
 * session, by their `wall`. */
class RowWatch {
  firstWall: number | null = null;
  lastWall: number | null = null;
  detectedAt: number | null = null;
  private readonly tails = new Map<string, { offset: number; rest: string }>();
  constructor(
    private readonly boot: string,
    private readonly lastSeq: number,
  ) {}

  poll(): void {
    for (const name of readdirSync(this.boot).filter((file) => /^window-\d+\.jsonl$/.test(file))) {
      const tail = this.tails.get(name) ?? { offset: 0, rest: "" };
      this.tails.set(name, tail);
      newLines(join(this.boot, name), tail).forEach((line) => this.see(line));
    }
  }

  private see(line: string): void {
    if (!line.includes(`"${String(Signal.TRANSCRIPT_ROW_DRAWN)}"`)) return;
    const rec = JSON.parse(line) as { wall: string; payload: { seq: number | null } };
    const wall = Date.parse(rec.wall);
    this.firstWall ??= wall;
    if (this.lastWall === null && (rec.payload.seq ?? -1) >= this.lastSeq) {
      this.lastWall = wall;
      this.detectedAt = Date.now();
    }
  }
}

/** The renderer's working set in KB, as the gate reads it: main's own metrics for the first
 * window's process. */
const workingSetKb = (app: ElectronApplication): Promise<number | null> =>
  app
    .evaluate(({ app: electronApp, BrowserWindow }) => {
      const pid = BrowserWindow.getAllWindows()[0]?.webContents.getOSProcessId() ?? -1;
      return (
        electronApp.getAppMetrics().find((proc) => proc.pid === pid)?.memory.workingSetSize ?? null
      );
    })
    .catch(() => null);

/** How many records of `tag` the boot's traces hold, and how many INVARIANT_BROKEN main's holds. */
function countTags(boot: string, tag: Signal): { tagged: number; broken: number } {
  const counts = { tagged: 0, broken: 0 };
  for (const name of readdirSync(boot).filter((file) => file.endsWith(".jsonl"))) {
    forEachJsonlLine(join(boot, name), (line) => {
      if (line.includes(`"${String(tag)}"`)) counts.tagged++;
      if (name === "main.jsonl" && line.includes(`"${String(Signal.INVARIANT_BROKEN)}"`))
        counts.broken++;
    });
  }
  return counts;
}

/** The pane's state and its transcript scroller as the page holds them: how many envelopes and rows
 *  it has, where the scroller sits, how many rows are mounted and how tall the spacer under them is
 *  (web/reveal/transcript/Transcript.tsx windows the rows). */
const PAGE_STATE = `(function () {
  var c = window.__vm && window.__vm.get(1);
  var s = c ? c.snapshot() : null;
  var best = null;
  Array.prototype.forEach.call(document.querySelectorAll('[data-pane="1"] *'), function (e) {
    var o = getComputedStyle(e).overflowY;
    if ((o === 'auto' || o === 'scroll') && e.clientHeight > 0 && (!best || e.scrollHeight > best.scrollHeight)) best = e;
  });
  var bottom = document.querySelector('[data-pane="1"] [data-windowing-spacer="bottom"]');
  var raw = s ? s.rawEnvelopes : [];
  return {
    connection: s ? s.connection : null, transcriptRows: s ? s.transcript.length : null, rawEnvelopes: s ? raw.length : null,
    lastRawSeq: raw.length ? raw[raw.length - 1].seq : null,
    scroller: best ? { top: best.scrollTop, height: best.scrollHeight, client: best.clientHeight, fromBottom: best.scrollHeight - best.scrollTop - best.clientHeight } : null,
    mountedRows: bottom && bottom.parentElement ? bottom.parentElement.children.length : null,
    bottomSpacer: bottom ? bottom.style.height : null
  };
})()`;

const pageState = (page: Page): Promise<Record<string, unknown> | null> =>
  Promise.race([
    page.evaluate<Record<string, unknown>>(PAGE_STATE),
    sleep(10_000).then(() => null),
  ]).catch(() => null);

/** The window's own trace of one boot, read once the app has closed: what it drew and how it
 * scrolled, by `wall` from `t0`. */
function openEvidence(
  boot: string,
  t0: number,
  page: Record<string, unknown> | null,
): OpenEvidence {
  const evidence: OpenEvidence = {
    folded: 0,
    rowsDrawn: 0,
    maxDrawnSeq: null,
    traceLost: 0,
    scrolled: [],
    page,
  };
  for (const name of readdirSync(boot).filter((file) => /^window-\d+\.jsonl$/.test(file))) {
    forEachJsonlLine(join(boot, name), (line) => {
      const rec = JSON.parse(line) as {
        name: Signal;
        wall: string;
        payload: Record<string, unknown>;
      };
      if (rec.name === Signal.STREAM_BATCH_FOLDED)
        evidence.folded += Number(rec.payload.count ?? 0);
      else if (rec.name === Signal.TRACE_LOST) evidence.traceLost += Number(rec.payload.count ?? 0);
      else if (rec.name === Signal.TRANSCRIPT_ROW_DRAWN) {
        evidence.rowsDrawn++;
        if (typeof rec.payload.seq === "number")
          evidence.maxDrawnSeq = Math.max(evidence.maxDrawnSeq ?? -1, rec.payload.seq);
      } else if (rec.name === Signal.TRANSCRIPT_SCROLLED) {
        evidence.scrolled.push({
          atMs: Date.parse(rec.wall) - t0,
          atBottom: rec.payload.at_bottom === true,
          following: rec.payload.following === true,
          pinned: rec.payload.pinned === true,
          cause: String(rec.payload.cause),
        });
      }
    });
  }
  return evidence;
}

/** Opens the session from its link, as the gate does, and waits for the last row, the page's death
 * or the budget. */
async function openAndWatch(
  app: ElectronApplication,
  page: Page,
  boot: string,
  sessionId: string,
  envelopes: number,
): Promise<OpenResult> {
  let crashed = false;
  page.on("crash", () => {
    crashed = true;
  });
  const watch = new RowWatch(boot, envelopes - 500);
  let peakKb: number | null = null;
  let nextMetrics = 0;
  const t0 = Date.now();
  await app.evaluate(
    (electron, link) => electron.app.emit("open-url", { preventDefault: Boolean }, link),
    `substrate://session/${sessionId}`,
  );
  while (Date.now() - t0 < OPEN_BUDGET_MS && !crashed && watch.lastWall === null) {
    await sleep(250);
    watch.poll();
    if (Date.now() < nextMetrics) continue;
    nextMetrics = Date.now() + 2000;
    peakKb = Math.max(peakKb ?? 0, (await workingSetKb(app)) ?? 0) || null;
  }
  const counted = countTags(boot, Signal.RENDERER_GONE);
  const since = (wall: number | null) => (wall === null ? null : wall - t0);
  const pageAtEnd = crashed ? null : await pageState(page);
  return {
    kind: "w1-open",
    envelopes,
    firstRowMs: since(watch.firstWall),
    lastRowMs: since(watch.lastWall),
    detectedMs: since(watch.detectedAt),
    workingSetMb: peakKb === null ? null : peakKb / 1024,
    rendererGone: counted.tagged,
    crashed,
    invariantBroken: counted.broken,
    evidence: null,
    kept: null,
    startedAt: t0,
    pageAtEnd,
  };
}

export function w1Open(from: string, sessionId: string, envelopes: number): Promise<OpenResult> {
  const launch = launchArgs();
  cpSync(join(from, "sessions"), join(launch.state, "sessions"), { recursive: true });
  return electron.launch({ ...launch.options, timeout: 30_000 }).then(async (app) => {
    let result: OpenResult | null = null;
    try {
      const page = await app.firstWindow({ timeout: 30_000 });
      await waitForApp(page);
      result = await openAndWatch(app, page, latestBoot(launch.state), sessionId, envelopes);
    } finally {
      await app.close().catch(() => undefined);
      if (result) {
        // The window's trace is complete once the app has closed. A run that drew no last row keeps
        // its launch folders (sprint 708), so its trace can be read with scripts/read_trace.py
        // afterwards; the evidence is printed either way.
        result.evidence = openEvidence(
          latestBoot(launch.state),
          result.startedAt,
          result.pageAtEnd,
        );
        result.kept = result.lastRowMs === null ? launch.state : null;
        console.log(RESULT_PREFIX + JSON.stringify(result));
      }
      launch.cleanup({ keep: result?.lastRowMs === null });
    }
    return result;
  });
}
