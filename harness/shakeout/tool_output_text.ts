// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Tool output as plain text, the Claude Code shape (sprint 517; roadmap
// 2026-11-17-daily-driver-fixes E3; the Architect, 2026-11-17: "just all text … it just goes bash
// and then it doesn't show what the args are … and then that text just goes below … if there's a
// streaming output there shouldn't be a regular because they're always the same"). The boxed card
// stays the default until the Architect judges the new shape in the installed build.
//
// The workspace is the large fixture set (library/code_fixture_workspace.ts). One scripted
// deterministic turn makes five real tool calls through the kernel's tools: read_file of the real
// models.py, write_file of a TypeScript body, bash cat of a one-line JSON file, a bash loop
// printing a line a second (a stream), and `seq 1 9000` (43,893 bytes). The kernel's bash caps
// moved from 8,000 to 48,000 bytes (tools.py _BASH_STDOUT_BYTES, kernel cbf54b3e), so this stream
// no longer trips them; what it still proves is the window's own bound. These agree:
//   default — Settings opens with the `cards` chip lit;
//   text    — with the `text` chip picked: no [data-tool-card-body] element, one [data-tool-plain]
//           block per call
//             on the inset's ground (#1a1c20, decoded); the read's output is code with its gutter,
//             a Python keyword's ink within ΔE 12 of the palette's keyword; the write's body is
//             code, language TypeScript; no [data-tool-arg] and no call_id footer; the streaming
//             call's block is one element that grows while the command runs and is the same element
//             after the result lands; the 38 KB stream keeps its text (the block holds line 9000
//             and the kernel's truncation note);
//   cards   — picked again, the boxes of sprints 505–512 return.
// SHAKEOUT_APP=<Substrate.app> runs the bundle.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron } from "playwright";
import { ciede2000 } from "../pixel/colour_difference";
import { hexColour } from "../pixel/screenshot_colours";
import { launchArgs } from "../library/launch";
import {
  expandEveryToolCard,
  settled,
  waitForApp,
  waitForExpression,
} from "../library/window_reading";
import { bigWorkspace } from "../library/code_fixture_workspace";
import {
  chooseToolView,
  groundAtCorner,
  revealedInk,
  openToolOutputSession,
  TOOL_GROUND,
} from "./tool_output_session";

const REPO = join(__dirname, "..", "..");
const KEYWORD = "#7da3ca";

