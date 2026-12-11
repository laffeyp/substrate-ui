// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The health probe, the navigation filter and the CSP, as they behave today (sprint 655; connection-architecture
// refactor, stage 1).
//
// Stage 8 loads the page with win.loadFile and moves the daemon's liveness to the service host. Stage 4 set the CSP's
// connect-src to 'none' (sprint 693: this gate's CSP pins changed with that card, and only they: part 3 below). This gate
// records what the shell does, so each stage can name what it changed and show the rest unchanged. Nothing here is a
// wish: every assertion states what electron/main.ts and web/reveal.html do now.
//
// 1. The health probe (electron/main.ts pollHealth). A fake daemon stands in for `uv run python server.py` (a `uv`
//    on PATH and a SHELL that reports that PATH, both written by this gate; the app is launched from source). It
//    answers GET / with 503, 404, a redirect, no answer at all, 500, and then 200. Held:
//      - the window opens only after the 200: the page's own request (/?atom-transcript=1&electron=1) comes after
//        the 200 on /, and the window's URL is that address on the port the daemon printed;
//      - 503, 404, 301 and 500 each draw another poll, a poll that gets no answer is cut at 500 ms, and polls come at
//        least 150 ms apart (HEALTH_POLL_MS is 200), except that a cut poll is retried twice, by its 'timeout' handler
//        and by the 'error' that destroy() raises, so the two polls after it start together;
//      - a daemon that never answers 200 ends startup after HEALTH_TIMEOUT_MS = 15 s: showErrorBox with the timeout in
//        its text, APP_QUIT_REQUESTED startup_failed, no window, the daemon stopped; and main's own checker records
//        INVARIANT_BROKEN T2 for that boot (no window within 15 s of SERVER_BOUND), once.
//    The real daemon answers 200 on / (checked on the real run in 3).
// 2. The navigation filter (isExternal, setWindowOpenHandler, will-navigate, in createWindow). shell.openExternal is
//    replaced in main for the run, so no browser opens, and main records each main-frame navigation start
//    (did-start-navigation) and commit (did-navigate). Held, in this order:
//      - a click on an <a target="_blank"> to another origin, a click on a link to another origin, to the same host on
//        another port (a second local server this gate runs, which sees no request) and to localhost on the daemon's
//        port: each reaches shell.openExternal and draws NAVIGATION_BLOCKED external; no navigation commits and the
//        page stays. did-start-navigation still fires for the three that are not _blank: will-navigate refuses them
//        after the start;
//      - window.open of a mailto: address and of an address on the daemon's own origin draw NAVIGATION_BLOCKED unknown;
//        neither reaches shell.openExternal and no window opens;
//      - window.open of a file: address never reaches the handler from an http page: the renderer prints "Not allowed to
//        load local resource" and no record is written, so the `file` kind of NAVIGATION_BLOCKED is unreachable
//        today; window.location set to a file: address is refused the same way, with no navigation start;
//      - a click on a link to the daemon's own origin is not filtered: the navigation commits, no record.
//    NAVIGATION_BLOCKED holds exactly these records, in this order, and nothing else. Stage 8's page is a file: page,
//    where a file: address is no longer refused by the renderer and the filter must decide it.
// 3. The CSP (web/reveal.html), enforced (the launch does not bypass it; csp_holds.ts asks for the same). The page's
//    five directives are read and compared: default-src, script-src and style-src 'self'; img-src 'self' data:;
//    connect-src 'none' (sprint 693; it was 'self' until then, and the page's own-origin fetch succeeded). Held, with a
//    second local server that answers every route with CORS open, so only the CSP can stop a request:
//      - fetch, EventSource and an <img> to the other origin are each refused with a securitypolicyviolation naming
//        connect-src (twice) and img-src, and the server sees no request;
//      - fetch of the page's own origin is refused too, with a third connect-src violation (sprint 693: it resolved 200
//        before);
//      - a data: image loads.
//
// Plants (NAV_PLANT=<name>; the gate must fail, and runs only the part that holds the plant):
//   is-external  a copy of dist-main/main.js in which isExternal returns false (part 2);
//   health       a copy in which pollHealth treats any status as up (part 1, first run);
//   csp          the launch bypasses the CSP (part 3).
// The copy lives in a scratch folder whose layout matches the repository's (symlinks to everything main.js reads by a
// path beside dist-main), so the working tree's files are untouched.
//
// Emits (reads): SERVER_SPAWNED, SERVER_BOUND, WINDOW_OPENED, NAVIGATION_BLOCKED, APP_QUIT_REQUESTED, SERVER_EXITED, INVARIANT_BROKEN.
// No tag is added. Run from substrate-ui/: npm run gate:health-nav. Exit 0 held; 1 not held.

