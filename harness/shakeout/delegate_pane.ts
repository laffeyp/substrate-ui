// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A delegate child opens an interactive pane beside its caller (UI sprint 183; kernel K333).
//
// Steps, on a deterministic session whose one turn calls `delegate` (driver_params.script):
//   1. bind pane 1 as a user; open the session with its script and attach pane 1; send a message;
//   2. a pane opens on its own on the child session (the caller's only child), and shows the
//      delegated task as the child's first message;
//   3. the caller's delegate call returns, and the child's pane is still open;
//   4. a line typed in the child's pane reaches the child's record as its next message;
//   5. the window's trace (vocabulary v0.14): the child's pane is written PANE_OPENED delegate and
//      PANE_BOUND session child with the child's id, in its own pane's context.

import { _electron as electron } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { vmTapeStartingWith, waitForApp } from "../library/window_reading";
import { windowRecords } from "../library/trace_reading";
import { daemonOf } from "../library/daemon_client";
import { scratchDir } from "../library/scratch_folders";

type Row = { role: string; text: string };
type Snap = { sessionId: string | null; transcript: Row[]; viewOnly: string | null };
type Vm = { get(id: number): { snapshot(): Snap } | null; paneIds(): number[] };

const TASK = "say hello from the child";

async function main(): Promise<void> {
  const launch = launchArgs();
  const folder = scratchDir("delegate-pane-");
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win, "deterministic", { folder });
    const script = [["delegate", [{ task: TASK }]]];
    const sid = (
      await daemonOf(win).post("/api/session", {
        driver: "deterministic",
        workspace: folder,
        driver_params: { script },
      })
    ).session_id as string;
    await win.evaluate(async (id) => {
      await (
        window as unknown as {
          __vm: { get(n: number): { attachExisting(i: string): Promise<void> } };
        }
      ).__vm
        .get(1)
        .attachExisting(id);
    }, sid);
    const snap = (id: number) =>
      win.evaluate((n) => (window as unknown as { __vm: Vm }).__vm.get(n)?.snapshot() ?? null, id);
    const input1 = win.locator("[data-input-bar]").first();
    await input1.click();
    await input1.fill("delegate it");
    await win.keyboard.press("Enter");

    // 2. The child's pane.
    let child = "";
    for (const deadline = Date.now() + 30_000; !child && Date.now() < deadline;) {
      const kids = (await daemonOf(win).get(`/api/session/${sid}/children`)).children as {
        session_id: string;
      }[];
      if (kids.length === 1) child = kids[0].session_id;
      else await win.waitForTimeout(200);
    }
    if (!child)
      throw new Error(
        `no child session; pane 1: ${JSON.stringify((await snap(1))?.transcript.map((r) => r.text))}`,
      );
    const childPane = await win
      .waitForFunction(
        (c) => {
          const vm = (window as unknown as { __vm: Vm }).__vm;
          return vm.paneIds().find((id) => vm.get(id)?.snapshot().sessionId === c) ?? null;
        },
        child,
        { timeout: 15_000 },
      )
      .then((h) => h.jsonValue() as Promise<number>)
      .catch(async () => {
        throw new Error(
          `no pane opened on ${child}; tape ${JSON.stringify(await vmTapeStartingWith(win, "DELEGATE"))}`,
        );
      });
    await win
      .waitForFunction(
        ([n, task]) => {
          const t =
            (window as unknown as { __vm: Vm }).__vm.get(n as number)?.snapshot().transcript ?? [];
          return t.some((r) => r.role === "user" && r.text === task);
        },
        [childPane, TASK] as const,
        { timeout: 15_000 },
      )
      .catch(async () => {
        throw new Error(
          `the child's pane lacks its task: ${JSON.stringify((await snap(childPane))?.transcript.map((r) => r.text))}`,
        );
      });
    const cs = (await snap(childPane))!;
    if (cs.viewOnly) throw new Error(`the child's pane is view-only: ${cs.viewOnly}`);

    // 3. The caller's call returned; the child's pane stays.
    await win.waitForFunction(
      () => {
        const t = (window as unknown as { __vm: Vm }).__vm.get(1)?.snapshot().transcript ?? [];
        return t.some((r) => r.text.startsWith("· returned"));
      },
      undefined,
      { timeout: 30_000 },
    );
    if (
      !(await win.evaluate(() => (window as unknown as { __vm: Vm }).__vm.paneIds())).includes(
        childPane,
      )
    )
      throw new Error("the child's pane closed");

    // 4. A typed line reaches the child.
    const panes = await win.evaluate(() => (window as unknown as { __vm: Vm }).__vm.paneIds());
    const childInput = win.locator("[data-input-bar]").nth(panes.indexOf(childPane));
    await childInput.click();
    await childInput.fill("and one more thing");
    await win.keyboard.press("Enter");
    await win
      .waitForFunction(
        (c) => {
          const vm = (window as unknown as { __vm: Vm }).__vm;
          const id = vm.paneIds().find((p) => vm.get(p)?.snapshot().sessionId === c);
          const t = id === undefined ? [] : vm.get(id)!.snapshot().transcript;
          const at = t.findIndex((row) => row.text === "and one more thing");
          return at >= 0 && t.slice(at + 1).some((row) => row.text.startsWith("· returned"));
        },
        child,
        { timeout: 30_000 },
      )
      .catch(async () => {
        throw new Error(
          `the typed line did not reach the child: ${JSON.stringify((await snap(childPane))?.transcript.map((r) => r.text))}`,
        );
      });
    const record = await daemonOf(win).get(`/api/session/${child}`);
    // 5. The trace.
    await app.close();
    const mine = windowRecords(launch).filter(
      (r) => r.pane_id === childPane && r.payload.pane_id === childPane,
    );
    if (!mine.some((r) => r.name === "PANE_OPENED" && r.payload.cause === "delegate"))
      throw new Error(
        `pane ${childPane}: no PANE_OPENED delegate; ${JSON.stringify(mine.filter((r) => r.name.startsWith("PANE_")))}`,
      );
    if (
      !mine.some(
        (r) =>
          r.name === "PANE_BOUND" && r.payload.how === "child" && r.payload.session_id === child,
      )
    )
      throw new Error(
        `pane ${childPane}: no PANE_BOUND child ${child}; ${JSON.stringify(mine.filter((r) => r.name.startsWith("PANE_")))}`,
      );
    console.log(
      `delegate_pane: ok — ${sid} delegated; child ${child} (${(record as { driver: string }).driver}) opened pane ${childPane}, interactive; it stayed after the call returned and took a typed message; written opened and bound as the child's`,
    );
    code = 0;
  } catch (e) {
    console.error(`delegate_pane: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

main();
