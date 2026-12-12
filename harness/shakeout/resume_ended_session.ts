// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Resume-an-ended-session flow, against source or a packaged bundle.
//
// The reported failure (2026-09-29): pick an ended session back up, see
// its old transcript, type a line — the transcript vanished and a new
// session started. Two behaviours hold it fixed:
//   - client: the replayed SessionEnded envelope does not clear sessionId,
//     so sendTurn continues the session (run_controller.ts).
//   - kernel: the turn on an ended session starts a new run on the same
//     record (master ruling 6): the runtime appends a RunStarted with a new
//     run_id and previous_run_id naming the run that ended, then the event,
//     with its kind counts at zero, so the resumed run does not finalise
//     before the model runs.
//
// Steps, on the app's default driver (a real model: this gate checks resume end to end, so it
// is part of the real-model tier; SMOKE_DRIVER=deterministic runs it offline):
//   1. open a session, one turn, wait for park;
//   2. endSession (explicit end unbinds the pane's session);
//   3. attachExisting(that id): the old transcript replays, endedReason set;
//   4. type a line through the real prompt input, press Enter;
//   5. assert: same session id, the old reply still on screen, a new model
//      reply, the turn parks, server status "parked".
//
// It runs `electron .`; SHAKEOUT_APP names a bundle to run instead, and
// SMOKE_TARGET=packaged runs dist-electron/mac-arm64/Substrate.app. HOME is a temp dir, so the run
// never touches ~/.substrate. UV_CACHE_DIR and UV_PYTHON_INSTALL_DIR stay on
// the real home in source mode: uv's content-addressed package and
// interpreter caches are build inputs, not app state, and an empty cache
// would download a Python per run.

import { _electron as electron } from "playwright";
import { join, resolve } from "node:path";
import { scratchDir } from "../library/scratch_folders";
import { bindPaneAsUser } from "../library/binding";
import { SessionStatus } from "../../web/vocabulary/statuses.gen";
import { daemonOf } from "../library/daemon_client";

const REPO_ROOT = resolve(__dirname, "..", "..");
// Source unless a packaged app is named, as launch.ts launchArgs does: in gates:electron this
// gate tested whatever bundle sat in dist-electron (2026-11-08: a clean build left none, ENOENT).
const TARGET =
  process.env.SMOKE_TARGET === "packaged" || process.env.SHAKEOUT_APP ? "packaged" : "source";
const APP_ROOT =
  process.env.SHAKEOUT_APP || join(REPO_ROOT, "dist-electron", "mac-arm64", "Substrate.app");
const FIRST = "reply with the single word ok and use no tools";
const SECOND = "reply with the single word yes and use no tools";

type Snap = {
  sessionId: string | null;
  parkReason: unknown;
  endedReason: unknown;
  transcript: { role: string; text: string }[];
};
type Vm = {
  get(id: number): {
    snapshot(): Snap;
    loadDriverRoster(): Promise<void>;
    pickDriver(n: string): void;
    openSession(o: { driver: string }): Promise<void>;
    sendTurn(t: string): Promise<void>;
    endSession(r?: string): Promise<void>;
    attachExisting(id: string): Promise<void>;
  } | null;
  spawn(id: number): unknown;
};

// A failed check throws, so the finally below always closes the app and its backend.
function die(msg: string): never {
  throw new Error(msg);
}