import { chmodSync, copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { AppQuitRequestedCause, NavigationBlockedTargetKind, Signal, WindowOpenedCause, type SignalPayloads } from "../../electron/signals.gen";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import { until } from "./lib/window_load";

const REPO_ROOT = join(__dirname, "..", "..");
const PAGE_PATH = "/?atom-transcript=1&electron=1";
const OUTSIDE = "https://outside.invalid";
/** What main.ts waits and polls by: HEALTH_TIMEOUT_MS, HEALTH_POLL_MS and the request's own `timeout`. */
const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;
const HEALTH_REQUEST_TIMEOUT_MS = 500;
const PLANT = process.env.NAV_PLANT ?? "";
const PLANTS = ["", "is-external", "health", "csp"];
const LOCAL_RESOURCE = "Not allowed to load local resource: file://";

/** A check and what to say when it fails; `failed` keeps the messages of those that did. */
type Finding = [boolean, string];
const failed = (findings: Finding[]): string[] => findings.filter(([ok]) => !ok).map(([, message]) => message);

/** One step's verdict: what failed, and one line of what held. */
interface Step { problems: string[]; seen: string }

interface MainRec<K extends Signal = Signal> { proc_seq: number; window_id: number | null; name: K; payload: SignalPayloads[K] }
function mainRecords(launch: Launch): MainRec[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  return readFileSync(join(traces, boot, "main.jsonl"), "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as MainRec);
}
function recordsOf<K extends Signal>(all: MainRec[], tag: K): MainRec<K>[] {
  return all.filter((rec): rec is MainRec<K> => rec.name === tag);
}

// ── the planted copy of main.js ───────────────────────────────────────────────────────────────────

/** A folder that launches like the repository does (package.json names dist-main/main.js) with one edit applied to a copy
 *  of main.js. main.js reads server.py, electron/identity.json, node_modules and the kernel by paths beside dist-main,
 *  so each entry of the repository other than dist-main and package.json is a symlink, and the kernel sits beside it. */
function plantedApp(from: string, to: string): string {
  const root = scratchDir("health-nav-plant-");
  const ui = join(root, "substrate-ui");
  mkdirSync(join(ui, "dist-main"), { recursive: true });
  cpSync(join(REPO_ROOT, "dist-main"), join(ui, "dist-main"), { recursive: true });
  const main = join(ui, "dist-main", "main", "application.js");
  const src = readFileSync(main, "utf8");
  if (src.split(from).length !== 2) throw new Error(`plant: ${JSON.stringify(from)} is not in dist-main/main/application.js exactly once`);
  writeFileSync(main, src.replace(from, to));
  copyFileSync(join(REPO_ROOT, "package.json"), join(ui, "package.json"));
  const skip = new Set(["dist-main", "package.json", ".git", "runs", "dist-electron", "dist-electron-next", "coverage", "reports"]);
  for (const name of readdirSync(REPO_ROOT)) if (!skip.has(name)) symlinkSync(join(REPO_ROOT, name), join(ui, name));
  symlinkSync(join(REPO_ROOT, "..", "substrate"), join(root, "substrate"));
  return ui;
}

function launchOptions(launch: Launch, ui: string | null) {
  return { ...launch.options, args: ui ? [ui, ...launch.options.args.slice(1)] : launch.options.args };
}

/** Resolves when the app has quit. Register it before the app can quit: a close that came first is not replayed, and a run
 *  waiting on it alone would end silently, since nothing else holds the process open. */
function closing(app: ElectronApplication, bound: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`the app did not quit within ${bound} ms`)), bound);
    app.on("close", () => { clearTimeout(timer); resolve(); });
  });
}

async function shutDown(app: ElectronApplication, bound: number): Promise<void> {
  const quit = closing(app, bound);
  await app.close().catch(() => undefined);
  await quit;
}

// ── a second local server: the other origin ───────────────────────────────────────────────────────

const GIF_BASE64 = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

interface Other { port: number; origin: string; hits: string[]; close: () => Promise<void> }
async function otherOrigin(): Promise<Other> {
  const hits: string[] = [];
  const server = http.createServer((req, res) => {
    hits.push(`${req.method} ${req.url}`);
    const cors = { "Access-Control-Allow-Origin": "*" };
    if (req.url?.startsWith("/events")) { res.writeHead(200, { ...cors, "Content-Type": "text/event-stream" }); res.write("data: x\n\n"); return; }
    if (req.url?.startsWith("/img")) { res.writeHead(200, { ...cors, "Content-Type": "image/gif" }); res.end(Buffer.from(GIF_BASE64, "base64")); return; }
    res.writeHead(200, { ...cors, "Content-Type": "text/html" });
    res.end("<title>other</title>");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as { port: number }).port;
  return { port, origin: `http://127.0.0.1:${port}`, hits, close: () => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }) };
}

// ── the fake daemon (part 1) ──────────────────────────────────────────────────────────────────────

