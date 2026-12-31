// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The menu's two channels, `menu:key` and `menu:command`, against the words of
// src/shared/menu_commands.ts and their entries in src/shared/commands.ts.

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { COMMANDS } from "../../../src/shared/commands";
import { MENU_COMMANDS } from "../../../src/shared/menu_commands";
import { CheckCount } from "../../library/step_verdicts";

const ROOT = resolve(__dirname, "..", "..", "..");
const CHANNELS = ["menu:command", "menu:key"];
const SENT = /\b(?:send|keyed)\("([a-z-]+)"\)/g;
const SENT_BY_KEY = /\bkeyed\("([a-z-]+)"\)/g;
const NAMED = /"(menu:[a-z-]+)"/g;
const HEARD = /ipcRenderer\.on\("(menu:[a-z-]+)"/g;

const checks = new CheckCount("-");

function wordsIn(path: string, pattern: RegExp): string[] {
  const source = readFileSync(join(ROOT, path), "utf8");
  return [...source.matchAll(pattern)].map((match) => match[1]).sort();
}

function missingFrom(left: readonly string[], right: readonly string[]): string[] {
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

function none(name: string, words: string[]): void {
  checks.check(name, words.length === 0, String(words));
}

function main(): number {
  const listed: readonly string[] = MENU_COMMANDS;
  const sent = wordsIn("src/main/menu.ts", SENT);
  const byKey = wordsIn("src/main/menu.ts", SENT_BY_KEY);
  const named = [...new Set(wordsIn("src/main/menu.ts", NAMED))];
  const heard = wordsIn("src/preload/index.ts", HEARD);
  checks.check("the list holds 14 words", listed.length === 14, String(listed.length));
  checks.check("the list holds each word once", new Set(listed).size === listed.length);
  none("the menu sends no word outside the list", missingFrom(sent, listed));
  none("the menu sends every word in the list", missingFrom(listed, sent));
  none(
    "every word the menu sends has an entry in COMMANDS",
    sent.filter((word) => !COMMANDS.some((command) => command.id === word)),
  );
  checks.check("the menu hands some words back as keys", byKey.length > 0);
  none(
    "every word handed back as a key has an accelerator in COMMANDS",
    byKey.filter((word) => !COMMANDS.find((command) => command.id === word)?.accelerator),
  );
  checks.check(
    "the menu names menu:command and menu:key and no other channel",
    String(named) === String(CHANNELS),
    String(named),
  );
  checks.check(
    "preload hears menu:command and menu:key, each once, and no other menu channel",
    String(heard) === String(CHANNELS),
    String(heard),
  );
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
