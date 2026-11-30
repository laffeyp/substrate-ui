// Repro: Chromium's per-origin socket budget vs long-held SSE responses.
// Serves the page from a stdlib HTTP/1.0 test server (/tmp/xport/server.py),
// then opens N EventSources and times same-origin fetches behind them.
const path = require("path");
const os = require("os");
const fs = require("fs");
const { chromium } = require(path.join(process.cwd(), "node_modules", "playwright-core"));
const BASE = "http://127.0.0.1:" + process.env.PORT;

function exe() {
  for (const v of ["1228", "1223", "1148"]) {
    const p = path.join(os.homedir(), "Library/Caches/ms-playwright/chromium-" + v + "/chrome-mac/Chromium.app/Contents/MacOS/Chromium");
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

(async () => {
  const opts = {};
  const e = exe();
  if (e) opts.executablePath = e;
  const browser = await chromium.launch(opts);
  const page = await browser.newPage();
  await page.goto(BASE); // same-origin from here on
  const out = await page.evaluate(async (base) => {
    const r = {};
    // A: hold six SSE responses open, then fire three ordinary GETs.
    const srcs = [];
    for (let i = 0; i < 6; i++) srcs.push(new EventSource(base + "/sse"));
    await new Promise((res) => setTimeout(res, 600));
    r.sseReadyStates = srcs.map((s) => s.readyState); // 1 = OPEN
    const t0 = performance.now();
    const ps = [1, 2, 3].map((n) => fetch(base + "/api?n=" + n).then((x) => "status " + x.status));
    const raced = await Promise.race([
      Promise.all(ps).then((v) => ({ settled: true, v })),
      new Promise((res) => setTimeout(() => res({ settled: false, v: null }), 6000)),
    ]);
    r.sixHeld = { ms: Math.round(performance.now() - t0), ...raced };
    // B: release two slots; the queued GETs should drain right after.
    srcs[4].close();
    srcs[5].close();
    const t1 = performance.now();
    const v1 = await Promise.all(ps).catch((err) => ["err " + err]);
    r.afterTwoClosed = { ms: Math.round(performance.now() - t1), v: v1 };
    srcs.slice(0, 4).forEach((s) => s.close());
    // C: hold two SSEs, fire three GETs — plenty of headroom.
    const s2 = [new EventSource(base + "/sse"), new EventSource(base + "/sse")];
    await new Promise((res) => setTimeout(res, 400));
    const t2 = performance.now();
    const v2 = await Promise.all([1, 2, 3].map((n) => fetch(base + "/api?m=" + n).then((x) => x.status)));
    r.twoHeld = { ms: Math.round(performance.now() - t2), statuses: v2 };
    s2.forEach((s) => s.close());
    return r;
  }, BASE);
  console.log(JSON.stringify(out, null, 2));
  await browser.close();
})().catch((err) => { console.error("repro failed:", err.message); process.exit(1); });
