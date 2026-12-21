// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { CheckCount } from "../../library/step_verdicts";

const ROOT = resolve(__dirname, "..", "..", "..");
const SENT = /send\(getWin\(\), "([a-z-]+)"\)/g;
const HEARD = /ipcRenderer\.on\("menu:([a-z-]+)"/g;
const LISTED = /export const MENU_COMMANDS = \[([^\]]*)\]/;
const SPELLED = /const menuWords[^=]*= \[([^\]]*)\]/;
const WORD = /"([a-z-]+)"/g;

const checks = new CheckCount("-");

function wordsIn(path: string, pattern: RegExp): string[] {
  const source = readFileSync(join(ROOT, path), "utf8");
  return [...source.matchAll(pattern)].map((match) => match[1]).sort();
}

function wordsOf(path: string, array: RegExp): string[] {
  const source = readFileSync(join(ROOT, path), "utf8");
  const body = array.exec(source)?.[1] ?? "";
  return [...body.matchAll(WORD)].map((match) => match[1]).sort();
}

function missingFrom(left: string[], right: string[]): string[] {
  return left.filter((word) => !right.includes(word));
}

function pageReads(word: string): string[] {
  const folders = ["src/renderer", "web/dist"];
  const found = spawnSync("grep", ["-rn", `"${word}"`, ...folders], {
    cwd: ROOT,
    encoding: "utf8",
  });
  return found.stdout.split("\n").filter((line) => line !== "");
}

function main(): number {
  const sent = wordsIn("src/main/menu.ts", SENT);
  const listed = wordsOf("src/shared/menu_commands.ts", LISTED);
  const spelled = wordsOf("src/preload/index.ts", SPELLED);
  const heard = [...wordsIn("src/preload/index.ts", HEARD), ...spelled].sort();
  checks.check("the list holds 13 words", listed.length === 13, String(listed.length));
  checks.check("the list holds each word once", new Set(listed).size === listed.length);
  checks.check(
    "the menu sends no word outside the list",
    missingFrom(sent, listed).length === 0,
    String(missingFrom(sent, listed)),
  );
  checks.check(
    "the menu sends every word in the list",
    missingFrom(listed, sent).length === 0,
    String(missingFrom(listed, sent)),
  );
  checks.check(
    "preload hears no word outside the list",
    missingFrom(heard, listed).length === 0,
    String(missingFrom(heard, listed)),
  );
  checks.check(
    "preload hears every word in the list",
    missingFrom(listed, heard).length === 0,
    String(missingFrom(listed, heard)),
  );
  checks.check("preload hears each word once", new Set(heard).size === heard.length);
  for (const word of ["open-record", "close-window"]) {
    const lines = pageReads(word);
    checks.check(`the page reads no "${word}"`, lines.length === 0, lines.join("; "));
  }
  console.log(
    checks.failures === 0
      ? "menu_commands_agree: ok"
      : `menu_commands_agree: ${checks.failures} FAILED`,
  );
  return checks.failures === 0 ? 0 : 1;
}

process.exit(main());
