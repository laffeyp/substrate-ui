// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { rmSync } from "node:fs";
import { join } from "node:path";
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
  /** keep: leave the launch's folders on disk (a failed gate keeps its trace for read_trace.py). */
  cleanup: (opts?: { keep?: boolean }) => void;
}

/** Each launch gets its own user-data dir (Electron's single-instance lock keys on it) and its own
 * state root (SUBSTRATE_HOME), so a gate never touches the user's app or ~/.substrate.
 * The model roster is isolated the same way: by default Ollama points at a closed port and no CLI
 * is discovered, so the bar offers its one fallback row, `deterministic`, on every machine and
 * every launch. A gate that needs this machine's real models passes `{ roster: "live" }`.
 * SHAKEOUT_APP=<Substrate.app> runs the packaged bundle. `home` names the state root in place of a
 * fresh one (a gate that plants a file there); the caller owns it and cleanup leaves it. `env`
 * adds to the launch's environment (a gate that plants a PYTHONPATH). */
/** `csp`: the page's Content-Security-Policy (web/reveal.html: `connect-src 'none'` since
 *  sprint 693) is enforced by default (sprint 706), so every gate runs the window under the policy
 *  the app ships: a request the page makes that the policy refuses fails the gate. A gate's own
 *  reads of the daemon go from its process (`library/daemon_client.ts`). `csp: "bypass"`
 *  (Playwright's `bypassCSP`) is an explicit opt-in for a gate that must run a page without the
 *  policy; no gate in `gates:electron` asks for it
 *  (`harness/shakeout/health_nav_characterization.ts` asks only for its planted-fault run,
 *  `PLANT=csp`). */
/** `plantsBreaks`: the launch plants rule breaks on purpose
 *  (harness/shakeout/invariant_signals.ts). Every other launch fails its gate at cleanup when
 *  main.jsonl holds an INVARIANT_BROKEN: the app broke a rule of its own vocabulary while the gate
 *  drove it (plan 2026-11-05-sdd-signals item 7, sprint 380). */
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
  // Sprint 449: the app's windows take no focus and let the OS's mouse through (electron/main.ts
  // GATE_ISOLATED), so a person working on the machine cannot reach a gate's window.
  const env = {
    ...process.env,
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
      // SHAKEOUT_KEEP_SCRATCH=1 (scratch_folders) keeps the launch's trace and session store, for
      // scripts/read_trace.py --home <state>; so does a gate that failed, or a launch that broke a
      // rule.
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
        } catch {
          /* best-effort */
        }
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

/** Closes the app, waiting at most `limitMs` for Electron to quit, then kills its main process. */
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
