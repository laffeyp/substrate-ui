// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Editing in the editor's centre under vim and nano (sprint 423; roadmap 2026-11-09-code-editor r8,
// E4; D53). A real repository, src/cart.ts and app.py. These agree:
//   vim (the default): Escape in the code stays in the editor; `0 i` text Escape inserts at the
//   line's
//            start; `dd` removes the line and `u` brings it back; the buffer is marked unsaved and
//            the file on disk is unchanged; a hand save to another file lands on the record and the
//            unsaved buffer stays as typed; a trip to another tab and back keeps it;
//   nano (chosen in ⌘, settings): typing inserts; ⌃K twice cuts two lines into one buffer and ⌃U
//   puts
//            both back; ⌃X leaves for the pane;
//   standard (the default, sprint 427): a click and typing edit the buffer;
//   after the session ends (sprint 427: the editor is an editor whether the session is on or off),
//   the editor reopens on the unsaved buffer as typed and takes typing;
//   truth  — the file's bytes on disk (sha-256) are those of the commit at the end: nothing was
//          saved;
//   signals — EDITOR_OPENED binding vim then nano; EDITOR_DRAWN binding nano after the switch;
//   KEY_ROUTED
//            Escape and Control+k to the editor; VIEW_CHANGED editor→panes cause key once, from ⌃X;
//   pixels — the anchor decodes from a screenshot of the edited buffer and names an EDITOR_DRAWN.
// SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { chooseKeyLayout } from "../library/pane_driving";
import { launchArgs } from "../library/launch";
import { settled, unsavedBuffers, untilSettled, waitForApp } from "../library/window_reading";
import { bootedPayload, buildKind, windowRecords } from "../library/trace_reading";
import { daemonOf } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import { writesNotAtDaemon } from "../library/service_host_route_checks";
import { readPixels } from "../pixel/editor_anchor_reading";
import { scratchRepository } from "../library/scratch_repository";
import { runFolder } from "../library/run_folder";
import { setContentSize } from "../library/main_process_driving";

const sha = (f: string) => createHash("sha256").update(readFileSync(f)).digest("hex");

