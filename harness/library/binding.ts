// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";

/** Bind the focused unbound pane the way a first-run user does: Enter in the path input picks the
 * first row, the per-session sandbox, and arms the bar's model half (UI sprint 124). The model
 * groups start folded (UI sprint 128), so the user opens them and clicks a model: `model`, or the
 * roster's default (`deterministic` on an offline roster). Resolves once the chat prompt is
 * visible. */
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
  // A typed folder becomes the first row, and ↵ picks it.
  if (opts.folder) await path.fill(opts.folder);
  await win.keyboard.press("Enter");
  await win
    .locator('[data-model-half][data-armed="1"]')
    .first()
    .waitFor({ state: "visible", timeout: 15_000 });
  // The roster's default, once the roster has loaded; an offline roster has none, and its one row
  // is `deterministic`. Sprint 460: a named model waits for the roster too; before it loads the
  // picker shows only `deterministic`, so a CLI agent's group header is not there to open.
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
  const row = win.locator(`[data-model-row="${target}"] > span`).first();
  for (const group of ["cli agents", "ollama · cloud", "ollama · local"]) {
    if (await row.isVisible()) break;
    const header = win.locator(`[data-model-row="${group}"] > span`).first();
    if (await header.isVisible()) await header.click();
  }
  // Diagnosis (sprint 335): mark the page, and record where the click lands and when the folder's
  // armed flag changes, so a miss says whether the page reloaded or what took the click.
  // A plain string: tsx wraps named functions in a `__name` helper the page lacks.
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
  // UI sprint 132: the guidance line under the model column opens next; `auto` leaves the level to
  // the model, and picking it starts the session. On a miss the error names the picker's state.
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
  // UI sprint 143: LENGTH and TONE follow; the defaults (normal, neutral) write no text, and the
  // tone pick starts the session.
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
