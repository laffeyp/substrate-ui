// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The graph's model lane on a session whose record holds several runs.
//
// Under master ruling 6 (building blocks B9) a turn on an ended session starts a new run: the
// record closes each stretch with RunFinalised, and the next turn appends RunStarted with a new
// run_id and previous_run_id naming the run before, then the event. Every row after the first
// RunFinalised still draws a model lane cell, and the side graph still draws one model segment per
// stretch.
//
// Steps, in the Electron app with its own SUBSTRATE_HOME, on the deterministic driver:
//   1. open a session; turn "one"; end; turn "two"; end; reload (the pane reattaches); "three";
//   2. the record holds three RunStarted, each after the first right after a RunFinalised, each
//      with previous_run_id naming the run before it;
//   3. reveal the graph (ctrl+`), down view: every row after the first `RunFinalised` row has a
//      model lane cell drawn (not transparent);
//   4. side view: the model lane holds three segments (two closed stretches and the open one).

import { _electron as electron } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { closeWithin, launchArgs } from "../library/launch";
import { waitForApp, waitForReattached } from "../library/window_reading";
import { windowRecords } from "../library/trace_reading";
import { daemonOf } from "../library/daemon_client";
import { readEnvelopes, sessionRecord, type RecordEnvelope } from "../library/record_reading";

type Pane = {
  snapshot(): { sessionId: string | null; transcript: { role: string; text: string }[] };
  openSession(o: { driver: string }): Promise<void>;
  sendTurn(t: string): Promise<void>;
  attachExisting(id: string): Promise<void>;
};
type Vm = { get(id: number): Pane | null };

const STARTED = "substrate.RunStarted";
const FINALISED = "substrate.RunFinalised";

function assertRunsOnRecord(envelopes: RecordEnvelope[]): void {
  const starts = envelopes.filter((env) => env.kind === STARTED);
  if (starts.length !== 3) {
    const finals = envelopes.filter((env) => env.kind === FINALISED).length;
    throw new Error(
      `the record holds ${starts.length} RunStarted; B9 writes 3, a second RunStarted after each ` +
        `RunFinalised (${finals} RunFinalised)`,
    );
  }
  starts.slice(1).forEach((start, at) => {
    const before = envelopes[envelopes.indexOf(start) - 1];
    if (before?.kind !== FINALISED) {
      throw new Error(`RunStarted at seq ${start.seq} follows ${before?.kind}, not ${FINALISED}`);
    }
    const want = String(starts[at].payload.run_id);
    const got = String(start.payload.previous_run_id);
    if (got !== want) {
      throw new Error(`RunStarted at seq ${start.seq}: previous_run_id ${got}, expected ${want}`);
    }
  });
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);

    const sid = await win.evaluate(async () => {
      const pane = (window as unknown as { __vm: Vm }).__vm.get(1)!;
      await pane.openSession({ driver: "deterministic" });
      return pane.snapshot().sessionId!;
    });
    const api = daemonOf(win);
    for (const text of ["one", "two"]) {
      await api.call("POST", `/api/session/${sid}/turn`, { text });
      await api.call("POST", `/api/session/${sid}/end`, { source: "user_end" });
    }

    await win.reload();
    await waitForApp(win);
    await waitForReattached(win, sid); // the reload reattaches the session from the URL
    await win.evaluate(async () => {
      await (window as unknown as { __vm: Vm }).__vm.get(1)!.sendTurn("three");
    });
    await win.waitForFunction(
      () => {
        const rows = (window as unknown as { __vm: Vm }).__vm.get(1)!.snapshot().transcript;
        const at = rows.findIndex((r) => r.role === "user" && r.text === "three");
        return at >= 0 && rows.slice(at + 1).some((r) => r.role === "model");
      },
      undefined,
      { timeout: 15_000 },
    );

    assertRunsOnRecord(readEnvelopes(sessionRecord(launch.state, sid)));

    await win.keyboard.press("Meta+m");
    const rowSel = 'div[title="click to inspect · click again to close"]';
    await win.locator(rowSel).first().waitFor({ state: "visible", timeout: 15_000 });

    // Down view: each row's first lane cell is the model lane.
    const rows = await win.locator(rowSel).evaluateAll((els) =>
      els.map((el) => {
        const lanes = el.querySelector("span");
        const cell = lanes ? (lanes.querySelector("span") as HTMLElement | null) : null;
        const kind = (el.children[3] as HTMLElement | undefined)?.innerText || "";
        return { kind: kind.trim(), model: cell ? getComputedStyle(cell).backgroundColor : "" };
      }),
    );
    const firstEnd = rows.findIndex((r) => r.kind === "RunFinalised");
    if (firstEnd < 0) throw new Error(`no RunFinalised row among ${rows.length} rows`);
    const blank = rows
      .slice(firstEnd + 1)
      .filter((r) => r.model === "" || r.model === "rgba(0, 0, 0, 0)");
    if (blank.length) {
      throw new Error(
        `${blank.length} of ${rows.length - firstEnd - 1} rows after the first end have no model lane (${blank
          .slice(0, 4)
          .map((r) => r.kind)
          .join(", ")})`,
      );
    }

    // Side view: the model lane's segments.
    await win.getByText("side", { exact: false }).filter({ hasText: /side$/ }).first().click();
    const modelSegs = await win.evaluate(() => {
      const labels = Array.from(document.querySelectorAll("span")).filter(
        (s) => s.textContent === "model" && s.style.visibility === "hidden",
      );
      const row = labels[0]?.parentElement;
      const track = row ? row.children[1] : null;
      return track ? track.children.length : -1;
    });
    if (modelSegs !== 3)
      throw new Error(
        `side graph model lane has ${modelSegs} segments; expected 3 (two ended stretches and the open one)`,
      );

    // Sprint 377: after the reload, pane 1 is opened before its session is attached (Layer 3), in
    // the trace read once the app has closed.
    await closeWithin(app, 15_000);
    const recs = windowRecords(launch);
    const boots = recs.map((r, i) => (r.name === "WINDOW_BOOTED" ? i : -1)).filter((i) => i >= 0);
    const after = recs
      .slice(boots[boots.length - 1])
      .filter(
        (r) => r.pane_id === 1 && (r.name === "PANE_OPENED" || r.name === "SESSION_ATTACH_STARTED"),
      )
      .map((r) => r.name);
    if (boots.length < 2 || after.join(",") !== "PANE_OPENED,SESSION_ATTACH_STARTED")
      throw new Error(
        `after the reload pane 1 wrote ${after.join(", ") || "neither"}; want PANE_OPENED, then SESSION_ATTACH_STARTED (${boots.length} WINDOW_BOOTED)`,
      );
    console.log(
      `graph_model_lane_on_resume: ok — ${rows.length - firstEnd - 1} rows after the first end carry the model lane; side model lane has ${modelSegs} segments (${sid})`,
    );
    code = 0;
  } catch (e) {
    console.error(`graph_model_lane_on_resume: FAIL — ${(e as Error).message}`);
  } finally {
    await closeWithin(app, 15_000);
    launch.cleanup();
  }
  process.exit(code);
}

main();
