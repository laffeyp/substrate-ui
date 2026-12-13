// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The connection refactor's baselines (sprint 658; stage 1). Three numbers later stages must not
// worsen, each measured RUNS times (default 10) on today's build, reported as median and p90 with
// the machine and commit:
//
//   quit-1w, quit-4w  The quit on a busy page, with one window and with four. Each window holds
//                     PANES streaming session panes (default 3) and the editor in the first, driven
//                     by library/streaming_sessions.ts and library/editor_load_exercise.ts the way
//                     card 664's gate drives them (four_windows_load.ts); then the app quits as ⌘Q
//                     does (app.quit()). Two times per run: until the app's process exits, and
//                     until its backend has gone too (the number cards 657 and 664 call "quit",
//                     3000 ms bound there).
//   w1-open           The W1 gate's open time. The record is built once the way
//                     harness/shakeout/long_session_open.ts builds it (2500 turns of a Claude Code
//                     session continued with one bash that streams tens of thousands of chunks);
//                     each run opens that session from a substrate:// link in a fresh launch and
//                     reads the window's trace as the gate does. Open time is from the link to the
//                     first TRANSCRIPT_ROW_DRAWN at or past the record's last seq minus 500 (the
//                     gate's "last row drawn"), taken from that row's `wall` stamp, and also to the
//                     first row of any seq.
//   main's own load   From OUTSIDE main (the card changes no app code), during each busy-page run,
//                     from the interval between the first stream starting and the quit: main's CPU
//                     seconds per second from `ps -o time` every 500 ms; the records main checked
//                     per second, from the `wall` of every record in main.jsonl, window-*.jsonl and
//                     server.jsonl (main checks each one once); and the time in readServerRecords
//                     (electron/main.ts:144–171), which is not observable from outside, so it is
//                     rebuilt from parts measured here: the per-call cost of its early-return path
//                     (open, fstat, close of the run's server.jsonl, 20,000 calls) times the calls
//                     main made (4 a second from the timer plus one per record main checks that is
//                     not a server record), plus the parse and electron/main/invariants `see` cost
//                     per server record, each timed over the run's own records.
//
// Run: `npm run gate:baselines` (all three; RUNS=10), or BASELINES=quit-1w,quit-4w,w1-open and
// RUNS=n to choose. SHAKEOUT_APP=<Substrate.app> runs the bundle. Each measurement is one child
// process of this script (`--one <kind>`), so a run that breaks a rule of the vocabulary
// (launchArgs's cleanup exits 1) is counted, and the others go on. p90 is the nearest rank: the
// ceil(0.9 n)-th of n sorted values.

import { spawnSync } from "node:child_process";
import { cpus, totalmem } from "node:os";
import { median, p90 } from "../library/statistics";
import { w1Build, w1Open, type OpenResult } from "./baseline_long_record_open";
import { quitRun, type QuitResult } from "./baseline_quit_run";
import { HOLD_MS, PANES, RESULT_PREFIX } from "./baseline_settings";

const RUNS = Number(process.env.RUNS ?? 10);
const KINDS = (process.env.BASELINES ?? "quit-1w,quit-4w,w1-open").split(",");

// ── statistics
// ────────────────────────────────────────────────────────────────────────────────────

const round = (value: number, places = 1): number =>
  Math.round(value * 10 ** places) / 10 ** places;

// ── the driver: one child process per measurement
// ─────────────────────────────────────────────────

function child(
  args: string[],
  timeoutMs: number,
): { result: Record<string, unknown> | null; code: number | null; tail: string } {
  const run = spawnSync(process.execPath, ["--import", "tsx", __filename, "--one", ...args], {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 256 * 1024 * 1024,
    env: process.env,
  });
  const line = (run.stdout || "").split("\n").find((entry) => entry.startsWith(RESULT_PREFIX));
  return {
    result: line ? (JSON.parse(line.slice(RESULT_PREFIX.length)) as Record<string, unknown>) : null,
    code: run.status,
    tail: `${run.stdout || ""}${run.stderr || ""}`.split("\n").slice(-12).join("\n"),
  };
}

const git = (...args: string[]) =>
  (spawnSync("git", args, { encoding: "utf8" }).stdout || "").trim();

