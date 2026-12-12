// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A session's opening prompt pieces are written once, even across a quit and reopen of the app
// (kernel K265), and each run on the record is started once.
//
// Under master ruling 6 (building blocks B9) a quit ends the session with a RunFinalised, and
// the next turn on that record starts a new run: one substrate.RunStarted per run, the second
// with a previous_run_id naming the first. The record after the reopen holds two RunStarted,
// linked. The PromptFragment records are written once, before the first UserMessage, and the
// second turn's prompt names the same fragments.
//
// Steps, in the Electron app with its own SUBSTRATE_HOME, on the deterministic driver:
//   1. open a session, send "one", wait for the reply, quit the app;
//   2. reopen the app on the same SUBSTRATE_HOME, attach the session, send "two", wait for the reply;
//   3. read the session's record from disk: two RunStarted, the second's previous_run_id the
//      first's run_id; at least one PromptFragment, every one written before the UserMessage
//      "one"; the "two" turn's prompt names the same fragments.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { waitForApp } from "../library/window_reading";

type Row = { role: string; text: string };
type Pane = {
  snapshot(): { sessionId: string | null; transcript: Row[] };
  openSession(o: { driver: string }): Promise<void>;
  sendTurn(t: string): Promise<void>;
  attachExisting(id: string): Promise<void>;
};
type Vm = { get(id: number): Pane | null };
type Env = { seq: number; kind: string; payload: Record<string, unknown> };

async function replies(win: Page): Promise<number> {
  return win.evaluate(() => (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot().transcript.filter((r) => r.role === "model").length);
}

async function waitForReplies(win: Page, n: number): Promise<void> {
  await win.waitForFunction(
    (want) => (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot().transcript.filter((r) => r.role === "model").length >= want,
    n, { timeout: 20_000 },
  );
}

async function closeWithin(app: ElectronApplication, limitMs: number): Promise<void> {
  const child = app.process();
  const gaveUp = new Promise((done) => setTimeout(done, limitMs));
  await Promise.race([app.close().catch(() => undefined), gaveUp]);
  child.kill("SIGKILL");
}

function readRecord(state: string, sid: string): Env[] {
  const dir = join(state, "sessions", sid, "record");
  const files = readdirSync(dir).filter((f) => /^events-\d+.*\.jsonl$/.test(f)).sort();
  // A large payload is stored as {"$blob": "sha256:<hex>"} under blobs/sha256/<hex[0:2]>/<hex>;
  // the default bundle (UI sprint 121) makes PromptComposed large enough to be one.
  const resolve = (env: Env): Env => {
    const ref = (env.payload as { $blob?: string } | undefined)?.$blob;
    if (typeof ref !== "string" || !ref.startsWith("sha256:")) return env;
    const hex = ref.slice("sha256:".length);
    const payload = JSON.parse(readFileSync(join(dir, "blobs", "sha256", hex.slice(0, 2), hex), "utf8"));
    return { ...env, payload } as Env;
  };
  return files.flatMap((f) =>
    readFileSync(join(dir, f), "utf8").split("\n").filter(Boolean).map((l) => resolve(JSON.parse(l) as Env)),
  );
}

function assertRecord(envs: Env[], sid: string): string {
  const starts = envs.filter((e) => e.kind === "substrate.RunStarted");
  const fragments = envs.filter((e) => e.kind === "PromptFragment");
  const one = envs.find((e) => e.kind === "UserMessage" && e.payload.text === "one");
  const two = envs.find((e) => e.kind === "UserMessage" && e.payload.text === "two");
  if (!one || !two) throw new Error(`turns missing: one=${!!one} two=${!!two}`);
  if (starts.length !== 2) {
    throw new Error(
      `${starts.length} RunStarted on the record; B9 writes 2, the second started by turn "two"`,
    );
  }
  const first = String(starts[0].payload.run_id);
  const linked = String(starts[1].payload.previous_run_id);
  if (linked !== first) {
    throw new Error(
      `second RunStarted at seq ${starts[1].seq}: previous_run_id ${linked}, expected ${first}`,
    );
  }
  if (!fragments.length) throw new Error("no PromptFragment on the record");
  const late = fragments.filter((f) => f.seq > one.seq);
  if (late.length) {
    throw new Error(`PromptFragment after the first message at seqs ${late.map((f) => f.seq).join(", ")}`);
  }
  const prompt = envs.filter((e) => e.kind === "PromptComposed" && e.seq > two.seq).pop();
  const used = ((prompt?.payload.fragment_seqs as number[] | undefined) ?? []).slice();
  used.sort((a, b) => a - b);
  const all = fragments.map((f) => f.seq);
  if (JSON.stringify(used) !== JSON.stringify(all)) {
    throw new Error(`turn two's prompt used fragments ${used.join(", ")}; the record holds ${all.join(", ")}`);
  }
  return (
    `session_prompt_once_across_restart: ok — ${fragments.length} fragments at seqs ` +
    `${JSON.stringify(all)}, all before "one" (seq ${one.seq}); "two" (seq ${two.seq}) after a ` +
    `restart reused them; 2 RunStarted, the second linked to the first (${sid})`
  );
}

async function main(): Promise<void> {
  const launch = launchArgs();
  let code = 1;
  let app: ElectronApplication | undefined;
  try {
    app = await electron.launch({ ...launch.options, timeout: 60_000 });
    let win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    const sid = await win.evaluate(async () => {
      const pane = (window as unknown as { __vm: Vm }).__vm.get(1)!;
      await pane.openSession({ driver: "deterministic" });
      await pane.sendTurn("one");
      return pane.snapshot().sessionId!;
    });
    await waitForReplies(win, 1);
    await closeWithin(app, 15_000);
    app = undefined;

    app = await electron.launch({ ...launch.options, timeout: 60_000 });
    win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await win.evaluate(async (id) => { await (window as unknown as { __vm: Vm }).__vm.get(1)!.attachExisting(id); }, sid);
    const before = await replies(win);
    await win.evaluate(async () => { await (window as unknown as { __vm: Vm }).__vm.get(1)!.sendTurn("two"); });
    await waitForReplies(win, before + 1);
    await closeWithin(app, 15_000);
    app = undefined;

    console.log(assertRecord(readRecord(launch.state, sid), sid));
    code = 0;
  } catch (e) {
    console.error(`session_prompt_once_across_restart: FAIL — ${(e as Error).message}`);
  } finally {
    if (app) await closeWithin(app, 15_000);
    launch.cleanup();
  }
  process.exit(code);
}

main();