const FAKE_DAEMON = `
const http = require("http"), fs = require("fs");
const cfg = JSON.parse(fs.readFileSync(process.env.FAKE_DAEMON_CONFIG, "utf8"));
const log = (o) => fs.appendFileSync(cfg.log, JSON.stringify(Object.assign({ t: Date.now() }, o)) + "\\n");
let health = 0, page = 0;
const server = http.createServer((req, res) => {
  const base = { method: req.method, url: req.url, host: req.headers.host };
  if (req.url === "/") {
    const n = health++;
    const answer = n < cfg.steps.length ? cfg.steps[n] : cfg.after;
    log(Object.assign({ kind: "health", n, answer }, base));
    if (answer === "hang") { req.on("close", () => log({ kind: "closed", n })); return; }
    if (answer === 301) { res.writeHead(301, { Location: "/elsewhere" }); res.end(); return; }
    res.writeHead(answer, { "Content-Type": "text/html" });
    res.end("<title>fake daemon</title>");
    return;
  }
  log(Object.assign({ kind: "page", n: page++ }, base));
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end("<title>fake daemon page</title>");
});
server.listen(0, "127.0.0.1", () => {
  log({ kind: "listening", port: server.address().port });
  console.log("substrate-ui port=" + server.address().port);
});
setInterval(() => { try { process.kill(Number(process.env.SUBSTRATE_PARENT_PID), 0); } catch (e) { process.exit(0); } }, 1000);
`;

interface DaemonLog { kind: "listening" | "health" | "page" | "closed"; n?: number; url?: string; method?: string; host?: string; t: number; answer?: number | string; port?: number }
type Answer = number | "hang";
interface Fake { env: Record<string, string>; log: () => DaemonLog[] }
/** The files that make the app start a fake daemon: `uv` first on PATH, and a SHELL whose PATH report keeps it there. */
function fakeDaemon(launch: Launch, steps: Answer[], after: number): Fake {
  const dir = scratchDir("health-nav-fake-");
  const logFile = join(dir, "daemon.jsonl");
  const config = join(dir, "daemon.json");
  const script = join(dir, "daemon.js");
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(logFile, "");
  writeFileSync(config, JSON.stringify({ steps, after, log: logFile }));
  writeFileSync(script, FAKE_DAEMON);
  writeFileSync(join(bin, "uv"), `#!/bin/sh\nexec "${process.execPath}" "${script}"\n`);
  chmodSync(join(bin, "uv"), 0o755);
  writeFileSync(join(dir, "shell"), "#!/bin/sh\nprintf '__SUBSTRATE_PATH__%s__SUBSTRATE_PATH__' \"$PATH\"\n");
  chmodSync(join(dir, "shell"), 0o755);
  return {
    env: { ...launch.options.env, PATH: `${bin}:${process.env.PATH ?? ""}`, SHELL: join(dir, "shell"), FAKE_DAEMON_CONFIG: config },
    log: () => readFileSync(logFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as DaemonLog),
  };
}

const STEPS: Answer[] = [503, 404, 301, "hang", 500];

/** Every poll got the answer planned for it, was a GET for the daemon's own address, and the page was asked for after the 200. */
function answerFindings(log: DaemonLog[], port: number | undefined, url: string): string[] {
  const health = log.filter((entry) => entry.kind === "health");
  const planned = [...STEPS, 200];
  const lastHealth = log.map((entry) => entry.kind).lastIndexOf("health");
  const page = log.findIndex((entry) => entry.kind === "page");
  return failed([
    [JSON.stringify(health.map((entry) => entry.answer)) === JSON.stringify(planned), `polls of / drew ${JSON.stringify(health.map((entry) => entry.answer))}, expected ${JSON.stringify(planned)}`],
    [health.every((entry) => entry.method === "GET" && entry.host === `127.0.0.1:${port}`), `a poll was not a GET for 127.0.0.1:${port}: ${JSON.stringify(health.map((entry) => `${entry.method} ${entry.host}`))}`],
    [page > lastHealth && lastHealth >= 0, "the window did not ask for its page after the 200 on /"],
    [log[page]?.url === PAGE_PATH, `the window asked for ${log[page]?.url}, expected ${PAGE_PATH}`],
    [url === `http://127.0.0.1:${port}${PAGE_PATH}`, `the window's URL is ${JSON.stringify(url)}`],
  ]);
}

/** Polls start HEALTH_POLL_MS after the last, except the two after a cut poll: its 'timeout' handler and the 'error' that
 *  destroy() raises each call retry, so both start together. */
function gapFindings(health: DaemonLog[]): string[] {
  const hang = STEPS.indexOf("hang");
  const problems: string[] = [];
  for (let at = 1; at < health.length; at++) {
    const gap = health[at].t - health[at - 1].t;
    const together = at === hang + 2;
    if (together ? gap > 100 : gap < HEALTH_POLL_MS - 50) problems.push(`polls ${at - 1} and ${at} were ${gap} ms apart`);
  }
  return problems;
}

