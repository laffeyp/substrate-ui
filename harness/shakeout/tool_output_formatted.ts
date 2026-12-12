// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A tool card's text, formatted (sprint 505; roadmap 2026-11-14-editor-features r4 E7; the
// Architect, 2026-11-14: "all code and all text needs to be properly formatted in there").
//
// The workspace is the large fixture set (library/code_fixture_workspace.ts): twelve languages
// three to five folders deep. One scripted deterministic turn (driver params `script`) makes four
// real tool calls through the kernel's tools:
//   read_file  models.py (the real fixture, hundreds of lines; the kernel numbers each line
//              `<n>\t`);
//   bash       printf with ANSI red, bold and a reset, then a carriage-return progress line;
//   bash       cat of a one-line JSON file;
//   write_file a TypeScript file with a body.
// Every card is opened by its summary, as a person opens one. These agree:
//   formats — the read's output is code, language Python, its line numbers in a gutter and none
//   left in the code; the
//             first bash command is shell; its output is the terminal, red where the escape said
//             red and no escape byte drawn; the JSON output is laid out over lines and highlighted
//             as JSON; the write's body is TypeScript;
//   pixels  — in a screenshot, a Python keyword token's ink is the palette's keyword colour
//           (CIEDE2000 under 12) and
//             not the old output grey #9aa0a8; the red run's ink is the failed red #c26058; a
//             string token is the string colour;
//   scheme  — switched to ghost in the settings store, the keyword's ink moves to the ghost keyword
//           grey;
//   trace   — no INVARIANT_BROKEN (library/launch.ts fails the launch on any).
// SHAKEOUT_APP=<Substrate.app> runs the bundle.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type Locator } from "playwright";
import { ciede2000 } from "../pixel/colour_difference";
import { hexColour } from "../pixel/screenshot_colours";
import { launchArgs } from "../library/launch";
import { changeSettings, settled, waitForApp, waitForExpression } from "../library/window_reading";
import { bigWorkspace } from "../library/code_fixture_workspace";
import { revealByWheel } from "../library/transcript_reveal";
import { revealedInk, openToolOutputSession, TOOL_GROUND } from "./tool_output_session";

