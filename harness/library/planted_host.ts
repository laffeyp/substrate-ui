// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { cpSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Launch } from "./launch";
import { scratchDir } from "./scratch_folders";

const REPO_ROOT = join(__dirname, "..", "..");

interface Plant {
  variable: string;
  prefix: string;
  file: string;
  edit: (source: string) => string;
}

export function plantedApp(plant: Plant): string {
  if (process.env.SHAKEOUT_APP) {
    throw new Error(
      `${plant.variable} does not support SHAKEOUT_APP: the plant edits dist-main/${plant.file}`,
    );
  }
  const root = scratchDir(plant.prefix);
  const ui = join(root, "substrate-ui");
  mkdirSync(ui);
  cpSync(join(REPO_ROOT, "dist-main"), join(ui, "dist-main"), { recursive: true });
  const main = join(ui, "dist-main", plant.file);
  writeFileSync(main, plant.edit(readFileSync(main, "utf8")));
  cpSync(join(REPO_ROOT, "package.json"), join(ui, "package.json"));
  const skip = new Set([
    "dist-main",
    "package.json",
    ".git",
    "runs",
    "dist-electron",
    "dist-electron-next",
    "coverage",
    "reports",
  ]);
  for (const name of readdirSync(REPO_ROOT)) {
    if (!skip.has(name)) symlinkSync(join(REPO_ROOT, name), join(ui, name));
  }
  symlinkSync(join(REPO_ROOT, "..", "substrate"), join(root, "substrate"));
  return ui;
}

export function launchOptions(launch: Launch, planted: string | null) {
  const [, ...rest] = launch.options.args;
  return { ...launch.options, args: planted ? [planted, ...rest] : launch.options.args };
}