/** The poll that gets no answer is cut by the request's own timeout. */
function cutFindings(log: DaemonLog[], health: DaemonLog[]): string[] {
  const hang = STEPS.indexOf("hang");
  const cut = log.find((entry) => entry.kind === "closed" && entry.n === hang);
  const waited = cut && health[hang] ? cut.t - health[hang].t : -1;
  return failed([[waited >= HEALTH_REQUEST_TIMEOUT_MS - 50 && waited <= HEALTH_REQUEST_TIMEOUT_MS + 700, `the poll with no answer was cut after ${waited} ms; its timeout is ${HEALTH_REQUEST_TIMEOUT_MS} ms`]]);
}

function startOrderFindings(main: MainRec[], port: number | undefined): string[] {
  const order = main.filter((rec) => [Signal.SERVER_SPAWNED, Signal.SERVER_BOUND, Signal.WINDOW_OPENED].includes(rec.name)).map((rec) => rec.name);
  return failed([
    [JSON.stringify(order) === JSON.stringify([Signal.SERVER_SPAWNED, Signal.SERVER_BOUND, Signal.WINDOW_OPENED]), `main's records ran ${JSON.stringify(order)}`],
    [recordsOf(main, Signal.WINDOW_OPENED)[0]?.payload.cause === WindowOpenedCause.BOOT, "WINDOW_OPENED cause is not boot"],
    [recordsOf(main, Signal.SERVER_BOUND)[0]?.payload.port === port, `SERVER_BOUND names a port other than ${port}`],
  ]);
}

async function windowUrl(app: ElectronApplication): Promise<string> {
  try {
    const win = await app.firstWindow({ timeout: 45_000 });
    await win.waitForLoadState("load");
    return win.url();
  } catch {
    return "";
  }
}

/** Part 1, first run: every status but 200 draws another poll; the window opens after the 200. */
async function healthOnlyOn200(ui: string | null): Promise<Step> {
  const launch = launchArgs();
  const fake = fakeDaemon(launch, STEPS, 200);
  const app = await electron.launch({ ...launchOptions(launch, ui), env: fake.env, timeout: 60_000 });
  const url = await windowUrl(app);
  await shutDown(app, 60_000).catch(() => undefined);
  const log = fake.log();
  const port = log.find((entry) => entry.kind === "listening")?.port;
  const health = log.filter((entry) => entry.kind === "health");
  const problems = [...answerFindings(log, port, url), ...gapFindings(health), ...cutFindings(log, health), ...startOrderFindings(mainRecords(launch), port)];
  launch.cleanup({ keep: problems.length > 0 });
  const gaps = health.slice(1).map((entry, at) => entry.t - health[at].t);
  return { problems: problems.map((message) => `health probe, first run: ${message}`), seen: `a daemon that answers ${JSON.stringify(STEPS)} then 200 on /: ${health.length} polls, gaps ${gaps.join("/")} ms, the page asked for after the 200 at ${PAGE_PATH}` };
}

interface Box { title: string; content: string; at: number }
/** The box main shows when startup fails, recorded on stderr (which outlives the app: main quits within a poll of the box). */
function recordBoxes(app: ElectronApplication): Box[] {
  const boxes: Box[] = [];
  let pending = "";
  app.process().stderr?.on("data", (chunk: Buffer) => {
    pending += chunk.toString();
    const lines = pending.split("\n");
    pending = lines.pop() as string;
    for (const line of lines) if (line.startsWith("GATE_BOX ")) boxes.push(JSON.parse(line.slice("GATE_BOX ".length)) as Box);
  });
  return boxes;
}

/** T2: a window must open within 15 s of SERVER_BOUND; a boot that never gets one breaks it, once. */
function brokenFindings(main: MainRec[]): string[] {
  const broken = recordsOf(main, Signal.INVARIANT_BROKEN);
  const context = broken[0]?.payload.context as { state: { from: { name: string }; waited_ms: number } } | undefined;
  return failed([[
    broken.length === 1 && broken[0].payload.rule === "T2" && context?.state.from.name === Signal.SERVER_BOUND && (context.state.waited_ms ?? 0) >= HEALTH_TIMEOUT_MS,
    `INVARIANT_BROKEN was ${JSON.stringify(broken.map((rec) => rec.payload.rule))}, expected T2 once, waiting on SERVER_BOUND for 15 s`,
  ]]);
}