async function main(): Promise<void> {
  const home = scratchDir("resume-home-");
  const userData = scratchDir("resume-ud-");
  const env = {
    ...process.env,
    HOME: home,
    UV_CACHE_DIR: join(process.env.HOME || "", ".cache/uv"),
    UV_PYTHON_INSTALL_DIR: join(process.env.HOME || "", ".local/share/uv/python"),
  } as Record<string, string>;
  const app =
    TARGET === "source"
      ? await electron.launch({
          args: [REPO_ROOT, "--user-data-dir=" + userData],
          env,
          timeout: 60_000,
        })
      : await electron.launch({
          executablePath: join(APP_ROOT, "Contents", "MacOS", "Substrate"),
          args: ["--user-data-dir=" + userData],
          env,
          timeout: 60_000,
        });
  const stderr: string[] = [];
  app.process().stderr?.on("data", (b) => stderr.push(b.toString()));
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await win.waitForFunction(
      () => (window as unknown as { __vm?: unknown }).__vm != null,
      undefined,
      { timeout: 30_000 },
    );

    // Bind pane 1 the way a user does: Enter in the path input picks the per-session sandbox.
    await bindPaneAsUser(win);

    // 1. Open + first turn.
    const defaults = await daemonOf(win).json<{ default?: string }>("/api/models");
    const sid = await win.evaluate(
      async ([first, override, fallback]) => {
        const vm = (window as unknown as { __vm: Vm }).__vm;
        const c = (vm.get(1) ?? vm.spawn(1)) as NonNullable<ReturnType<Vm["get"]>>;
        await c.loadDriverRoster();
        const drv = override || fallback;
        if (!drv) throw new Error("no default driver");
        c.pickDriver(drv);
        await c.openSession({ driver: drv });
        await c.sendTurn(first);
        return c.snapshot().sessionId;
      },
      [FIRST, process.env.SMOKE_DRIVER || "", defaults.default ?? ""] as const,
    );
    if (!sid) die("no session opened");
    await win.waitForFunction(
      () => (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot().parkReason != null,
      undefined,
      { timeout: 180_000 },
    );
    const firstReply = await win.evaluate(() => {
      const t = (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot().transcript;
      return (
        t
          .filter((r) => r.role === "model")
          .map((r) => r.text)
          .pop() ?? ""
      );
    });
    if (!firstReply) die("first turn produced no model reply");

    // 2. Explicit end.
    await win.evaluate(async () => {
      await (window as unknown as { __vm: Vm }).__vm.get(1)!.endSession("user_end");
    });

    // 3. Pick it back up.
    await win.evaluate(async (id) => {
      await (window as unknown as { __vm: Vm }).__vm.get(1)!.attachExisting(id);
    }, sid);
    await win
      .waitForFunction(
        (reply) => {
          const s = (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot();
          return (
            s.endedReason != null &&
            s.transcript.some((r) => r.role === "model" && r.text === reply)
          );
        },
        firstReply,
        { timeout: 30_000 },
      )
      .catch(() => die("attach did not replay the ended session's transcript"));

    // 4. Type through the real prompt input.
    const prompt = win.locator("[data-input-bar]").first();
    await prompt.waitFor({ state: "visible", timeout: 15_000 });
    await prompt.click();
    await prompt.type(SECOND, { delay: 10 });
    await win.keyboard.press("Enter");

    // 5. Same session, old reply kept, new reply, parked.
    await win
      .waitForFunction(
        (a) => {
          const s = (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot();
          const models = s.transcript.filter((r) => r.role === "model");
          return (
            s.parkReason != null &&
            models.length >= 2 &&
            models[models.length - 1].text !== a.firstReply
          );
        },
        { firstReply },
        { timeout: 180_000 },
      )
      .catch(() => die("resumed turn produced no second model reply"));
    const after = await win.evaluate(() =>
      (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot(),
    );
    if (after.sessionId !== sid)
      die("typing opened a new session: " + after.sessionId + " (expected " + sid + ")");
    if (!after.transcript.some((r) => r.role === "model" && r.text === firstReply))
      die("old transcript was wiped on resume");
    const status = (await daemonOf(win).get("/api/session/" + sid)).status as string;
    if (status !== SessionStatus.PARKED)
      die("server status after resume is " + status + ", expected parked");
    const second = after.transcript
      .filter((r) => r.role === "model")
      .map((r) => r.text)
      .pop();
    process.stdout.write(
      "resume_ended_session[" +
        TARGET +
        "]: ok — " +
        sid +
        " ended, re-attached, resumed; replies " +
        JSON.stringify([firstReply, second]) +
        ", status " +
        status +
        "\n",
    );
    code = 0;
  } catch (err) {
    process.stderr.write(
      "resume_ended_session: " +
        (err instanceof Error ? err.message : String(err)) +
        "\n--- stderr ---\n" +
        stderr.join("").slice(-3000) +
        "\n",
    );
  } finally {
    await app.close().catch(() => undefined);
  }
  process.exit(code);
}

main();
