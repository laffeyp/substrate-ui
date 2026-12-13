// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Stands for the app state root inside a committed session manifest. */
export const HOME_TOKEN = "$HOME";

export interface SessionManifest {
  session_id: string;
  record_root: string;
  workspace: string;
  [key: string]: unknown;
}

export const recordsDir = (dir: string) => join(dir, "records");

export function recordNames(dir: string): string[] {
  return existsSync(recordsDir(dir)) ? readdirSync(recordsDir(dir)).sort() : [];
}

/** Put the committed records into a state root the way the kernel left them: a session directory
 *  each, its manifest pointing at this state root, an empty workspace. */
export function installRecords(state: string, dir: string): Record<string, SessionManifest> {
  const out: Record<string, SessionManifest> = {};
  for (const name of recordNames(dir)) {
    const source = join(recordsDir(dir), name);
    const manifest = JSON.parse(
      readFileSync(join(source, "session.json"), "utf8").split(HOME_TOKEN).join(state),
    ) as SessionManifest;
    const target = join(state, "sessions", manifest.session_id);
    mkdirSync(manifest.workspace, { recursive: true });
    cpSync(join(source, "record"), join(target, "record"), { recursive: true });
    writeFileSync(join(target, "manifest.json"), JSON.stringify(manifest, null, 2));
    out[name] = manifest;
  }
  return out;
}
