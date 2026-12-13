// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, fstatSync, openSync, readSync, readdirSync, statSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import type { ElectronApplication, JSHandle, Page } from "playwright";
import { sleep } from "../library/step_verdicts";

const SAMPLE_MS = 100;
const FRAME_MS = 500;

// ── the flood: one child process of this script
// ───────────────────────────────────────────────────

/** `--flood <origin> <session> <workers>`: GET /bytes in a loop on `workers` keep-alive connections
 *  until killed. Prints `FLOOD <answered> <refused>` every second; the parent reads the request
 *  rate from it. */
export function floodChild(origin: string, session: string, workers: number): void {
  const url = new URL(origin);
  const agent = new http.Agent({ keepAlive: true, maxSockets: workers });
  const path = `/api/session/${session}/bytes?path=note.txt&offset=0&length=16`;
  let answered = 0;
  let refused = 0;
  const one = () =>
    new Promise<void>((resolve) => {
      const req = http.get(
        { host: url.hostname, port: url.port, path, agent, headers: { Origin: origin } },
        (res) => {
          res.resume();
          res.on("end", () => {
            if (res.statusCode === 200) answered++;
            else refused++;
            resolve();
          });
          res.on("error", () => {
            refused++;
            resolve();
          });
        },
      );
      req.on("error", () => {
        refused++;
        resolve();
      });
    });
  for (let worker = 0; worker < workers; worker++)
    void (async () => {
      for (;;) await one();
    })();
  setInterval(() => console.log(`FLOOD ${answered} ${refused}`), 1000);
  process.on("SIGTERM", () => process.exit(0));
}

