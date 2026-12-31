// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// An accelerator of the list of commands (src/shared/commands.ts) as the key press windowKey reads:
// the menu hands a key that fired one of its items back to the window.

import type { KeyLike } from "./window_keys";

const CODES: Record<string, string> = { "]": "BracketRight", "[": "BracketLeft", ".": "Period" };
const DIGIT = /^[1-8]$/;

export function pressOf(accelerator: string): KeyLike {
  const held = accelerator.split("+");
  const last = held.pop() ?? "";
  const isLetter = /^[A-Z]$/.test(last);
  const code = isLetter ? "Key" + last : DIGIT.test(last) ? "Digit" + last : CODES[last];
  return {
    key: isLetter ? last.toLowerCase() : last,
    ...(code ? { code } : {}),
    metaKey: held.includes("CmdOrCtrl"),
    ctrlKey: held.includes("Ctrl"),
    shiftKey: held.includes("Shift"),
    altKey: held.includes("Alt"),
  };
}