async function lines(win: Page): Promise<string[]> {
  // A string, not a function: tsx wraps named functions in a __name helper the page lacks.
  return win.evaluate(
    `(() => { var r = document.querySelector("[data-editor-code]").shadowRoot; return r ? Array.from(r.querySelectorAll(".cm-line")).map(function (e) { return e.textContent; }) : []; })()`,
  );
}
const inEditor = (win: Page) => win.evaluate(() => !!document.querySelector("[data-editor-view]"));
async function main(): Promise<void> {
  const shots = runFolder("sprint-423", buildKind());
  const base = Array.from({ length: 12 }, (_, i) => `export const line${i + 1} = ${i + 1};`);
  const repo = scratchRepository("editor-editing", {
    files: {
      "src/cart.ts": base.join("\n") + "\n",
      "app.py": "def total(items):\n    return sum(items)\n",
    },
  });
  const launch = launchArgs();
  // Sprint 717: a relay in front of the daemon's socket records every request the hosts send it; a
  // save is the service host's and the daemon must not have written a file.
  const relay = watchDaemon(launch, "editor_editing");
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let status = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await setContentSize(app);
    await win.waitForFunction(() => window.innerWidth === 1512, undefined, { timeout: 10_000 });
    await bindPaneAsUser(win, "deterministic", { folder: repo });
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill("hello");
    await win.keyboard.press("Enter");
    await win.waitForFunction(
      () =>
        !!(
          window as unknown as {
            __vm?: { get(n: number): { snapshot(): { parkReason: unknown } } };
          }
        ).__vm
          ?.get(1)
          ?.snapshot().parkReason,
      undefined,
      { timeout: 30_000 },
    );
    const sid = await win.evaluate(
      () =>
        (
          window as unknown as { __vm: { get(n: number): { snapshot(): { sessionId: string } } } }
        ).__vm
          .get(1)
          .snapshot().sessionId,
    );
    const ws = await win.evaluate(
      () =>
        (
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { workspacePath: string } } };
          }
        ).__vm
          .get(1)
          .snapshot().workspacePath,
    );
    const cart = join(ws, "src/cart.ts");
    const before = sha(cart);
    await win.keyboard.press("Meta+Shift+E");
    await win.locator('[data-tree-row="src"]').first().click();
    await win.locator('[data-tree-row="src/cart.ts"]').first().click();
    await untilSettled(
      win,
      "the file's lines",
      () => lines(win),
      (l) => l.length === 13,
      10_000,
    );
    const binding0 = await win.getAttribute("[data-editor-code]", "data-binding");
    if (binding0 !== "standard") throw new Error(`the default binding is ${binding0}`);
    // The default editor: click at a line's start and type.
    await win.locator("[data-editor-code] .cm-line", { hasText: "line1 = 1" }).first().click();
    await win.keyboard.press("Meta+ArrowLeft");
    await win.keyboard.type("S ");
    await untilSettled(
      win,
      "typing under the standard binding",
      () => lines(win),
      (l) => l[0] === "S export const line1 = 1;",
      10_000,
    );
    await win.keyboard.press("Backspace");
    await win.keyboard.press("Backspace");
    await untilSettled(
      win,
      "Backspace under the standard binding",
      () => lines(win),
      (l) => l[0] === "export const line1 = 1;",
      10_000,
    );
    await chooseKeyLayout(win, "vim");

    // vim. Escape in the code stays in the editor.
    await win.locator("[data-editor-code] .cm-line", { hasText: "line3 = 3" }).first().click();
    await win.keyboard.press("Escape");
    await settled(win);
    if (!(await inEditor(win))) throw new Error("Escape in the code under vim left the editor");
    await win.keyboard.type("0i");
    await win.keyboard.type("// vim ");
    await win.keyboard.press("Escape");
    await untilSettled(
      win,
      "line 3 after `0 i` and typing",
      () => lines(win),
      (l) => l[2] === "// vim export const line3 = 3;",
      10_000,
    );
    if (!(await inEditor(win))) throw new Error("Escape after insert left the editor");
    await win.keyboard.type("dd");
    await untilSettled(
      win,
      "after dd",
      () => lines(win),
      (l) => l.length === 12 && l[2] === "export const line4 = 4;",
      10_000,
    );
    await win.keyboard.type("u");
    const typed = await untilSettled(
      win,
      "after u",
      () => lines(win),
      (l) => l.length === 13 && l[2] === "// vim export const line3 = 3;",
      10_000,
    );
    await untilSettled(
      win,
      "the unsaved buffers",
      () => unsavedBuffers(win),
      (u) => JSON.stringify(u) === JSON.stringify(["src/cart.ts"]),
      10_000,
    );
    if (sha(cart) !== before) throw new Error("the file on disk changed with no save");
    const shot = join(shots, "vim.png");
    const px = await readPixels(win, shot, 0);
    if ("error" in px.anchor) throw new Error(`the anchor does not decode: ${px.anchor.error}`);

    // A write landing on the record (a hand save to another file) reads the file again; the buffer
    // stays.
    const writes = await win.evaluate(
      () =>
        (
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { rawEnvelopes: unknown[] } } };
          }
        ).__vm
          .get(1)
          .snapshot().rawEnvelopes.length,
    );
    const put = (
      await daemonOf(win).call("PUT", `/api/session/${encodeURIComponent(sid)}/file?path=app.py`, {
        text: "def total(items):\n    return sum(items)  # by hand\n",
        view: "editor",
      })
    ).status;
    if (put !== 200) throw new Error(`the hand save to app.py: ${put}`);
    await win.waitForFunction(
      (n) =>
        (
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { rawEnvelopes: unknown[] } } };
          }
        ).__vm
          .get(1)
          .snapshot().rawEnvelopes.length > n,
      writes,
      { timeout: 15_000 },
    );
    await settled(win);
    if (JSON.stringify(await lines(win)) !== JSON.stringify(typed))
      throw new Error("a write landing on the record replaced the unsaved buffer");
    // Another tab and back.
    await win.locator('[data-tree-row="app.py"]').first().click();
    await untilSettled(
      win,
      "app.py shown",
      () => lines(win),
      (l) => l[0] === "def total(items):",
      10_000,
    );
    await win.locator('[data-editor-tab="src/cart.ts"]').first().click();
    await untilSettled(
      win,
      "the unsaved buffer after a trip to app.py",
      () => lines(win),
      (l) => JSON.stringify(l) === JSON.stringify(typed),
      10_000,
    );

    // nano, chosen in settings.
    await win.keyboard.press("Meta+,");
    await win.locator('[data-setting-binding="nano"]').first().click();
    await win.keyboard.press("Escape");
    await untilSettled(
      win,
      "the binding after the setting",
      () => win.getAttribute("[data-editor-code]", "data-binding"),
      (b) => b === "nano",
      10_000,
    );
    await win.locator("[data-editor-code] .cm-line", { hasText: "line5 = 5" }).first().click();
    await win.keyboard.press("Meta+ArrowLeft");
    await win.keyboard.type("N ");
    await untilSettled(
      win,
      "nano typing on line 5",
      () => lines(win),
      (l) => l[4] === "N export const line5 = 5;",
      10_000,
    );
    const beforeCut = await lines(win);
    await win.keyboard.press("Control+k");
    await win.keyboard.press("Control+k");
    await untilSettled(
      win,
      "after ⌃K ⌃K",
      () => lines(win),
      (l) => l.length === beforeCut.length - 2 && l[4] === beforeCut[6],
      10_000,
    );
    await win.keyboard.press("Control+u");
    await untilSettled(
      win,
      "after ⌃U",
      () => lines(win),
      (l) => JSON.stringify(l) === JSON.stringify(beforeCut),
      10_000,
    );
    await win.keyboard.press("Control+x");
    await untilSettled(
      win,
      "⌃X left the editor",
      () => inEditor(win),
      (v) => !v,
      10_000,
    );
    if (sha(cart) !== before) throw new Error("the file on disk changed with no save");

    // After the session ended: the editor still edits.
    await daemonOf(win).call("POST", `/api/session/${encodeURIComponent(sid)}/end`);
    await win.waitForFunction(
      () =>
        !!(
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { endedReason: unknown } } };
          }
        ).__vm
          .get(1)
          .snapshot().endedReason,
      undefined,
      { timeout: 15_000 },
    );
    await win.keyboard.press("Meta+Shift+E");
    if (!(await inEditor(win))) throw new Error("the editor did not open on the ended session");
    // The unsaved buffer came back with the editor: leaving it lost no typing.
    await untilSettled(
      win,
      "the unsaved buffer after leaving and reopening the editor",
      () => lines(win),
      (l) => JSON.stringify(l) === JSON.stringify(beforeCut),
      10_000,
    );
    await win.locator("[data-editor-code] .cm-line").first().click();
    await win.keyboard.press("Meta+ArrowLeft");
    await win.keyboard.type("Z ");
    await untilSettled(
      win,
      "typing in the ended session",
      () => lines(win),
      (l) => l[0] === "Z export const line1 = 1;",
      10_000,
    );

    await app.close();
    const recs = windowRecords(launch);
    const opened = recs
      .filter((r) => r.name === "EDITOR_OPENED")
      .map((r) => String(r.payload.binding));
    if (opened[0] !== "standard" || opened[1] !== "nano")
      throw new Error(`EDITOR_OPENED bindings ${JSON.stringify(opened)}`);
    if (!recs.some((r) => r.name === "EDITOR_DRAWN" && r.payload.binding === "nano"))
      throw new Error("no EDITOR_DRAWN with binding nano");
    const routed = recs
      .filter((r) => r.name === "KEY_ROUTED" && r.payload.target === "editor")
      .map((r) => String(r.payload.key));
    for (const k of ["Escape", "Control+k", "Control+u", "Control+x"])
      if (!routed.includes(k))
        throw new Error(`KEY_ROUTED to the editor lacks ${k}: ${JSON.stringify(routed)}`);
    const leaves = recs
      .filter((r) => r.name === "VIEW_CHANGED" && r.payload.from === "editor")
      .map((r) => String(r.payload.cause));
    if (leaves[0] !== "key")
      throw new Error(`the first leave of the editor: ${JSON.stringify(leaves)}`);
    const anchor = px.anchor;
    const at = recs.find((r) => r.proc_seq === anchor.seq);
    if (!at || at.name !== "EDITOR_DRAWN" || at.payload.binding !== "vim")
      throw new Error(
        `the pixels name seq ${anchor.seq}: ${at ? `${at.name} ${JSON.stringify(at.payload)}` : "missing"}`,
      );
    // The editor saves nothing in this gate (truth: the bytes on disk are the commit's); its one
    // hand save is the gate's own PUT to the daemon's TCP port, which the socket relay does not
    // see. So no ask for the record is expected, and the daemon must have written no file on a
    // host's behalf.
    const atDaemon = writesNotAtDaemon(relay, false);
    if (atDaemon.length > 0) throw new Error(atDaemon.join("; "));
    const booted = bootedPayload(launch.state);
    console.log(
      `editor_editing: ok — standard: click and type, Backspace; vim: Escape stayed, 0i inserted, dd and u, buffer unsaved and kept through a landed write and a tab trip; nano: typed, ⌃K ⌃K cut 2 lines, ⌃U restored, ⌃X left (VIEW_CHANGED cause ${leaves[0]}); ended session edits; disk unchanged (sha ${before.slice(0, 12)}); EDITOR_OPENED ${opened.join(", ")}; anchor seq ${anchor.seq} = EDITOR_DRAWN binding vim; packaged=${String(booted.packaged)}; screenshot ${shot}`,
    );
    status = 0;
  } catch (e) {
    console.error(`editor_editing: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    relay.stop();
    launch.cleanup({ keep: status !== 0 });
  }
  process.exit(status);
}

main();
