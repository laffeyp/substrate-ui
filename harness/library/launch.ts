// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { rmSync } from "node:fs";
import { join } from "node:path";
import { withoutDaemonSettings } from "./app_environment";
import { keepScratch, scratchDir } from "./scratch_folders";
import { brokenRules } from "./trace_reading";

const REPO_ROOT = join(__dirname, "..", "..");

import type { ElectronApplication } from "playwright";

export interface Launch {
  options: {
    args: string[];
    env: Record<string, string>;
    executablePath?: string;
    bypassCSP: boolean;
  };
  state: string;
  cleanup: (opts?: { keep?: boolean }) => void;
}

export function launchArgs(
  opts: {
    roster?: "offline" | "live";
    csp?: "bypass" | "enforce";
    plantsBreaks?: boolean;
    home?: string;
    env?: Record<string, string>;
  } = {},
): Launch {
  const dir = scratchDir("electron-shakeout-");
  const state = opts.home ?? scratchDir("electron-shakeout-state-");
  const env = {
    ...withoutDaemonSettings(process.env),
    SUBSTRATE_HOME: state,
    SUBSTRATE_GATE_ISOLATE: "1",
    ...opts.env,
  } as Record<string, string>;
  if ((opts.roster ?? "offline") === "offline") {
    env.OLLAMA_BASE_URL = "http://127.0.0.1:9";
    env.SUBSTRATE_CLI_ADAPTERS = "";
  }
  const app = process.env.SHAKEOUT_APP || "";
  const bypassCSP = opts.csp === "bypass";
  return {
    options: app
      ? {
          executablePath: join(app, "Contents", "MacOS", "Substrate"),
          args: ["--user-data-dir=" + dir],
          env,
          bypassCSP,
        }
      : { args: [REPO_ROOT, "--user-data-dir=" + dir], env, bypassCSP },
    state,
    cleanup: (how: { keep?: boolean } = {}) => {
      const broken = opts.plantsBreaks ? [] : brokenRules(state);
      const keep = how.keep || broken.length > 0 || process.env.SHAKEOUT_KEEP_SCRATCH === "1";
      if (keep && process.env.SHAKEOUT_KEEP_SCRATCH !== "1")
        console.error(
          `[scratch] kept ${state} (read it: uv run --project ../substrate python scripts/read_trace.py --home ${state})`,
        );
      if (keep) {
        keepScratch(dir);
        if (!opts.home) keepScratch(state);
      }
      for (const d of keep ? [] : opts.home ? [dir] : [dir, state]) {
        try {
          rmSync(d, { recursive: true, force: true });
        } catch {}
      }
      if (broken.length) {
        console.error(
          `FAIL — the app emitted ${broken.length} INVARIANT_BROKEN: ${broken.join("; ")}`,
        );
        process.exit(1);
      }
    },
  };
}

export async function closeWithin(app: ElectronApplication, limitMs: number): Promise<void> {
  let child;
  try {
    child = app.process();
  } catch {
    return;
  }
  const gaveUp = new Promise((done) => setTimeout(done, limitMs));
  await Promise.race([app.close().catch(() => undefined), gaveUp]);
  child.kill("SIGKILL");
}
