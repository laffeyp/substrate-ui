// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The transcript's line spacing, measured on the screen (sprint 477, roadmap r15 E16; the
// Architect, 2026-11-11: the pane "looks like it's like 1.5 spaced", measured at 2.0). The
// deterministic driver; a message long enough to wrap is sent. In the pane, in meta (⌘M) and in the
// editor's terminal (⌘⇧E), the message's row is cut from a screenshot, its pixel rows that hold ink
// are grouped into text lines, and the pitch between the starts of consecutive lines is 20 px ± 1
// at 13 px type (1.54). Sprint 478: the same under the look `original` from Settings, where each
// place keeps its spacing before sprint 477 (26, 25.35 and 22.1 px), and under `new` again. Sprint
// 479: the code's lines in the editor (20 px new, 23 px original), and in the pane the message's
// text at least 8 L* brighter than the reply's in both looks (the reply made brighter in sprint 479
// was reverted). Prints each place's pitch and lightness. SHAKEOUT_APP=<Substrate.app> runs the
// bundle.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { revealByWheel } from "../library/transcript_reveal";
import { settled, waitForApp } from "../library/window_reading";
import { decodePng, type Image } from "../pixel/png";
import { linePitch, textLightness } from "../pixel/screenshot_colours";

const REPO_ROOT = join(__dirname, "..", "..");
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
const MESSAGE =
  "a message long enough to wrap onto several lines in every place the transcript is drawn, so that the space between its lines can be measured from the pixels on the screen rather than read from a stylesheet, which is what a person sees when they read the pane, meta, and the terminal under the editor";
const WANT = 20;
const returned = (win: Page) =>
  win.evaluate(
    () =>
      (
        (
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { rawEnvelopes: { kind: string }[] } } };
          }
        ).__vm
          .get(1)
          .snapshot().rawEnvelopes ?? []
      ).filter((e) => e.kind === "Returned").length,
  );

/** The message row's text box (right of its glyph) inside the container `scope`, in CSS pixels: the
 *  row brought into its scroller's view by the wheel, as a person reads it (the transcript puts a
 *  script's scroll back at the bottom while it follows; library/transcript_reveal.ts), and the box
 *  cut to what the scroller shows. */
const messageBox = async (win: Page, scope: string, mark = "›") => {
  const marked = await win.evaluate(
    ([selector, glyphText]) => {
      const root = document.querySelector(selector);
      const glyph = root
        ? Array.from(root.querySelectorAll("span")).find((span) => span.textContent === glyphText)
        : undefined;
      if (!glyph) return false;
      glyph.parentElement?.setAttribute("data-spacing-row", "1");
      return true;
    },
    [scope, mark] as const,
  );
  if (!marked) return null;
  try {
    await revealByWheel(win, win.locator("[data-spacing-row]"));
    return await win.evaluate((glyphText) => {
      const row = document.querySelector("[data-spacing-row]") as HTMLElement;
      const glyph = Array.from(row.children).find(
        (child) => child.textContent === glyphText,
      ) as HTMLElement;
      let scroller: HTMLElement | null = row.parentElement;
      while (scroller && getComputedStyle(scroller).overflowY !== "auto")
        scroller = scroller.parentElement;
      const view = scroller
        ? scroller.getBoundingClientRect()
        : { top: 0, bottom: window.innerHeight };
      const rowRect = row.getBoundingClientRect();
      const glyphRect = glyph.getBoundingClientRect();
      const top = Math.max(rowRect.top, view.top),
        bottom = Math.min(rowRect.bottom, view.bottom);
      return {
        x: glyphRect.right + 2,
        y: top,
        width: rowRect.right - glyphRect.right - 2,
        height: bottom - top,
      };
    }, mark);
  } finally {
    await win.evaluate(() =>
      document
        .querySelectorAll("[data-spacing-row]")
        .forEach((marked) => marked.removeAttribute("data-spacing-row")),
    );
  }
};