function neverUpFindings(boxes: Box[], log: DaemonLog[], main: MainRec[]): string[] {
  const health = log.filter((entry) => entry.kind === "health");
  const waited = boxes[0].at - health[0].t;
  return failed([
    [waited >= HEALTH_TIMEOUT_MS - 100 && waited <= HEALTH_TIMEOUT_MS + 3_000, `the box came ${waited} ms after the first poll; HEALTH_TIMEOUT_MS is ${HEALTH_TIMEOUT_MS}`],
    [boxes.length === 1 && boxes[0].title === "Substrate could not start", `the box was ${JSON.stringify(boxes)}`],
    [boxes[0].content.includes(`server health-check timed out after ${HEALTH_TIMEOUT_MS}ms`), `the box's text was ${JSON.stringify(boxes[0].content)}`],
    [health.length >= 45 && health.length <= 80, `${health.length} polls in ${waited} ms; one every ${HEALTH_POLL_MS} ms is about ${Math.round(HEALTH_TIMEOUT_MS / (HEALTH_POLL_MS + 5))}`],
    [health.every((entry) => entry.answer === 503) && !log.some((entry) => entry.kind === "page"), "a poll was answered other than 503, or the window asked for its page"],
    [!main.some((rec) => rec.name === Signal.WINDOW_OPENED), "a window opened"],
    [recordsOf(main, Signal.APP_QUIT_REQUESTED)[0]?.payload.cause === AppQuitRequestedCause.STARTUP_FAILED, "APP_QUIT_REQUESTED cause is not startup_failed"],
    [recordsOf(main, Signal.SERVER_EXITED)[0]?.payload.expected === true, "SERVER_EXITED expected is not true"],
  ]);
}

/** Part 1, second run: a daemon that never answers 200 ends startup after HEALTH_TIMEOUT_MS. */
async function healthNeverUp(): Promise<Step> {
  // plantsBreaks: this boot breaks T2 on its own, and the gate asserts it.
  const launch = launchArgs({ plantsBreaks: true });
  const fake = fakeDaemon(launch, [], 503);
  const app = await electron.launch({ ...launch.options, env: fake.env, timeout: 60_000 });
  const boxes = recordBoxes(app);
  const quit = closing(app, 90_000);
  await app.evaluate(({ dialog }) => {
    dialog.showErrorBox = (title: string, content: string) => { process.stderr.write(`GATE_BOX ${JSON.stringify({ title, content, at: Date.now() })}\n`); };
  });
  await until("the startup-failed box", 45_000, () => Promise.resolve(boxes.length), (count) => count > 0);
  await quit;
  const log = fake.log();
  const main = mainRecords(launch);
  const problems = [...neverUpFindings(boxes, log, main), ...brokenFindings(main)];
  launch.cleanup({ keep: problems.length > 0 });
  const health = log.filter((entry) => entry.kind === "health");
  return { problems: problems.map((message) => `health probe, second run: ${message}`), seen: `a daemon that answers 503 to every poll: ${health.length} polls, the box ${boxes[0].at - health[0].t} ms after the first, APP_QUIT_REQUESTED startup_failed, no window, and one INVARIANT_BROKEN T2 (no window within 15 s of SERVER_BOUND)` };
}

// ── the real app (parts 2 and 3) ──────────────────────────────────────────────────────────────────

interface Link { id: string; href: string; target?: string; top: number }
interface Ctx { app: ElectronApplication; win: Page; other: Other; origin: string; port: number; fileUrl: string; consoleLines: string[]; links: Link[] }
interface MainState { opened: string[]; started: string[]; committed: string[]; url: string; windows: number }

const EXPECTED_BLOCKED = [
  NavigationBlockedTargetKind.EXTERNAL, NavigationBlockedTargetKind.EXTERNAL, NavigationBlockedTargetKind.EXTERNAL, NavigationBlockedTargetKind.EXTERNAL,
  NavigationBlockedTargetKind.UNKNOWN, NavigationBlockedTargetKind.UNKNOWN,
];

function mainState(app: ElectronApplication): Promise<MainState> {
  return app.evaluate(({ BrowserWindow }) => {
    const nav = (globalThis as unknown as { __nav: { opened: string[]; started: string[]; committed: string[] } }).__nav;
    return { opened: [...nav.opened], started: [...nav.started], committed: [...nav.committed], url: BrowserWindow.getAllWindows()[0].webContents.getURL(), windows: BrowserWindow.getAllWindows().length };
  });
}

const refusals = (ctx: Ctx): number => ctx.consoleLines.filter((line) => line.startsWith(LOCAL_RESOURCE)).length;

/** The real daemon answers 200 on / (what pollHealth accepts), and the window's address is the daemon's. */
async function daemonStep(ctx: Ctx): Promise<Step> {
  const status = await new Promise<number>((resolve, reject) => { http.get({ host: "127.0.0.1", port: ctx.port, path: "/" }, (res) => { res.resume(); resolve(res.statusCode ?? 0); }).on("error", reject); });
  const url = ctx.win.url();
  return {
    problems: failed([[status === 200, `the daemon answered ${status} on /`], [url.startsWith(`${ctx.origin}${PAGE_PATH}`), `the window's URL is ${url}`]]),
    seen: `the daemon answers ${status} on /; the window is at ${ctx.origin}${PAGE_PATH}`,
  };
}

