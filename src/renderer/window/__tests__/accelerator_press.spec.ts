// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// An accelerator of the list of commands (src/shared/commands.ts) as the key press windowKey
// (src/renderer/window/window_keys.ts) reads.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { COMMANDS } from "../../../shared/commands";
import { pressOf } from "../accelerator_press";
import type { KeyLike } from "../window_keys";

const press = (key: string, held: string, code?: string): KeyLike => ({
  key,
  metaKey: held.includes("meta"),
  ctrlKey: held.includes("ctrl"),
  shiftKey: held.includes("shift"),
  altKey: held.includes("alt"),
  ...(code ? { code } : {}),
});

const PRESSES: Record<string, KeyLike> = {
  "CmdOrCtrl+,": press(",", "meta"),
  "CmdOrCtrl+N": press("n", "meta", "KeyN"),
  "CmdOrCtrl+O": press("o", "meta", "KeyO"),
  "CmdOrCtrl+S": press("s", "meta", "KeyS"),
  "CmdOrCtrl+W": press("w", "meta", "KeyW"),
  "CmdOrCtrl+Shift+W": press("w", "meta shift", "KeyW"),
  "CmdOrCtrl+Z": press("z", "meta", "KeyZ"),
  "Shift+CmdOrCtrl+Z": press("z", "meta shift", "KeyZ"),
  "CmdOrCtrl+F": press("f", "meta", "KeyF"),
  "CmdOrCtrl+Alt+F": press("f", "meta alt", "KeyF"),
  "CmdOrCtrl+Shift+F": press("f", "meta shift", "KeyF"),
  "Alt+A": press("a", "alt", "KeyA"),
  "CmdOrCtrl+M": press("m", "meta", "KeyM"),
  "CmdOrCtrl+Shift+E": press("e", "meta shift", "KeyE"),
  "CmdOrCtrl+3": press("3", "meta"),
  "CmdOrCtrl+E": press("e", "meta", "KeyE"),
  "CmdOrCtrl+T": press("t", "meta", "KeyT"),
  "CmdOrCtrl+Alt+L": press("l", "meta alt", "KeyL"),
  "CmdOrCtrl+Alt+R": press("r", "meta alt", "KeyR"),
  "CmdOrCtrl+J": press("j", "meta", "KeyJ"),
  "CmdOrCtrl+.": press(".", "meta", "Period"),
  "CmdOrCtrl+Shift+.": press(".", "meta shift", "Period"),
  "CmdOrCtrl+]": press("]", "meta", "BracketRight"),
  "CmdOrCtrl+[": press("[", "meta", "BracketLeft"),
  "CmdOrCtrl+Shift+]": press("]", "meta shift", "BracketRight"),
  "CmdOrCtrl+Shift+[": press("[", "meta shift", "BracketLeft"),
  "CmdOrCtrl+P": press("p", "meta", "KeyP"),
  "CmdOrCtrl+D": press("d", "meta", "KeyD"),
  "CmdOrCtrl+Shift+D": press("d", "meta shift", "KeyD"),
  Escape: press("Escape", ""),
  "Shift+Escape": press("Escape", "shift"),
};

void test("every accelerator of the list becomes the key press windowKey reads", () => {
  for (const { id, accelerator } of COMMANDS) {
    if (accelerator === null) continue;
    const wanted = PRESSES[accelerator];
    assert.ok(wanted, `${id}: no press is written here for ${accelerator}`);
    const got = pressOf(accelerator);
    assert.deepStrictEqual(
      {
        key: got.key,
        metaKey: got.metaKey,
        ctrlKey: got.ctrlKey,
        shiftKey: got.shiftKey,
        altKey: got.altKey,
        ...(wanted.code ? { code: got.code } : {}),
      },
      wanted,
      `${id}: ${accelerator}`,
    );
  }
});
