// Throwaway prototype (card 661). Compares each window's captured streams (captures/w<N>/<record>.json, written by run.mjs
// in 651's capture format) with 651's committed captures (harness/fixtures/golden_master/<record>.json): event by event
// with keys sorted, and byte for byte. Prints one line per window and record; exits 1 on any difference.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURES = resolve(HERE, "../../../../harness/fixtures/golden_master");
const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

let differences = 0;
for (const w of ["w1", "w2"]) {
  for (const name of readdirSync(join(FIXTURES, "records")).sort()) {
    const wantText = readFileSync(join(FIXTURES, `${name}.json`), "utf8");
    const gotText = readFileSync(join(HERE, "captures", w, `${name}.json`), "utf8");
    const want = JSON.parse(wantText), got = JSON.parse(gotText);
    for (const stream of ["session", "by_path"]) {
      const a = want.streams[stream], b = got.streams[stream];
      let diff = Math.abs(a.length - b.length);
      for (let i = 0; i < Math.min(a.length, b.length); i++) if (canon(a[i]) !== canon(b[i])) diff += 1;
      differences += diff;
      console.log(`${w} ${name} ${stream}: ${b.length} events (want ${a.length}), ${diff} differing, ends ${b[b.length - 1].event}`);
    }
    console.log(`${w} ${name}: file bytes identical to the committed capture: ${wantText === gotText}`);
    if (wantText !== gotText) differences += 1;
  }
}
console.log(`total differences: ${differences}`);
process.exit(differences === 0 ? 0 : 1);