const WANT_POLICY = { "default-src": "'self'", "script-src": "'self'", "style-src": "'self'", "img-src": "'self' data:", "connect-src": "'none'" };

function probeOtherOrigin(win: Page, outside: string) {
  return win.evaluate(async (target: string) => {
    const violations: string[] = [];
    document.addEventListener("securitypolicyviolation", (event) => { violations.push(event.violatedDirective.split(" ")[0]); });
    const otherFetch = await fetch(`${target}/fetch`).then(() => "resolved", (error: Error) => error.name);
    const eventSource = await new Promise<string>((resolve) => {
      const source = new EventSource(`${target}/events`);
      source.onopen = () => { source.close(); resolve("open"); };
      source.onerror = () => { source.close(); resolve("error"); };
    });
    const otherImage = await new Promise<string>((resolve) => {
      const image = new Image();
      image.onload = () => resolve("loaded");
      image.onerror = () => resolve("error");
      image.src = `${target}/img.gif`;
    });
    const dataImage = await new Promise<string>((resolve) => {
      const image = new Image();
      image.onload = () => resolve("loaded");
      image.onerror = () => resolve("error");
      image.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
    });
    const ownFetch = await fetch("/").then((res) => res.status, (error: Error) => error.name);
    await new Promise<void>((resolve) => setTimeout(resolve, 100));
    return { otherFetch, eventSource, otherImage, dataImage, ownFetch, violations };
  }, outside);
}

/** The page's directives, and what the page can and cannot reach under them. */
async function cspStep(ctx: Ctx): Promise<Step> {
  const policy = await ctx.win.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute("content") ?? "");
  const directives = Object.fromEntries(policy.split(";").map((part) => part.trim()).filter(Boolean).map((part) => [part.split(" ")[0], part.split(" ").slice(1).join(" ")]));
  const probe = await probeOtherOrigin(ctx.win, ctx.other.origin);
  return {
    problems: failed([
      [JSON.stringify(directives) === JSON.stringify(WANT_POLICY), `the page's policy reads ${JSON.stringify(directives)}`],
      [probe.otherFetch === "TypeError", `fetch to the other origin: ${probe.otherFetch}`],
      [probe.eventSource === "error", `EventSource to the other origin: ${probe.eventSource}`],
      [probe.otherImage === "error", `an <img> from the other origin: ${probe.otherImage}`],
      [probe.dataImage === "loaded", `a data: image: ${probe.dataImage}`],
      [probe.ownFetch === "TypeError", `fetch of the page's own origin: ${String(probe.ownFetch)}`],
      [JSON.stringify(probe.violations) === JSON.stringify(["connect-src", "connect-src", "img-src", "connect-src"]), `violations: ${JSON.stringify(probe.violations)}`],
      [ctx.other.hits.length === 0, `the other origin saw ${JSON.stringify(ctx.other.hits)}`],
    ]),
    seen: `CSP ${JSON.stringify(WANT_POLICY)}: fetch ${probe.otherFetch}, EventSource ${probe.eventSource}, <img> ${probe.otherImage} refused (violations ${probe.violations.join(",")}), the other origin saw ${ctx.other.hits.length} requests; own-origin fetch ${String(probe.ownFetch)}, data: image ${probe.dataImage}`,
  };
}

/** shell.openExternal is replaced, so no browser opens; main records the window's navigation starts and commits. */
function armMain(app: ElectronApplication): Promise<boolean> {
  return app.evaluate(({ BrowserWindow, shell }) => {
    const nav = { opened: [] as string[], started: [] as string[], committed: [] as string[], stub: undefined as unknown };
    (globalThis as unknown as { __nav: typeof nav }).__nav = nav;
    const replaceable = shell as unknown as { openExternal: unknown };
    nav.stub = replaceable.openExternal = async (url: string) => { await Promise.resolve(); nav.opened.push(url); };
    const contents = BrowserWindow.getAllWindows()[0].webContents;
    contents.on("did-start-navigation", (details) => { if (details.isMainFrame) nav.started.push(details.url); });
    contents.on("did-navigate", (_event, url) => { nav.committed.push(url); });
    return replaceable.openExternal === nav.stub;
  });
}

function addLinks(win: Page, links: Link[]): Promise<void> {
  return win.evaluate((specs) => {
    (window as unknown as { __navMark: number }).__navMark = 1;
    for (const spec of specs) {
      const anchor = document.createElement("a");
      anchor.id = `gate-${spec.id}`;
      anchor.href = spec.href;
      if (spec.target) anchor.target = spec.target;
      anchor.textContent = spec.id;
      anchor.style.cssText = `position:fixed;left:0;top:${spec.top}px;z-index:2147483647;background:#fff;color:#000;padding:4px`;
      document.body.appendChild(anchor);
    }
  }, links);
}

const staysOnPage = (win: Page): Promise<boolean> => win.evaluate(() => (window as unknown as { __navMark?: number }).__navMark === 1).catch(() => false);

