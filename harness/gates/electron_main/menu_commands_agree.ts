// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..", "..");
const SENT = /send\(getWin\(\), "([a-z-]+)"\)/g;
const HEARD = /ipcRenderer\.on\("menu:([a-z-]+)"/g;

let failures = 0;

function check(label: string, held: boolean, detail = ""): void {
  if (!held) failures += 1;
  console.log(`${held ? "PASS" : "FAIL"}  ${label}${detail ? ` - ${detail}` : ""}`);
}

function wordsIn(path: string, pattern: RegExp): string[] {
  const source = readFileSync(join(ROOT, path), "utf8");
  return [...source.matchAll(pattern)].map((match) => match[1]).sort();
}

function missingFrom(left: string[], right: string[]): string[] {
  return left.filter((word) => !right.includes(word));
}

function pageReads(word: string): string[] {
  const found = spawnSync("grep", ["-rn", `"${word}"`, "web"], { cwd: ROOT, encoding: "utf8" });
  return found.stdout.split("\n").filter((line) => line !== "");
}

function main(): number {
  const sent = wordsIn("electron/menu.ts", SENT);
  const heard = wordsIn("electron/preload.ts", HEARD);
  const heardNotSent = missingFrom(heard, sent);
  const sentNotHeard = missingFrom(sent, heard);
  check("the menu sends 13 words", sent.length === 13, String(sent.length));
  check(
    "preload hears no word the menu does not send",
    heardNotSent.length === 0,
    String(heardNotSent),
  );
  check("preload hears every word the menu sends", sentNotHeard.length === 0, String(sentNotHeard));
  for (const word of ["open-record", "close-window"]) {
    const lines = pageReads(word);
    check(`the page reads no "${word}"`, lines.length === 0, lines.join("; "));
  }
  console.log(
    failures === 0 ? "menu_commands_agree: ok" : `menu_commands_agree: ${failures} FAILED`,
  );
  return failures === 0 ? 0 : 1;
}

process.exit(main());
