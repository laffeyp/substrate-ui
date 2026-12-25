// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";

export async function bindPaneAsUser(
  win: Page,
  model?: string,
  opts: { folder?: string; length?: string; tone?: string } = {},
): Promise<void> {
  const length = opts.length ?? "normal";
  const tone = opts.tone ?? "neutral";
  const path = win.locator("input[data-ws-input]").first();
  await path.waitFor({ state: "visible", timeout: 15_000 });
  await path.click();
  if (opts.folder) await path.fill(opts.folder);
  await win.keyboard.press("Enter");
  await win
    .locator('[data-model-half][data-armed="1"]')
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  const fallback = await win
    .waitForFunction(
      () => {
        const w = window as unknown as {
          __vm?: { snapshot(): { driverDefault: string | null } };
          __vmSignals?: { name: string }[];
        };
        if (!(w.__vmSignals ?? []).some((s) => s.name === "DRIVER_ROSTER_LOADED")) return null;
        return w.__vm?.snapshot().driverDefault ?? "deterministic";
      },
      undefined,
      { timeout: 15_000 },
    )
    .then((h) => h.jsonValue() as Promise<string>);
  const target = model ?? fallback;
  const row = win.locator(`[data-model-row="${target}"] > span:last-child`).first();
  for (const group of ["cli agents", "ollama · cloud", "ollama · local"]) {
    if (await row.isVisible()) break;
    const header = win.locator(`[data-model-row="${group}"] > span:last-child`).first();
    if (await header.isVisible()) await header.click();
  }
  await win.evaluate(`(() => {
    window.__bindMark = Date.now(); window.__bindLog = [];
    var say = function (s) { window.__bindLog.push(Math.round(performance.now()) + " " + s); };
    var label = function (el) { var out = []; for (var e = el, k = 0; e && k < 4; e = e.parentElement, k++) out.push(e.tagName + (e.getAttribute("data-model-row") ? "[model=" + e.getAttribute("data-model-row") + "]" : "") + (e.hasAttribute("data-ws-scroll") ? "[ws-scroll]" : "") + (e.hasAttribute("data-model-half") ? "[model-half]" : "")); return out.join("<"); };
    ["mousedown", "mouseup", "click"].forEach(function (t) { document.addEventListener(t, function (ev) { say(t + " " + label(ev.target)); }, true); });
    var half = document.querySelector("[data-model-half]");
    if (half) new MutationObserver(function () { say("armed=" + half.getAttribute("data-armed")); }).observe(half, { attributes: true, attributeFilter: ["data-armed"] });
    say("armed=" + (half && half.getAttribute("data-armed")));
  })()`);
  await row.click();
  await win
    .locator('[data-guidance-half] [data-guidance-row="auto"][data-lit="1"]')
    .first()
    .waitFor({ state: "visible", timeout: 15_000 })
    .catch(async (err: Error) => {
      const state = await win
        .evaluate(() => ({
          placeholder:
            (document.querySelector("input[data-ws-input]") as HTMLInputElement | null)
              ?.placeholder ?? null,
          armed: document.querySelector("[data-model-half]")?.getAttribute("data-armed") ?? null,
          modelRows: Array.from(document.querySelectorAll("[data-model-row]")).map(
            (e) => `${e.getAttribute("data-model-row")}:${e.getAttribute("data-lit")}`,
          ),
          guidance: Array.from(document.querySelectorAll("[data-guidance-row]")).map(
            (e) => `${e.getAttribute("data-guidance-row")}:${e.getAttribute("data-lit")}`,
          ),
          driver:
            (
              window as unknown as { __vm?: { snapshot(): { driver: string | null } } }
            ).__vm?.snapshot().driver ?? null,
          signals: ((window as unknown as { __vmSignals?: { name: string }[] }).__vmSignals ?? [])
            .map((x) => x.name)
            .join(" "),
          sameLoad: typeof (window as unknown as { __bindMark?: number }).__bindMark === "number",
          log: (window as unknown as { __bindLog?: string[] }).__bindLog ?? null,
        }))
        .catch(() => null);
      throw new Error(
        `${err.message.split("\n")[0]}; after clicking model row ${target}: ${JSON.stringify(state)}`,
      );
    });
  await win.locator('[data-guidance-row="auto"]').first().click();
  await win
    .locator('[data-length-half] [data-length-row="normal"][data-lit="1"]')
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  await win.locator(`[data-length-row="${length}"]`).first().click();
  await win
    .locator('[data-tone-half] [data-tone-row="neutral"][data-lit="1"]')
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  await win.locator(`[data-tone-row="${tone}"]`).first().click();
  await win.locator("[data-input-bar]").first().waitFor({ state: "visible", timeout: 15_000 });
}