/** A click by position, not by locator: Playwright's locators wait for a navigation they saw scheduled, and a navigation
 *  main refuses never ends, so the locator of the next link would wait for it. Each link is 30 px below the last. */
function clickLink(ctx: Ctx, id: string): Promise<void> {
  const link = ctx.links.find((candidate) => candidate.id === id) as Link;
  return ctx.win.mouse.click(14, link.top + 14);
}

/** One click on a link to another origin: it reaches shell.openExternal and the window stays on its page. */
async function followed(ctx: Ctx, id: string, count: number): Promise<{ problems: string[]; left: boolean }> {
  await clickLink(ctx, id);
  const missed = await until(`openExternal after the ${id} link`, 5_000, () => mainState(ctx.app), (state) => state.opened.length >= count).then(() => [], (error: Error) => [error.message]);
  const state = await mainState(ctx.app);
  const left = state.committed.length > 0 || !await staysOnPage(ctx.win);
  return { problems: [...missed, ...(left ? [`the ${id} link took the window off its page: committed ${JSON.stringify(state.committed)}, now ${state.url}`] : [])], left };
}

/** Links to other origins reach the browser and leave the window where it is. */
async function externalLinksStep(ctx: Ctx): Promise<Step> {
  const armed = await armMain(ctx.app);
  if (!armed) return { problems: ["shell.openExternal could not be replaced; no link is followed"], seen: "" };
  await addLinks(ctx.win, ctx.links);
  const problems: string[] = [];
  for (const [at, id] of ["blank", "same", "port", "localhost"].entries()) {
    const result = await followed(ctx, id, at + 1);
    problems.push(...result.problems);
    if (result.left) break;
  }
  const state = await mainState(ctx.app);
  problems.push(...failed([[ctx.other.hits.length === 0, `the other origin saw ${JSON.stringify(ctx.other.hits)} after its link`], [state.windows === 1, `${state.windows} windows`]]));
  return { problems, seen: `four links to other origins (a _blank link, a link, the same host on port ${ctx.other.port}, localhost) reached shell.openExternal and committed no navigation (did-start-navigation fires for the three that are not _blank, then will-navigate refuses them)` };
}

/** window.open: a mailto: and the daemon's own address are refused as `unknown`; a file: address never reaches the handler. */
async function windowOpenStep(ctx: Ctx): Promise<Step> {
  await ctx.win.evaluate(() => { window.open("mailto:nobody@outside.invalid"); });
  await ctx.win.evaluate((address) => { window.open(address); }, `${ctx.origin}/own`);
  await ctx.win.evaluate((address) => { window.open(address); }, ctx.fileUrl);
  const refused = await until("the renderer's refusal of the file: address", 5_000, () => Promise.resolve(refusals(ctx)), (count) => count >= 1).then(() => [], (error: Error) => [error.message]);
  const state = await mainState(ctx.app);
  return {
    problems: [...refused, ...failed([
      [JSON.stringify(state.opened) === JSON.stringify(ctx.links.slice(0, 4).map((link) => link.href)), `shell.openExternal was given ${JSON.stringify(state.opened)}`],
      [state.windows === 1, `${state.windows} windows after the popups`],
      [state.committed.length === 0 && state.url.startsWith(ctx.origin), `the window left its page: committed ${JSON.stringify(state.committed)}, now ${state.url}`],
    ])],
    seen: "window.open of a mailto: and of the daemon's own address opened nothing; window.open of a file: address never reached the handler (the renderer printed \"Not allowed to load local resource\")",
  };
}

/** The daemon's own origin is not filtered: the click navigates. */
async function ownOriginStep(ctx: Ctx): Promise<Step> {
  const target = ctx.links[4].href;
  await clickLink(ctx, "own");
  await until("the own-origin navigation", 15_000, () => mainState(ctx.app), (state) => state.committed.includes(target));
  await waitForApp(ctx.win);
  return { problems: failed([[!await staysOnPage(ctx.win), "a link to the daemon's own origin left the page in place"]]), seen: `a link to the daemon's own origin committed a navigation (${target.slice(ctx.origin.length)}) and was not refused` };
}

/** A navigation to a file: address from the page is refused by the renderer; no navigation starts. */
async function fileLocationStep(ctx: Ctx): Promise<Step> {
  await ctx.win.evaluate((address) => { window.location.href = address; }, ctx.fileUrl);
  const refused = await until("the renderer's second refusal of the file: address", 5_000, () => Promise.resolve(refusals(ctx)), (count) => count >= 2).then(() => [], (error: Error) => [error.message]);
  const state = await mainState(ctx.app);
  return {
    problems: [...refused, ...failed([[!state.started.includes(ctx.fileUrl) && !state.committed.includes(ctx.fileUrl), `a navigation to ${ctx.fileUrl} started`]])],
    seen: "window.location to a file: address: refused by the renderer (\"Not allowed to load local resource\"); main's filter is not consulted and no navigation starts",
  };
}