function describeMachine(): void {
  const sysctl = (key: string) =>
    (spawnSync("sysctl", ["-n", key], { encoding: "utf8" }).stdout || "").trim();
  const dirty = git("status", "--porcelain", "--untracked-files=no")
    .split("\n")
    .filter(Boolean).length;
  const others = (spawnSync("ps", ["-axo", "command="], { encoding: "utf8" }).stdout || "")
    .split("\n")
    .filter(
      (line) => /\/Contents\/MacOS\/(Substrate|Electron)/.test(line) && !line.includes("Helper"),
    ).length;
  console.log(
    `connection_baselines: machine ${sysctl("machdep.cpu.brand_string")}, ${cpus().length} cores, ${round(totalmem() / 2 ** 30, 0)} GiB, macOS ${(spawnSync("sw_vers", ["-productVersion"], { encoding: "utf8" }).stdout || "").trim()}, node ${process.version}`,
  );
  console.log(
    `connection_baselines: commit ${git("rev-parse", "--short=12", "HEAD")} (${git("rev-parse", "--abbrev-ref", "HEAD")}), ${dirty} modified tracked file(s); ${others} other Substrate or Electron main process(es) running; ${RUNS} run(s) each, ${PANES} panes per window; ${new Date().toISOString()}`,
  );
}

const stat = (values: number[], places = 1) =>
  `median ${round(median(values), places)}, p90 ${round(p90(values), places)} (n=${values.length})`;

function reportQuit(kind: string, runs: QuitResult[]): void {
  console.log(`\n== ${kind}: ⌘Q on a busy page ==`);
  console.log(
    `  quit to backend gone (ms): ${stat(
      runs.map((r) => r.fullMs),
      0,
    )}; to process exit (ms): ${stat(
      runs.map((r) => r.exitMs),
      0,
    )}; all runs fullMs: ${runs.map((r) => r.fullMs).join(" ")}`,
  );
  console.log(
    `  steps missed under the busy load: ${runs.map((r) => `${r.stepsMissed}/${r.stepsTotal}`).join(" ")}; INVARIANT_BROKEN in main.jsonl: ${runs.map((r) => r.invariantBroken).join(" ")}`,
  );
  // A missed step is named, with its reason, in every run it missed (sprint 708): a count says
  // nothing of which step cannot succeed.
  runs.forEach((r, index) =>
    r.missed.forEach((m) => console.log(`    run ${index + 1} MISSED "${m.name}": ${m.why}`)),
  );
  console.log(
    `  main's CPU, seconds per second over ${stat(
      runs.map((r) => r.busySeconds),
      0,
    )} s of load: ${stat(
      runs.map((r) => r.mainCpuPerSecond),
      3,
    )}; over the last ${HOLD_MS / 1000} s alone: ${stat(
      runs.map((r) => r.holdCpuPerSecond),
      3,
    )}`,
  );
  console.log(
    `  records main checked per second: ${stat(runs.map((r) => r.recordsPerSecond))}; peak in one second: ${stat(
      runs.map((r) => r.peakRecordsPerSecond),
      0,
    )}; of them server records: ${runs.map((r) => r.serverRecords).join(" ")} per run`,
  );
  console.log(
    `  readServerRecords rebuilt, ms per second of load: ${stat(
      runs.map((r) => r.readServerMsPerSecond),
      3,
    )}; one early-return call, µs: ${stat(runs.map((r) => r.callUs))}; parse+see per server record, µs: ${stat(runs.map((r) => r.serverRecordUs))}`,
  );
  console.log(
    `  checker (see) over every record checked, ms per second: ${stat(
      runs.map((r) => r.checkerMsPerSecond),
      3,
    )}; parse+see per record, µs: ${stat(runs.map((r) => r.seeUsAll))}`,
  );
}