/** The code's box in the editor: the content, cut to what its scroller shows. */
const codeBox = (win: Page) =>
  win.evaluate(() => {
    const root = document.querySelector("[data-editor-code]")?.shadowRoot;
    if (!root) return null;
    const c = root.querySelector(".cm-content") as HTMLElement | null,
      sc = root.querySelector(".cm-scroller") as HTMLElement | null;
    if (!c || !sc) return null;
    const r = c.getBoundingClientRect(),
      v = sc.getBoundingClientRect();
    return {
      x: r.x + 4,
      y: Math.max(r.y, v.y),
      width: Math.min(r.width, 400),
      height: Math.min(r.bottom, v.bottom) - Math.max(r.y, v.y),
    };
  });

async function capture(win: Page, path?: string): Promise<{ image: Image; scale: number }> {
  const image = decodePng(await win.screenshot(path ? { path } : undefined));
  return { image, scale: image.width / (await win.evaluate(() => window.innerWidth)) };
}

async function main(): Promise<void> {
  const packaged = !!process.env.SHAKEOUT_APP;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(
    REPO_ROOT,
    "runs",
    "packaged",
    `sprint-479-${stamp}-${packaged ? "packaged" : "source"}`,
  );
  mkdirSync(shots, { recursive: true });
  const repo = join(__dirname, ".scratch", "transcript-spacing-" + process.pid);
  mkdirSync(repo, { recursive: true });
  git(repo, "init", "-q", "-b", "main");
  git(repo, "config", "user.email", "gate@example.invalid");
  git(repo, "config", "user.name", "gate");
  writeFileSync(
    join(repo, "notes.md"),
    Array.from({ length: 12 }, (_, i) => `line ${i + 1} of the notes, long enough to see`).join(
      "\n",
    ) + "\n",
  );
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", "base");
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let status = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
    });
    await win.waitForFunction(() => window.innerWidth === 1512, undefined, { timeout: 10_000 });
    await bindPaneAsUser(win, "deterministic", { folder: repo });
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill(MESSAGE);
    await win.keyboard.press("Enter");
    for (let k = 0; k < 300 && (await returned(win)) < 1; k++) await settled(win);
    if ((await returned(win)) < 1) throw new Error("the message's turn did not return");
    const report: string[] = [];
    // Each look's pitch per place (sprint 478): `new` 20 px everywhere; `original` as drawn before
    // sprint 477.
    const WANTS: Record<string, Record<string, number>> = {
      new: { pane: WANT, meta: WANT, "editor terminal": WANT, code: 20 },
      original: { pane: 26, meta: 25.35, "editor terminal": 22.1, code: 23 },
    };
    const pick = async (look: string) => {
      await win.keyboard.press("Meta+,");
      const chip = win.locator(`[data-setting-look="${look}"]`).first();
      await chip.waitFor({ state: "visible", timeout: 10_000 });
      await chip.click();
      await win.waitForFunction(
        (l) =>
          document.querySelector(`[data-setting-look="${l}"]`)?.getAttribute("data-lit") === "1",
        look,
        { timeout: 5_000 },
      );
      await win.keyboard.press("Escape");
      await settled(win);
    };
    const measureAll = async (look: string) => {
      const places: [string, string, () => Promise<void>][] = [
        ["pane", "[data-vm-transcript-scroller]", async () => undefined],
        [
          "meta",
          '[data-vm-transcript-mount="reveal"]',
          async () => {
            await win.keyboard.press("Meta+m");
          },
        ],
        [
          "editor terminal",
          '[data-vm-transcript-mount="editor"]',
          async () => {
            await win.keyboard.press("Meta+m");
            await settled(win);
            await win.keyboard.press("Meta+Shift+E");
          },
        ],
      ];
      for (const [name, scope, open] of places) {
        await open();
        let box = await messageBox(win, scope);
        for (let k = 0; k < 100 && !box; k++) {
          await settled(win);
          box = await messageBox(win, scope);
        }
        if (!box) throw new Error(`${look} ${name}: no message row in ${scope}`);
        for (let k = 0; k < 10; k++) await settled(win);
        box = (await messageBox(win, scope))!;
        const want = WANTS[look][name];
        const shot = await capture(win, join(shots, `${look}-${name.replace(" ", "-")}.png`));
        const { pitch, lines } = linePitch(shot.image, shot.scale, box);
        report.push(`${look} ${name} ${lines} lines, pitch ${pitch.join(", ")} px`);
        if (lines < 2)
          throw new Error(
            `${look} ${name}: the message drew ${lines} line(s); it must wrap to be measured`,
          );
        if (pitch.some((p) => Math.abs(p - want) > 1))
          throw new Error(`${look} ${name}: line pitch ${pitch.join(", ")} px, want ${want} ± 1`);
        // Sprint 479 (E19): in the pane, the reply against the message, decoded from the pixels.
        if (name === "pane") {
          const reply = await messageBox(win, scope, "◆");
          if (!reply) throw new Error(`${look} pane: no reply row`);
          const messageNow = (await messageBox(win, scope))!;
          const messageShot = await capture(win);
          const m = textLightness(messageShot.image, messageShot.scale, messageNow);
          const replyShot = await capture(win);
          const r = textLightness(replyShot.image, replyShot.scale, reply);
          report.push(`${look} pane message L* ${m.toFixed(1)}, reply L* ${r.toFixed(1)}`);
          // The reply brighter than the message was reverted (the Architect, 2026-11-11: "too
          // bright"): both looks draw the message brighter than the reply, as before sprint 479.
          if (!(m - r >= 8))
            throw new Error(
              `${look} pane: the message L* ${m.toFixed(1)} is not 8 above the reply's ${r.toFixed(1)}`,
            );
        }
      }
      // Sprint 479 (E18): the code's lines, in the editor (open from the terminal step).
      await win.locator('[data-tree-row="notes.md"]').first().click();
      let cb = await codeBox(win);
      for (let k = 0; k < 100 && !(cb && cb.height > 100); k++) {
        await settled(win);
        cb = await codeBox(win);
      }
      for (let k = 0; k < 10; k++) await settled(win);
      cb = await codeBox(win);
      if (!cb) throw new Error(`${look} code: no code box`);
      const codeShot = await capture(win, join(shots, `${look}-code.png`));
      const code = linePitch(codeShot.image, codeShot.scale, cb);
      report.push(
        `${look} code ${code.lines} lines, pitch ${[...new Set(code.pitch)].join("/")} px`,
      );
      if (code.lines < 5 || code.pitch.some((p) => Math.abs(p - WANTS[look].code) > 1))
        throw new Error(
          `${look} code: line pitch ${code.pitch.join(", ")} px, want ${WANTS[look].code} ± 1`,
        );
      // Back to the pane for the next look.
      await win.keyboard.press("Meta+Shift+E");
      await settled(win);
    };
    await measureAll("new");
    await pick("original");
    await measureAll("original");
    await pick("new");
    await measureAll("new");
    await app.close();
    const traces = join(launch.state, "electron", "logs", "traces");
    const boot = readdirSync(traces).sort().pop()!;
    const booted = readFileSync(join(traces, boot, "main.jsonl"), "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { name: string; payload: Record<string, unknown> })
      .find((r) => r.name === "APP_BOOTED")!.payload;
    if (packaged && booted.packaged !== true)
      throw new Error(`APP_BOOTED packaged ${String(booted.packaged)}`);
    console.log(
      `transcript_spacing: ok — ${report.join("; ")}; packaged=${String(booted.packaged)}; screenshots in ${shots}`,
    );
    status = 0;
  } catch (e) {
    console.error(`transcript_spacing: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: status !== 0 });
    rmSync(repo, { recursive: true, force: true });
  }
  process.exit(status);
}

main();
