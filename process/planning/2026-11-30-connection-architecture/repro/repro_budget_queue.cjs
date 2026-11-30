const path = require("path"), os = require("os"), fs = require("fs");
const { chromium } = require(path.join(process.cwd(), "node_modules", "playwright-core"));
const BASE = "http://127.0.0.1:" + process.env.PORT;
function exe() {
  for (const v of ["1228", "1223", "1148"]) {
    const p = path.join(os.homedir(), "Library/Caches/ms-playwright/chromium-" + v + "/chrome-mac/Chromium.app/Contents/MacOS/Chromium");
    if (fs.existsSync(p)) return p;
  }
}
(async () => {
  const b = await chromium.launch({ executablePath: exe() });
  const page = await b.newPage();
  await page.goto(BASE);
  const out = await page.evaluate(async () => {
    const base = location.origin;
    const srcs = [];
    for (let i = 0; i < 6; i++) srcs.push(new EventSource(base + "/sse"));
    await new Promise((r) => setTimeout(r, 600));
    const q = new EventSource(base + "/sse");
    const at1 = q.readyState;
    await new Promise((r) => setTimeout(r, 1000));
    const at2 = q.readyState;
    await new Promise((r) => setTimeout(r, 3000));
    const at5 = q.readyState;
    srcs[0].close();
    await new Promise((r) => setTimeout(r, 1500));
    const after = q.readyState;
    q.close(); srcs.slice(1).forEach((s) => s.close());
    return { samples: [at1, at2, at5, after], legend: "0=CONNECTING 1=OPEN" };
  });
  console.log(JSON.stringify(out));
  await b.close();
})().catch((e) => { console.error("fail", e.message); process.exit(1); });