export class Flood {
  answered = 0;
  refused = 0;
  private child: ChildProcess | null = null;
  start(origin: string, session: string, workers: number): void {
    this.child = spawn(
      process.execPath,
      ["--import", "tsx", __filename, "--flood", origin, session, String(workers)],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    let buffer = "";
    this.child.stdout?.on("data", (chunk: Buffer) => {
      buffer += chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() as string;
      for (const line of lines) {
        const m = /^FLOOD (\d+) (\d+)$/.exec(line);
        if (m) {
          this.answered = Number(m[1]);
          this.refused = Number(m[2]);
        }
      }
    });
  }
  async stop(): Promise<{ answered: number; refused: number }> {
    const done = { answered: this.answered, refused: this.refused };
    if (this.child) {
      const gone = new Promise<void>((resolve) => this.child?.once("exit", () => resolve()));
      this.child.kill("SIGTERM");
      await gone;
    }
    this.child = null;
    this.answered = 0;
    this.refused = 0;
    return done;
  }
}

// ── the probes
// ────────────────────────────────────────────────────────────────────────────────────

export interface Sample {
  at: number;
  late: number;
  rtt: number;
  size: number;
  phase: string;
}

/** The round trip of a no-op through the Electron app handle, every SAMPLE_MS. */
export class LoopProbe {
  readonly samples: Sample[] = [];
  phase = "idle";
  private stopped = false;
  private done: Promise<void> = Promise.resolve();
  constructor(
    private readonly app: ElectronApplication,
    private readonly t0: number,
    private readonly serverSize: () => number,
  ) {}
  start(): void {
    this.done = (async () => {
      let next = performance.now();
      while (!this.stopped) {
        const wait = next - performance.now();
        if (wait > 0) await sleep(wait);
        const started = performance.now();
        const late = Math.max(0, started - next);
        await this.app.evaluate(() => 0).catch(() => undefined);
        const rtt = performance.now() - started;
        this.samples.push({
          at: started - this.t0,
          late,
          rtt,
          size: this.serverSize(),
          phase: this.phase,
        });
        next = Math.max(next + SAMPLE_MS, performance.now());
      }
    })();
  }
  async stop(): Promise<void> {
    this.stopped = true;
    await this.done;
  }
}

/** A `monitorEventLoopDelay` histogram made in main through the app handle, read and reset every
 * second. */
export class HistProbe {
  readonly reads: { phase: string; p99: number; max: number; mean: number }[] = [];
  phase = "idle";
  private timer: NodeJS.Timeout | null = null;
  constructor(private readonly app: ElectronApplication) {}
  async start(): Promise<boolean> {
    const made = await this.app
      .evaluate(() => {
        const scope = globalThis as unknown as {
          __mainFreeHist?: unknown;
          process: { mainModule?: { require(name: string): unknown } };
        };
        const req = (
          typeof require === "function"
            ? require
            : scope.process.mainModule?.require.bind(scope.process.mainModule)
        ) as
          | ((name: string) => {
              monitorEventLoopDelay(o: { resolution: number }): { enable(): void };
            })
          | undefined;
        if (!req) return false;
        const hist = req("node:perf_hooks").monitorEventLoopDelay({ resolution: 10 });
        hist.enable();
        scope.__mainFreeHist = hist;
        return true;
      })
      .catch(() => false);
    if (!made) return false;
    this.timer = setInterval(() => {
      void this.read();
    }, 1000);
    return true;
  }
  private async read(): Promise<void> {
    const got = await this.app
      .evaluate(() => {
        const hist = (
          globalThis as unknown as {
            __mainFreeHist?: {
              percentile(p: number): number;
              max: number;
              mean: number;
              reset(): void;
            };
          }
        ).__mainFreeHist;
        if (!hist) return null;
        const out = { p99: hist.percentile(99) / 1e6, max: hist.max / 1e6, mean: hist.mean / 1e6 };
        hist.reset();
        return out;
      })
      .catch(() => null);
    if (got) this.reads.push({ phase: this.phase, ...got });
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Moves the window by a point and waits for the page's next animation frame. */
export class FrameProbe {
  readonly times: { ms: number; phase: string }[] = [];
  phase = "idle";
  private stopped = false;
  private done: Promise<void> = Promise.resolve();
  constructor(
    private readonly page: Page,
    private readonly bw: JSHandle,
  ) {}
  start(): void {
    this.done = (async () => {
      let dx = 1;
      while (!this.stopped) {
        await sleep(FRAME_MS);
        const started = performance.now();
        const ok = await this.bw
          .evaluate((handle, step) => {
            const win = handle as unknown as {
              getPosition(): number[];
              setPosition(x: number, y: number): void;
            };
            const [x, y] = win.getPosition();
            win.setPosition(x + step, y);
            return true;
          }, dx)
          .then(() =>
            this.page.evaluate(
              () => new Promise<boolean>((resolve) => requestAnimationFrame(() => resolve(true))),
            ),
          )
          .catch(() => false);
        dx = -dx;
        if (ok) this.times.push({ ms: performance.now() - started, phase: this.phase });
      }
    })();
  }
  async stop(): Promise<void> {
    this.stopped = true;
    await this.done;
  }
}

// ── the trace folder
// ──────────────────────────────────────────────────────────────────────────────

/** Counts the records (newlines) appended to each trace file, reading only the new bytes. */
export class TraceCount {
  readonly counts = { server: 0, window: 0, main: 0 };
  private readonly offsets = new Map<string, number>();
  constructor(private readonly boot: string) {}
  poll(): void {
    for (const name of readdirSync(this.boot).filter((file) => file.endsWith(".jsonl"))) {
      const kind = name === "server.jsonl" ? "server" : name === "main.jsonl" ? "main" : "window";
      this.counts[kind] += this.appended(name);
    }
  }

  /** The newlines in the bytes `name` has gained since the last read. */
  private appended(name: string): number {
    const from = this.offsets.get(name) ?? 0;
    let fd: number | null = null;
    let lines = 0;
    try {
      fd = openSync(join(this.boot, name), "r");
      const size = fstatSync(fd).size;
      const buf = Buffer.alloc(Math.min(Math.max(size - from, 0), 8 * 1024 * 1024));
      let at = from;
      while (at < size) {
        const read = readSync(fd, buf, 0, Math.min(buf.length, size - at), at);
        if (read <= 0) break;
        lines += buf.subarray(0, read).reduce((total, byte) => total + (byte === 0x0a ? 1 : 0), 0);
        at += read;
      }
      this.offsets.set(name, at);
    } catch {
      /* the file is not there yet */
    } finally {
      if (fd !== null) closeSync(fd);
    }
    return lines;
  }
}

export const sizeOf = (file: string): number => {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
};

if (process.argv[2] === "--flood")
  floodChild(process.argv[3], process.argv[4], Number(process.argv[5]));
