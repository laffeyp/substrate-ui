// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { spawn, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";

type ShellPath = { shell: string; path: string | null; why: string };
export type ShellPathProbe = Promise<ShellPath>;

const PATH_MARK = "__SUBSTRATE_PATH__";
const PROBE_KILL_MS = 5_000;

export function probeShellPath(): ShellPathProbe {
  return new Promise<ShellPath>((resolve) => {
    const shell = process.env.SHELL || "/bin/zsh";
    let out = "";
    let child: ChildProcessByStdio<null, Readable, null>;
    try {
      child = spawn(shell, ["-ilc", `printf '${PATH_MARK}%s${PATH_MARK}' "$PATH"`], {
        env: { ...process.env, DISABLE_AUTO_UPDATE: "true" },
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch (failure) {
      resolve({ shell, path: null, why: (failure as Error).message });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } catch {}
    }, PROBE_KILL_MS);
    child.stdout.on("data", (chunk: Buffer) => {
      out += chunk.toString("utf8");
    });
    child.on("error", (failure) => {
      clearTimeout(timer);
      resolve({ shell, path: null, why: failure.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const marked = out.match(new RegExp(PATH_MARK + "(.*)" + PATH_MARK));
      resolve({ shell, path: marked && marked[1] ? marked[1] : null, why: "shell exit " + code });
    });
  });
}

export async function restoreShellPath(probe: ShellPathProbe): Promise<string> {
  const { shell, path: shellPath, why } = await probe;
  if (shellPath && shellPath.length > (process.env.PATH || "").length) {
    process.env.PATH = shellPath;
    return "PATH restored from " + shell + " (" + shellPath.length + " chars)";
  }
  return "PATH not restored (" + why + ")";
}