async function main(): Promise<void> {
  const ws = bigWorkspace("alpha");
  const py = ws.files.find((f) => f.endsWith("models.py"))!;
  writeFileSync(
    join(ws.root, "alpha", "result.json"),
    JSON.stringify({
      ok: true,
      files: ws.files.slice(0, 6),
      counts: { py: 1, ts: 2 },
      note: "one line, as tools return it",
    }),
  );
  const written = "alpha/d/e/written_by_gate.ts";
  const tsBody =
    'export interface Gate {\n  name: string;\n  runs: number;\n}\n\nexport const gate: Gate = { name: "tool_output_text", runs: 1 };\n';
  const script = [
    ["read_file", [py]],
    ["write_file", [written, tsBody]],
    ["bash", ["cat alpha/result.json"]],
    ["bash", ["for i in 1 2 3; do echo line$i; sleep 1; done"]],
    ["bash", ["seq 1 9000"]],
  ];
  const launch = launchArgs();
  const shots = join(
    REPO,
    "runs",
    "packaged",
    `sprint-517-${process.env.SHAKEOUT_APP ? "bundle" : "source"}-${Date.now()}`,
  );
  mkdirSync(shots, { recursive: true });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  const errs: string[] = [];
  const seen: string[] = [];
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
    });
    const { sessionId, daemon } = await openToolOutputSession(win, ws.root, script, "text");
    await daemon.post(`/api/session/${sessionId}/turn`, { text: "read, write, run" });
    // The streaming call's block, while the loop runs: one element, growing.
    await win.waitForFunction(
      () =>
        Array.from(document.querySelectorAll("[data-tool-plain]")).some((e) =>
          (e.textContent ?? "").includes("line1"),
        ),
      undefined,
      { timeout: 60_000 },
    );
    await win.evaluate(() => {
      const el = Array.from(document.querySelectorAll("[data-tool-plain]")).find((e) =>
        (e.textContent ?? "").includes("line1"),
      );
      (window as unknown as { __probe?: Element }).__probe = el;
    });
    await win.waitForFunction(
      () => {
        const el = (window as unknown as { __probe?: HTMLElement }).__probe;
        return !!el && el.isConnected && (el.textContent ?? "").includes("line3");
      },
      undefined,
      { timeout: 60_000 },
    );
    seen.push("the streaming block grew in one element while the command ran");
    await waitForExpression(win, "window.__vm.get(1).snapshot().parkReason", { timeout: 180_000 });
    await settled(win);

    const held = await win.evaluate(() => {
      const el = (window as unknown as { __probe?: HTMLElement }).__probe;
      return el ? { connected: el.isConnected, text: el.textContent ?? "" } : null;
    });
    if (!held?.connected || !held.text.includes("line1") || !held.text.includes("line3"))
      errs.push("the streaming block did not hold its text across the result");
    else seen.push("one element across the result boundary");

    const counts = await win.evaluate(() => ({
      boxes: document.querySelectorAll("[data-tool-card-body]").length,
      plains: document.querySelectorAll("[data-tool-plain]").length,
      args: document.querySelectorAll("[data-tool-arg]").length,
      footer: Array.from(document.querySelectorAll("[data-tool-plain]")).some((e) =>
        (e.textContent ?? "").includes("call_id"),
      ),
    }));
    seen.push(`text: ${counts.plains} blocks, ${counts.boxes} boxes, ${counts.args} arg rows`);
    if (counts.boxes !== 0) errs.push(`${counts.boxes} boxed bodies under text`);
    if (counts.plains !== 5) errs.push(`${counts.plains} plain blocks, want 5`);
    if (counts.args !== 0) errs.push(`${counts.args} arg rows under text`);
    if (counts.footer) errs.push("a plain block holds the call_id footer");

    // A 9000-line stream is bounded, not drawn whole: the live stream keeps its last 1000 lines
    // (run_controller.ts STREAM_LINE_LIMIT), writes "N earlier lines not shown", and holds the
    // tail. The kernel's own stdout-cut note is a different note, on the model's copy: since kernel
    // cbf54b3e raised the bash cap to 48,000 bytes, a 43,893-byte stream no longer trips it, and
    // its JSON-encoded result trips the 48,000-byte inline guard instead ("too large to inline;
    // narrow the request" — the caps item deferred on BLACKBOARD 2026-11-21). The window's bound is
    // what this gate proves: the block is under 20,000 characters, says earlier lines were dropped,
    // and ends at line 9000.
    const big = await win.evaluate(() => {
      // Rows render as separate elements, so textContent carries no "\n"; measure the bound by
      // size, not by counting newlines. The seq block drops its earlier lines to a note and holds
      // the tail.
      const el = Array.from(document.querySelectorAll("[data-tool-plain]")).find((e) =>
        (e.textContent ?? "").includes("earlier lines not shown"),
      );
      const t = el?.textContent ?? "";
      return { found: !!el, len: t.length, bounded: t.length < 20_000, tail: t.includes("9000") };
    });
    if (!(big.found && big.bounded && big.tail))
      errs.push(
        `the long stream: found ${big.found}, ${big.len} chars, bounded under 20000: ${big.bounded}, holds the tail: ${big.tail}`,
      );
    else
      seen.push(
        `the 9000-line stream bounded to ${big.len} chars, earlier lines dropped to a note and the tail held`,
      );

    const guarded = await win.evaluate(() => {
      type Row = { toolName?: string; output?: string };
      type Pane = { snapshot(): { resultByCallId: Record<string, Row> } };
      const vm = (window as unknown as { __vm: { get(id: number): Pane } }).__vm;
      const stub = /^\[bash output was \d+ bytes — too large to inline; narrow the request\]$/;
      return Object.values(vm.get(1).snapshot().resultByCallId)
        .filter((row) => row.toolName === "bash" && stub.test(row.output ?? ""))
        .map((row) => row.output ?? "");
    });
    const guardedBytes = guarded.length === 1 ? Number(/\d+/.exec(guarded[0])![0]) : 0;
    if (guarded.length !== 1 || guardedBytes <= 48_000) {
      errs.push(`the stream's result: ${guarded.length} inline-guard stubs, ${guardedBytes} bytes`);
    } else {
      seen.push(`the kernel's inline guard stubs the stream's ${guardedBytes}-byte result`);
    }

    // Open every card to read its output, as a person clicks one open. A completed tool defaults
    // closed (web/display_settings/tool_output_mode.ts defaultOpen: auto opens a card only while
    // its tool runs), in the text presentation as in the boxed one, so its body is hidden until
    // opened — the same step tool_output_formatted takes before it inspects.
    await expandEveryToolCard(win);
    await settled(win);

    // The formatting is alive without the box: the read's code, its gutter, a keyword's ink; the
    // write's body.
    const read = win
      .locator('[data-tool-plain] [data-tool-text="code"][data-tool-lang="Python"]')
      .first();
    await read.waitFor({ state: "visible", timeout: 20_000 });
    const gutter = await read.locator("[data-tool-gutter]").allTextContents();
    if (gutter[0] !== "1" || gutter.length < 50)
      errs.push(`gutter ${JSON.stringify(gutter.slice(0, 3))} of ${gutter.length}`);
    const kw = await revealedInk(
      win,
      read.locator('[data-tk="keyword"]', { hasText: /^(def|class|import|return|from)$/ }).first(),
      TOOL_GROUND,
    );
    const dKw = ciede2000(kw.rgb, hexColour(KEYWORD));
    if (kw.pixels < 10 || dKw > 12)
      errs.push(`keyword ink ${JSON.stringify(kw.rgb)}: ΔE ${dKw.toFixed(1)}`);
    const tsBodyDrawn = await win
      .locator('[data-tool-plain] [data-tool-text="code"][data-tool-lang="TypeScript"]', {
        hasText: "tool_output_text",
      })
      .count();
    if (tsBodyDrawn !== 1) errs.push("the write's body is not code TypeScript in the block");
    const ground = await groundAtCorner(win, win.locator("[data-tool-plain]").first());
    const dGround = Math.hypot(
      ground[0] - TOOL_GROUND[0],
      ground[1] - TOOL_GROUND[1],
      ground[2] - TOOL_GROUND[2],
    );
    if (dGround >= 6) errs.push(`the block's ground decodes rgb(${ground.join(",")})`);
    seen.push(
      `read: ${gutter.length} gutter lines, keyword ΔE ${dKw.toFixed(1)}; the block's ground rgb(${ground.join(",")})`,
    );
    await win.screenshot({ path: join(shots, "text.png") });

    // The cards return.
    await chooseToolView(win, "cards");
    const back = await win.evaluate(() => ({
      boxes: document.querySelectorAll("[data-tool-card-body]").length,
      plains: Array.from(document.querySelectorAll("[data-tool-plain]")).filter(
        (e) => (e as HTMLElement).offsetParent !== null,
      ).length,
    }));
    if (back.boxes !== 5 || back.plains !== 0)
      errs.push(`cards again: ${back.boxes} boxes, ${back.plains} plain blocks visible`);
    else seen.push("cards again: 5 boxes, no plain block visible");
    await win.screenshot({ path: join(shots, "cards.png") });

    if (errs.length) throw new Error(errs.join("; "));
    console.log(
      `tool_output_text: ok — ${seen.join("; ")}; packaged=${String(!!process.env.SHAKEOUT_APP)}; screenshots ${shots}`,
    );
    code = 0;
  } catch (e) {
    console.error(`tool_output_text: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

main();
