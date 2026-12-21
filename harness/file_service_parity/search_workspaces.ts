// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The workspaces of the search group: line endings, encodings, long lines, word edges, case
// folding, ignored and unreadable files; and one whose text holds code points the service host
// leaves to the daemon.

import * as fs from "node:fs";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BOM, put, repoWorkspace, type Fixture } from "./workspaces";

const SEARCH_FILES: Record<string, string | Buffer> = {
  "notes/crlf.txt": "alpha needle\r\nbeta\r\nneedle gamma\r\n",
  "notes/cr_only.txt": "one needle\rtwo needle\r",
  "notes/mixed_end.txt": "x needle\nlast needle\r",
  "notes/bom.txt": Buffer.concat([BOM, Buffer.from("needle after a mark\n")]),
  "notes/empty.txt": "",
  "notes/no_newline.txt": "needle at the end",
  "notes/tabs.txt": "\tneedle\t\n  needle  \n",
  "notes/long.txt": `${"a".repeat(990)}${"😀".repeat(8)}needle${"b".repeat(50)}\nshort needle\n`,
  "notes/long_ascii.txt": `${"x".repeat(1200)}needle\nneedle${"y".repeat(1100)}\n`,
  "notes/astral.txt": "😀 needle 😀\n𝒳needle𝒴\n",
  "notes/nul.txt": "needle\u0000 hidden\n",
  "notes/latin1.txt": Buffer.from([0x6e, 0x65, 0x65, 0x64, 0x6c, 0x65, 0xe9, 0x0a]),
  "notes/words.txt":
    "needle needles needle_x _needle xneedle needle. (needle) needle-needle Needle\n",
  "notes/folded.txt": "Straße STRASSE strasse ǅ ǆ Ǆ Σσς K kelvin K k ß ẞ ſ s\n",
  "notes/regex.txt":
    "price: 12 USD\nprice: 7 USD\nprice: x\nfoo123bar\nfoo_bar baz\nA.B*C\n(paren) [brack] {brace}\nend$ ^start | pipe\nthis is testing a thing\n",
  "notes/dup.txt": "aa aaa aaaa\nabab ababab\n",
  "notes/names🙂.txt": "needle\n",
  "notes/a b.txt": "needle in a name with a space\n",
  "src/lib/cart.ts":
    "export class Cart {\n  priceCents: number;\n  total(): number { return this.priceCents * 2; }\n}\n",
  "src/lib/menu.ts": "export const menu = { tea: { priceCents: 450 } };\n",
  "deep/a/b/c/needle_dir/x.txt": "needle\n",
  "sub/.gitignore": "hidden*.txt\n",
  "sub/hidden1.txt": "needle\n",
  "sub/visible.txt": "needle\n",
  "dollar.txt": "cost $5 and $10\nback\\slash tab\\t\n",
};

export function searchWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  const { ws } = fixture;
  put(ws, SEARCH_FILES);
  for (let n = 0; n < 600; n++)
    put(ws, { [`names/namefile_${String(n).padStart(3, "0")}.txt`]: "x\n" });
  symlinkSync("README.md", join(ws, "link_file"));
  mkdirSync(join(ws, "locked"));
  writeFileSync(join(ws, "locked", "needle.txt"), "needle\n");
  fs.chmodSync(join(ws, "locked"), 0);
  return fixture;
}

export function oddSearchWorkspace(base: string): Fixture {
  const fixture = repoWorkspace(base);
  put(fixture.ws, {
    "turkish.txt": "İstanbul ığdır ıspanak İ I i ı needle\n",
    "unicode17.txt": "needle \u{16EA0} word\n",
    "plain.txt": "needle and I and i\n",
  });
  return fixture;
}

export const unlockSearch = (fixture: Fixture): void => {
  fs.chmodSync(join(fixture.ws, "locked"), 0o700);
};