function blockedFindings(launch: Launch): string[] {
  const blocked = recordsOf(mainRecords(launch), Signal.NAVIGATION_BLOCKED);
  const kinds = blocked.map((rec) => rec.payload.target_kind);
  return failed([
    [JSON.stringify(kinds) === JSON.stringify(EXPECTED_BLOCKED), `NAVIGATION_BLOCKED was ${JSON.stringify(kinds)}, expected ${JSON.stringify(EXPECTED_BLOCKED)}`],
    [blocked.every((rec) => rec.window_id === 1), "a NAVIGATION_BLOCKED named a window other than 1"],
  ]);
}

async function runSteps(ctx: Ctx): Promise<Step[]> {
  const done: Step[] = [];
  for (const step of [daemonStep, cspStep, externalLinksStep, windowOpenStep, ownOriginStep, fileLocationStep]) {
    const result = await step(ctx).catch((error: Error): Step => ({ problems: [error.message], seen: "" }));
    done.push(result);
    if (result.problems.length > 0) break;
  }
  return done;
}

async function realApp(): Promise<Step> {
  const other = await otherOrigin();
  const files = scratchDir("health-nav-file-");
  writeFileSync(join(files, "page.html"), "<title>a local page</title>");
  const launch = launchArgs({ csp: PLANT === "csp" ? "bypass" : "enforce" });
  const ui = PLANT === "is-external" ? plantedApp("const isExternal = (url) => {", "const isExternal = (url) => { return false;") : null;
  const app = await electron.launch({ ...launchOptions(launch, ui), timeout: 60_000 });
  const consoleLines: string[] = [];
  const win = await app.firstWindow({ timeout: 30_000 });
  win.on("console", (message) => { consoleLines.push(message.text().slice(0, 160)); });
  await waitForApp(win);
  const origin = new URL(win.url()).origin;
  const links: Link[] = [
    { id: "blank", href: `${OUTSIDE}/blank`, target: "_blank", top: 0 },
    { id: "same", href: `${OUTSIDE}/same`, top: 30 },
    { id: "port", href: `${other.origin}/nav`, top: 60 },
    { id: "localhost", href: `http://localhost:${new URL(origin).port}/`, top: 90 },
    { id: "own", href: `${origin}${PAGE_PATH}&nav=own`, top: 120 },
  ];
  const done = await runSteps({ app, win, other, origin, port: Number(new URL(origin).port), fileUrl: `file://${join(files, "page.html")}`, consoleLines, links });
  await app.close().catch(() => undefined);
  await other.close();
  const problems = done.flatMap((step) => step.problems);
  // The records are compared once every step ran; a run that stopped early has fewer by construction.
  if (problems.length === 0) problems.push(...blockedFindings(launch));
  const kinds = recordsOf(mainRecords(launch), Signal.NAVIGATION_BLOCKED).map((rec) => rec.payload.target_kind);
  launch.cleanup({ keep: problems.length > 0 });
  return { problems, seen: [...done.map((step) => step.seen), `NAVIGATION_BLOCKED in main.jsonl: ${kinds.join(", ")}`].join("\n  - ") };
}

/** The parts a plant runs: the plant lives in one of them, and a part that cannot see it is skipped. */
function selectedParts(): (() => Promise<Step>)[] {
  const parts: (() => Promise<Step>)[] = [];
  if (PLANT === "" || PLANT === "health") parts.push(() => healthOnlyOn200(PLANT === "health" ? plantedApp("if (res.statusCode === 200)", "if (true)") : null));
  if (PLANT === "") parts.push(healthNeverUp);
  if (PLANT !== "health") parts.push(realApp);
  return parts;
}

function report(seen: string[], problems: string[]): number {
  const planted = PLANT ? ` (planted ${PLANT}${problems.length > 0 ? ", as intended" : ": NOT DETECTED"})` : "";
  if (problems.length === 0) console.log(`health_nav_characterization: ok${planted}\n  - ${seen.join("\n  - ")}`);
  else console.error(`health_nav_characterization: FAIL${planted} — ${problems.join("; ")}\n  held before it: ${seen.filter(Boolean).join("; ") || "none"}`);
  return problems.length > 0 || PLANT ? 1 : 0;
}

async function main(): Promise<void> {
  if (!PLANTS.includes(PLANT)) { console.error(`health_nav_characterization: NAV_PLANT must be one of ${PLANTS.filter(Boolean).join(", ")}`); process.exit(2); }
  const seen: string[] = [];
  const problems: string[] = [];
  for (const part of selectedParts()) {
    const step = await part().catch((error: Error): Step => ({ problems: [error.message], seen: "" }));
    seen.push(step.seen);
    problems.push(...step.problems);
    if (problems.length > 0) break;
  }
  process.exit(report(seen, problems));
}

void main();
