// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Background-tasks gate (UI sprint 105), driven in the Electron app itself.
//
// A real model turn starts `sleep 301` with run_in_background. The activity strip must list the
// task with a stop link; clicking stop must end it: the daemon reports it stopped and no
// `sleep 301` process is left. Claude Code's /tasks is the reference.
//
// Runs against source (`electron .`) by default; TASKS_APP=<path to Substrate.app> runs the
// packaged bundle. Drives the app's default model (`default` in /api/models); TASKS_DRIVER
// overrides. Counts only `sleep 301` processes under this run's own backend (found by its
// SUBSTRATE_HOME).
//
//   npx tsx harness/shakeout/tasks_gate.ts

import { _electron as electron, type ElectronApplication } from "playwright";
import { join, resolve } from "node:path";
import { scratchDir } from "../library/scratch_folders";
import { backendPids, descendantsMatching } from "../library/process_lookup";
import { TaskStatus } from "../../web/vocabulary/statuses.gen";
import { daemonOf } from "../library/daemon_client";

const REPO_ROOT = resolve(__dirname, "..", "..");
const APP = process.env.TASKS_APP || "";
const DRIVER_OVERRIDE = process.env.TASKS_DRIVER || "";
const fails: string[] = [];
const check = (ok: boolean, what: string) => {
  process.stdout.write(`${ok ? "ok  " : "FAIL"} ${what}\n`);
  if (!ok) fails.push(what);
};

const state = scratchDir("tasks-state-");

function launch(): Promise<ElectronApplication> {
  const userData = scratchDir("tasks-userdata-");
  const env = { ...process.env, SUBSTRATE_HOME: state } as Record<string, string>;
  return APP
    ? electron.launch({
        executablePath: join(APP, "Contents", "MacOS", "Substrate"),
        args: ["--user-data-dir=" + userData],
        env,
      })
    : electron.launch({ args: [REPO_ROOT, "--user-data-dir=" + userData], env });
}

const sleepers = (): number => descendantsMatching(backendPids(state), /^sleep 301$/).length;

(async () => {
  let app: ElectronApplication | null = null;
  try {
    app = await launch();
    const before = sleepers();
    const win = await app.firstWindow({ timeout: 30_000 });
    await win.waitForLoadState("load");
    await win.waitForFunction(() => (window as any).__vm != null, undefined, { timeout: 15_000 });
    const defaults = await daemonOf(win).json<{ default?: string }>("/api/models");
    const sid = await win.evaluate(
      async ([override, fallback]) => {
        const c = (window as any).__vm.get(1) ?? (window as any).__vm.spawn(1);
        await c.loadDriverRoster();
        const drv = override || fallback;
        if (!drv) throw new Error("no default driver in /api/models and TASKS_DRIVER unset");
        c.pickDriver(drv);
        await c.openSession({ driver: drv });
        void c.sendTurn(
          "Call the bash tool with cmd 'sleep 301' and run_in_background true. Then reply with the word ok.",
        );
        return c.snapshot().sessionId as string;
      },
      [DRIVER_OVERRIDE, defaults.default ?? ""] as const,
    );
    await win.waitForSelector("[data-vm-task-stop]", { timeout: 120_000 });
    const label = await win.locator("[data-vm-tasks]").first().innerText();
    check(
      /sleep 301/.test(label),
      `the strip lists the task (${label.replace(/\s+/g, " ").trim()})`,
    );
    check(sleepers() === before + 1, "one sleep 301 process is running");
    const taskId = await win
      .locator("[data-vm-task-stop]")
      .first()
      .getAttribute("data-vm-task-stop");
    await win.locator("[data-vm-task-stop]").first().click();
    await win.waitForSelector("[data-vm-task-stop]", { state: "detached", timeout: 15_000 });
    check(true, "the task line left the strip after stop");
    const tasks = (
      await daemonOf(win).json<{
        tasks: { task_id: string; status: string; stopped_because: string | null }[];
      }>(`/api/session/${encodeURIComponent(sid)}/tasks`)
    ).tasks;
    const t = tasks.find((x) => x.task_id === taskId);
    check(
      !!t && t.status === TaskStatus.STOPPED && t.stopped_because === "stopped from the app",
      `the daemon reports ${taskId} stopped from the app (${t ? t.status + ", " + t.stopped_because : "missing"})`,
    );
    check(sleepers() === before, "no sleep 301 process is left");
  } catch (e) {
    check(false, `flow error: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await app?.close().catch(() => undefined);
  }
  process.stdout.write(
    fails.length ? `tasks_gate: ${fails.length} FAILED\n` : "tasks_gate: all passed\n",
  );
  process.exit(fails.length ? 1 : 0);
})();
