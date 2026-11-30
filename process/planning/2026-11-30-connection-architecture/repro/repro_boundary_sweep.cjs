const path = require("path");
const { chromium } = require(path.join(process.cwd(), "node_modules", "playwright-core"));
const BASE = "http://127.0.0.1:" + process.env.PORT;
function exe() {
  const fs = require("fs"), os = require("os");
  for (const v of ["1228", "1223", "1148"]) {
    const p = path.join(os.homedir(), "Library/Caches/ms-playwright/chromium-" + v + "/chrome-mac/Chromium.app/Contents/MacOS/Chromium");
    if (fs.existsSync(p)) return p;
  }
}
(async () => {
  const browser = await chromium.launch({ executablePath: exe() });
  const rows = [];
  for (const held of [0, 3, 4, 5, 6]) {
    const page = await browser.newPage();
    await page.goto(BASE);
    const r = await page.evaluate(async (held) => {
      const srcs = [];
      for (let i = 0; i < held; i++) srcs.push(new EventSource(location.origin + "/sse"));
      await new Promise((res) => setTimeout(res, 500));
      const t0 = performance.now();
      const raced = await Promise.race([
        Promise.all([0, 1, 2].map(() => fetch(location.origin + "/api").then((x) => x.status)))
          .then(() => ({ settled: true, ms: Math.round(performance.now() - t0) })),
        new Promise((res) => setTimeout(() => res({ settled: false, ms: 3000 }), 3000)),
      ]);
      srcs.forEach((s) => s.close());
      return raced;
    }, held);
    rows.push({ held, ...r });
    await page.close();
  }
  console.log(JSON.stringify(rows));
  await browser.close();
})().catch((e) => { console.error("sweep failed:", e.message); process.exit(1); });