const REPO = join(__dirname, "..", "..");
const KEYWORD = "#7da3ca",
  STRING = "#c7ade6",
  FAIL = "#c26058",
  GREY = "#9aa0a8",
  GHOST_KEYWORD = "#93969a";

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
    'export interface Gate {\n  name: string;\n  runs: number;\n}\n\nexport const gate: Gate = { name: "tool_output_formatted", runs: 1 };\n';
  const shellCmd =
    "printf '\\033[31mfailed\\033[0m and \\033[1mbold\\033[0m plain\\n50%%\\r100%% done\\n'";
  // Sprint 510: the workspace a repository, one Go file then changed, so `git diff` prints a real
  // diff.
  const rs = ws.files.find((f) => f.endsWith(".rs"))!,
    go = ws.files.find((f) => f.endsWith(".go"))!;
  const git = (...a: string[]) => execFileSync("git", ["-C", ws.root, ...a], { encoding: "utf8" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "gate@example.invalid");
  git("config", "user.name", "gate");
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  const goText = readFileSync(join(ws.root, go), "utf8").split("\n");
  const at = goText.findIndex((l) => l.startsWith("func "));
  goText.splice(
    at,
    1,
    "// changed by the gate, sprint 510",
    goText[at].replace("func ", "func Gate"),
  );
  writeFileSync(join(ws.root, go), goText.join("\n"));
  const script = [
    ["read_file", [py]],
    ["bash", [shellCmd]],
    ["bash", ["cat alpha/result.json"]],
    ["write_file", [written, tsBody]],
    ["bash", [`cat ${rs}`]],
    [
      "bash",
      [
        `cd ${go.slice(0, go.lastIndexOf("/"))} && cat ${go.slice(go.lastIndexOf("/") + 1)} | head -n 60`,
      ],
    ],
    ["bash", ["git diff"]],
    [
      "bash",
      ['grep -rn "return" alpha --include=*.py --include=*.go --include=*.java --include=*.ts'],
    ],
    ["bash", ["ls -l alpha"]],
  ];
  const launch = launchArgs();
  const shots = join(
    REPO,
    "runs",
    "packaged",
    `sprint-505-${process.env.SHAKEOUT_APP ? "bundle" : "source"}-${Date.now()}`,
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
    const { sessionId, daemon } = await openToolOutputSession(win, ws.root, script, "cards");
    await daemon.post(`/api/session/${sessionId}/turn`, { text: "read, run, write" });
    const t0 = Date.now();
    await waitForExpression(win, "window.__vm.get(1).snapshot().parkReason", { timeout: 180_000 });
    seen.push(`turn parked in the window after ${Date.now() - t0} ms`);
    await settled(win);
    const cards = win.locator("details:has([data-tool-card-body])");
    await win.waitForFunction(
      () => document.querySelectorAll("details [data-tool-card-body]").length >= 9,
      undefined,
      { timeout: 15_000 },
    );
    const n = await cards.count();
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      if (!(await card.evaluate((d) => (d as HTMLDetailsElement).open)))
        await card.locator("summary").click();
    }
    await settled(win);
    // Each parse lands after its language loads.
    await win
      .waitForFunction(
        () => {
          const langs = Array.from(document.querySelectorAll("[data-tool-text]")).map((e) =>
            e.getAttribute("data-tool-lang"),
          );
          return (
            langs.includes("Python") &&
            langs.includes("JSON") &&
            langs.includes("TypeScript") &&
            langs.includes("Shell")
          );
        },
        undefined,
        { timeout: 20_000 },
      )
      .catch(() => undefined);

    const kinds = await win.evaluate(() =>
      Array.from(document.querySelectorAll("[data-tool-text]")).map(
        (e) => `${e.getAttribute("data-tool-text")}:${e.getAttribute("data-tool-lang") ?? ""}`,
      ),
    );
    seen.push(`formats ${JSON.stringify(kinds)}`);
    for (const want of ["code:Python", "shell:Shell", "terminal:", "json:JSON", "code:TypeScript"])
      if (!kinds.includes(want)) errs.push(`no ${want} drawn`);

    const read = win.locator('[data-tool-text="code"][data-tool-lang="Python"]').first();
    const gutter = await read.locator("[data-tool-gutter]").allTextContents();
    const readText = await read.evaluate((e) =>
      Array.from(e.querySelectorAll("[data-tool-gutter] + span"))
        .map((s) => s.textContent)
        .join("\n"),
    );
    if (gutter[0] !== "1" || gutter.length < 50)
      errs.push(`gutter ${JSON.stringify(gutter.slice(0, 3))} of ${gutter.length}`);
    if (/^\d+\t/m.test(readText)) errs.push("a line number was left in the read's code");
    seen.push(`read: ${gutter.length} lines numbered in the gutter`);

    const term = win.locator('[data-tool-text="terminal"]').first();
    const termText = (await term.textContent()) ?? "";
    if (termText.includes("\u001b") || termText.includes("[31m"))
      errs.push("an escape drew as text");
    if (!termText.includes("100% done") || termText.includes("50%"))
      errs.push(`the carriage return was not applied: ${JSON.stringify(termText)}`);
    const json = await win
      .locator('[data-tool-text="json"]')
      .first()
      .evaluate((e) => e.querySelectorAll(":scope > div").length);
    if (json < 5) errs.push(`the JSON drew on ${json} lines`);
    seen.push(`terminal ${JSON.stringify(termText.trim())}; JSON on ${json} lines`);

    const keyword = read
      .locator('[data-tk="keyword"]', { hasText: /^(def|class|import|return|from)$/ })
      .first();
    const kw = await revealedInk(win, keyword, TOOL_GROUND);
    const str = await revealedInk(win, read.locator('[data-tk="string"]').first(), TOOL_GROUND);
    const red = await revealedInk(
      win,
      term.locator("span", { hasText: "failed" }).first(),
      TOOL_GROUND,
    );
    const shStr = await revealedInk(
      win,
      win.locator('[data-tool-text="shell"] [data-tk="string"]').first(),
      TOOL_GROUND,
    );
    // The stream block, while and after the command ran, draws through the terminal too: no escape
    // left as text.
    const streams = await win.evaluate(
      () => Array.from(document.querySelectorAll("[data-tool-card-body] [data-tool-text]")).length,
    );
    // The command\'s own text holds "\\033[31m", so only the terminal blocks (the stream and the
    // output) are read.
    const terminals = await win.evaluate(() =>
      Array.from(document.querySelectorAll('[data-tool-text="terminal"]')).map(
        (e) => e.textContent ?? "",
      ),
    );
    const rawEscape = terminals.length < 2 || terminals.some((t) => /\u001b|\[(31|0|1)m/.test(t));
    if (rawEscape)
      errs.push(
        `terminal blocks ${JSON.stringify(terminals)}: two wanted, no escape drawn as text`,
      );
    const dSh = ciede2000(shStr.rgb, hexColour(STRING));
    seen.push(
      `shell string ΔE ${dSh.toFixed(1)}; ${streams} formatted blocks; no escape drawn as text: ${String(!rawEscape)}`,
    );
    if (shStr.pixels < 10 || dSh > 12)
      errs.push(`shell string ink ${JSON.stringify(shStr.rgb)}: ΔE ${dSh.toFixed(1)}`);
    await win.screenshot({ path: join(shots, "cards.png") });
    for (const [sel, name] of [
      ['[data-tool-text="json"]', "json"],
      ['[data-tool-text="code"][data-tool-lang="TypeScript"]', "write-body"],
      ['[data-tool-text="terminal"]', "stream"],
    ] as const) {
      const el = win.locator(sel).first();
      await revealByWheel(win, el);
      await el.screenshot({ path: join(shots, `${name}.png`) });
    }
    const dKw = ciede2000(kw.rgb, hexColour(KEYWORD)),
      dKwGrey = ciede2000(kw.rgb, hexColour(GREY)),
      dStr = ciede2000(str.rgb, hexColour(STRING)),
      dRed = ciede2000(red.rgb, hexColour(FAIL));
    seen.push(
      `ΔE: keyword ${dKw.toFixed(1)} (grey ${dKwGrey.toFixed(1)}), string ${dStr.toFixed(1)}, red ${dRed.toFixed(1)}; ink pixels ${kw.pixels}, ${str.pixels}, ${red.pixels}`,
    );
    if (kw.pixels < 10 || dKw > 12 || dKwGrey < dKw)
      errs.push(
        `keyword ink ${JSON.stringify(kw.rgb)}: ΔE ${dKw.toFixed(1)} to the keyword colour, ${dKwGrey.toFixed(1)} to the grey`,
      );
    if (str.pixels < 10 || dStr > 12)
      errs.push(`string ink ${JSON.stringify(str.rgb)}: ΔE ${dStr.toFixed(1)}`);
    if (red.pixels < 10 || dRed > 12)
      errs.push(`red ink ${JSON.stringify(red.rgb)}: ΔE ${dRed.toFixed(1)}`);

    // Sprint 510: plain bash output formatted by the command that printed it.
    await win
      .waitForFunction(
        () => {
          const langs = Array.from(document.querySelectorAll("[data-tool-lang]")).map((e) =>
            e.getAttribute("data-tool-lang"),
          );
          return (
            langs.includes("Rust") &&
            langs.includes("Go") &&
            document.querySelector("[data-diff-file] [data-tk]") !== null &&
            document.querySelector('[data-tool-text=grep] [data-tk="keyword"]') !== null
          );
        },
        undefined,
        { timeout: 20_000 },
      )
      .catch(() => undefined);
    const catRs = win.locator('[data-tool-text="code"][data-tool-lang="Rust"]');
    const headGo = win.locator('[data-tool-text="code"][data-tool-lang="Go"]');
    const diff = win.locator('[data-tool-text="diff"]');
    const grep = win.locator('[data-tool-text="grep"]');
    const lsOut = win.locator("[data-tool-card-body] [data-tool-text]", { hasText: /^total \d+/ });
    const found = {
      cat: await catRs.count(),
      head: await headGo.count(),
      diff: await diff.count(),
      grep: await grep.count(),
      ls: await lsOut.count(),
    };
    const lsKind = found.ls ? await lsOut.first().getAttribute("data-tool-text") : null;
    seen.push(`510 formats ${JSON.stringify(found)}, ls as ${String(lsKind)}`);
    if (!found.cat || !found.head || !found.diff || !found.grep)
      errs.push(`510: a format missing ${JSON.stringify(found)}`);
    if (lsKind !== "text") errs.push(`510: ls -l drew as ${String(lsKind)}, not plain text`);
    const added = await diff.locator('[data-diff="added"]').count(),
      removed = await diff.locator('[data-diff="removed"]').count();
    const diffLang = await diff
      .locator("[data-diff-file]")
      .first()
      .getAttribute("data-tool-lang")
      .catch(() => null);
    if (added !== 2 || removed !== 1 || diffLang !== "Go")
      errs.push(
        `510 diff: ${added} added, ${removed} removed, language ${String(diffLang)}; want 2, 1, Go`,
      );
    // The dim grey stands 24.8 from the box's ground, so its ink is read with a cut of 15.
    const inks: [string, Locator, string, number?][] = [
      ["cat .rs keyword", catRs.locator('[data-tk="keyword"]').first(), KEYWORD],
      ["diff + mark", diff.locator('[data-diff-mark="+"]').first(), "#7fb3b8"],
      ["diff removed line", diff.locator('[data-diff="removed"] span').last(), FAIL],
      ["grep path", grep.locator("[data-grep-path]").first(), "#62676f", 15],
      ["grep hit keyword", grep.locator('[data-tk="keyword"]').first(), KEYWORD],
    ];
    for (const [what, el, hex, cut] of inks) {
      if (!(await el.count())) {
        errs.push(`510 ${what}: not drawn`);
        continue;
      }
      const got = await revealedInk(win, el, TOOL_GROUND, cut);
      const d = ciede2000(got.rgb, hexColour(hex));
      seen.push(`510 ${what} ΔE ${d.toFixed(1)}`);
      if (got.pixels < 6 || d > 12)
        errs.push(
          `510 ${what}: ink ${JSON.stringify(got.rgb)} over ${got.pixels} px, ΔE ${d.toFixed(1)} to ${hex}`,
        );
    }
    for (const [loc, name] of [
      [catRs, "cat-rs"],
      [diff, "git-diff"],
      [grep, "grep"],
    ] as const) {
      if (await loc.count()) {
        await revealByWheel(win, loc.first());
        await loc.first().screenshot({ path: join(shots, `${name}.png`) });
      }
    }
    await changeSettings(win, { scheme: "ghost" });
    await settled(win);
    const ghost = await revealedInk(win, keyword, TOOL_GROUND);
    const dGhost = ciede2000(ghost.rgb, hexColour(GHOST_KEYWORD));
    await win.screenshot({ path: join(shots, "cards-ghost.png") });
    seen.push(`ghost keyword ΔE ${dGhost.toFixed(1)}`);
    if (dGhost > 12)
      errs.push(
        `ghost: keyword ink ${JSON.stringify(ghost.rgb)}, ΔE ${dGhost.toFixed(1)} to ${GHOST_KEYWORD}`,
      );
    await app.close();
    if (errs.length) throw new Error(errs.join("; "));
    console.log(
      `tool_output_formatted: ok —\n  ${seen.join("\n  ")}\n  packaged=${String(!!process.env.SHAKEOUT_APP)}; screenshots ${shots}`,
    );
    code = 0;
  } catch (e) {
    console.error(
      `tool_output_formatted: FAIL — ${(e as Error).message.split("\n").slice(0, 6).join(" / ")}\n  ${seen.join("\n  ")}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

main();