function reportOpen(runs: OpenResult[], build: { envelopes: number; segmentBytes: number }): void {
  const drawn = runs.filter((r) => r.lastRowMs !== null);
  console.log(
    `\n== w1-open: the W1 gate's record, ${build.envelopes} envelopes, ${round(build.segmentBytes / 2 ** 20)} MiB hot segment ==`,
  );
  console.log(
    `  last row drawn, ms from the link: ${
      drawn.length
        ? stat(
            drawn.map((r) => r.lastRowMs as number),
            0,
          )
        : "no run drew it"
    }; ${drawn.length} of ${runs.length} runs drew it; all: ${runs.map((r) => r.lastRowMs ?? "none").join(" ")}`,
  );
  const first = runs.filter((r) => r.firstRowMs !== null);
  console.log(
    `  first row drawn, ms: ${
      first.length
        ? stat(
            first.map((r) => r.firstRowMs as number),
            0,
          )
        : "none"
    }; detected by polling, ms: ${
      drawn.length
        ? stat(
            drawn.map((r) => r.detectedMs as number),
            0,
          )
        : "none"
    }`,
  );
  // What each run's window drew and how it scrolled (sprint 708). A run with no last row prints all
  // of it, and names the folder it kept.
  runs.forEach((r, index) => {
    const e = r.evidence;
    if (!e) return;
    const dropped = e.scrolled.filter((x) => !x.following).length;
    console.log(
      `  run ${index + 1}: folded ${e.folded} of ${r.envelopes} envelopes; ${e.rowsDrawn} rows drawn, highest seq ${e.maxDrawnSeq}; TRACE_LOST ${e.traceLost}; ${e.scrolled.length} TRANSCRIPT_SCROLLED, ${dropped} not following`,
    );
    if (r.lastRowMs !== null) return;
    console.log(`    NO LAST ROW: page at the end ${JSON.stringify(e.page)}; kept ${r.kept}`);
    e.scrolled
      .slice(-40)
      .forEach((x) =>
        console.log(
          `    scrolled +${x.atMs} ms ${x.cause}: at_bottom ${x.atBottom} following ${x.following} pinned ${x.pinned}`,
        ),
      );
  });
  const memory = runs.filter((r) => r.workingSetMb !== null);
  console.log(
    `  renderer working set, MB (budget 1536): ${
      memory.length
        ? stat(
            memory.map((r) => r.workingSetMb as number),
            0,
          )
        : "none"
    }; RENDERER_GONE per run: ${runs.map((r) => r.rendererGone).join(" ")}; page crashed: ${runs.filter((r) => r.crashed).length}; INVARIANT_BROKEN: ${runs.map((r) => r.invariantBroken).join(" ")}`,
  );
}

function driver(): number {
  describeMachine();
  let failures = 0;
  const gather = <T>(label: string, args: string[], timeoutMs: number): T[] => {
    const out: T[] = [];
    for (let run = 1; run <= RUNS; run++) {
      const got = child(args, timeoutMs);
      if (got.result) out.push(got.result as T);
      console.log(
        `connection_baselines: ${label} run ${run}/${RUNS}: ${got.result ? "measured" : "NO RESULT"}, child exit ${got.code}`,
      );
      if (!got.result) {
        failures++;
        console.error(got.tail);
      }
    }
    return out;
  };
  for (const kind of KINDS.filter((k) => k.startsWith("quit-"))) {
    reportQuit(kind, gather<QuitResult>(kind, ["quit", kind.replace(/\D/g, "")], 600_000));
  }
  if (KINDS.includes("w1-open")) {
    const built = child(["w1build"], 900_000);
    if (!built.result) {
      console.error(built.tail);
      return 2;
    }
    const record = built.result as unknown as {
      state: string;
      sessionId: string;
      envelopes: number;
      segmentBytes: number;
    };
    console.log(
      `connection_baselines: w1 record built: session ${record.sessionId}, ${record.envelopes} envelopes`,
    );
    reportOpen(
      gather<OpenResult>(
        "w1-open",
        ["w1open", record.state, record.sessionId, String(record.envelopes)],
        300_000,
      ),
      record,
    );
  }
  console.log(
    `\nconnection_baselines: ${failures === 0 ? "every run measured" : `${failures} run(s) had no result`}`,
  );
  return failures === 0 ? 0 : 1;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] !== "--one") {
    process.exit(driver());
  }
  const [, mode, ...rest] = args;
  if (mode === "quit") await quitRun(Number(rest[0]));
  else if (mode === "w1build") await w1Build();
  else if (mode === "w1open") await w1Open(rest[0], rest[1], Number(rest[2]));
  else throw new Error(`unknown mode ${String(mode)}`);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
