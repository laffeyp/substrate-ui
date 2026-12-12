// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchDir } from "./scratch_folders";

const REPO_ROOT = join(__dirname, "..", "..");

/** The directory holding the stand-in CLI: card 653's scripted child behind a one-line wrapper, as
 * the pty-route test builds it. */
export function standInCli(cli: string, prefix: string, gate: string): string {
  const bin = scratchDir(prefix);
  const python = spawnSync("/bin/sh", ["-c", "command -v python3"], {
    encoding: "utf8",
  }).stdout.trim();
  if (!python) throw new Error("no python3 on PATH for the scripted CLI");
  const script = join(REPO_ROOT, "tests", "fixtures", "fake_cli.py");
  if (!existsSync(script)) throw new Error(`the scripted child ${script} is missing`);
  writeFileSync(
    join(bin, cli),
    [
      "#!/bin/sh",
      `if [ "$1" = login ] && [ "$2" = status ]; then echo "Not logged in"; exit 1; fi`,
      `if [ "$1" = login ]; then exec '${python}' '${script}' echo; fi`,
      `echo "${gate} stand-in: unsupported: $*" >&2`,
      "exit 2",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, cli), 0o755);
  return bin;
}
