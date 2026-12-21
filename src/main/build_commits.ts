// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

type Commits = { app_commit: string; kernel_commit: string };

const distMain = (): string => path.join(__dirname, "..");

function plistString(plist: string, key: string): string {
  const found = plist.match(new RegExp("<key>" + key + "</key>\\s*<string>([^<]*)</string>"));
  return found ? found[1] : "unrecorded";
}

function commitsFromPlist(plist: string): Commits {
  const kernel = plistString(plist, "SubstrateKernelCommit");
  const kernelDirty =
    kernel !== "unrecorded" && plistString(plist, "SubstrateKernelReleasable") === "false";
  return {
    app_commit: plistString(plist, "SubstrateUICommit"),
    kernel_commit: kernel + (kernelDirty ? "+dirty" : ""),
  };
}

function gitHead(dir: string, paths: string[]): string {
  try {
    const head = spawnSync("git", ["-C", dir, "rev-parse", "--short=12", "HEAD"], {
      encoding: "utf8",
      timeout: 2000,
    });
    if (head.status !== 0) return "unrecorded";
    const status = spawnSync("git", ["-C", dir, "status", "--porcelain", "--", ...paths], {
      encoding: "utf8",
      timeout: 5000,
    });
    if (status.status !== 0) return head.stdout.trim() + "+unknown";
    return head.stdout.trim() + (status.stdout.trim() ? "+dirty" : "");
  } catch {
    return "unrecorded";
  }
}

function buildCommits(packaged: boolean): Commits {
  if (packaged) {
    try {
      const plist = fs.readFileSync(path.join(process.resourcesPath, "..", "Info.plist"), "utf8");
      return commitsFromPlist(plist);
    } catch {
      return { app_commit: "unrecorded", kernel_commit: "unrecorded" };
    }
  }
  return {
    app_commit: gitHead(path.join(distMain(), ".."), [".", ":!runs/packaged", ":!captures"]),
    kernel_commit: gitHead(path.join(distMain(), "..", "..", "substrate"), [
      "src/",
      "example_topologies/",
      "pyproject.toml",
    ]),
  };
}

export { buildCommits, commitsFromPlist };
