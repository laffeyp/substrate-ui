// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The health probe, the navigation filter and the CSP, as they behave today (sprint 655;
// connection-architecture refactor, stage 1).
//
// Stage 8 loads the page with win.loadFile and moves the daemon's liveness to the service host.
// Stage 4 set the CSP's connect-src to 'none' (sprint 693: this gate's CSP pins changed with that
// card, and only they: part 3 below). This gate records what the shell does, so each stage can name
// what it changed and show the rest unchanged. Nothing here is a wish: every assertion states what
// electron/main.ts and web/reveal.html do now.
//
// 1. The health probe (electron/main.ts pollHealth). A fake daemon stands in for `uv run python
//    server.py` (a `uv` on PATH and a SHELL that reports that PATH, both written by this gate; the
//    app is launched from source). It answers GET / with 503, 404, a redirect, no answer at all,
//    500, and then 200. Held:
//      - the window opens only after the 200: the page's own request
//        (/?atom-transcript=1&electron=1) comes after the 200 on /, and the window's URL is that
//        address on the port the daemon printed;
//      - 503, 404, 301 and 500 each draw another poll, a poll that gets no answer is cut at 500 ms,
//        and polls come at least 150 ms apart (HEALTH_POLL_MS is 200), except that a cut poll is
//        retried twice, by its 'timeout' handler and by the 'error' that destroy() raises, so the
//        two polls after it start together;
//      - a daemon that never answers 200 ends startup after HEALTH_TIMEOUT_MS = 15 s: showErrorBox
//        with the timeout in its text, APP_QUIT_REQUESTED startup_failed, no window, the daemon
//        stopped; and main's own checker records INVARIANT_BROKEN T2 for that boot (no window
//        within 15 s of SERVER_BOUND), once.
//    The real daemon answers 200 on / (checked on the real run in 3).
// 2. The navigation filter (isExternal, setWindowOpenHandler, will-navigate, in createWindow).
//    shell.openExternal is replaced in main for the run, so no browser opens, and main records each
//    main-frame navigation start (did-start-navigation) and commit (did-navigate). Held, in this
//    order:
//      - a click on an <a target="_blank"> to another origin, a click on a link to another origin,
//        to the same host on another port (a second local server this gate runs, which sees no
//        request) and to localhost on the daemon's port: each reaches shell.openExternal and draws
//        NAVIGATION_BLOCKED external; no navigation commits and the page stays.
//        did-start-navigation still fires for the three that are not _blank: will-navigate refuses
//        them after the start;
//      - window.open of a mailto: address and of an address on the daemon's own origin draw
//        NAVIGATION_BLOCKED unknown; neither reaches shell.openExternal and no window opens;
//      - window.open of a file: address never reaches the handler from an http page: the renderer
//        prints "Not allowed to load local resource" and no record is written, so the `file` kind
//        of NAVIGATION_BLOCKED is unreachable today; window.location set to a file: address is
//        refused the same way, with no navigation start;
//      - a click on a link to the daemon's own origin is not filtered: the navigation commits, no
//        record.
//    NAVIGATION_BLOCKED holds exactly these records, in this order, and nothing else. Stage 8's
//    page is a file: page, where a file: address is no longer refused by the renderer and the
//    filter must decide it.
// 3. The CSP (web/reveal.html), enforced (the launch does not bypass it; csp_holds.ts asks for the
//    same). The page's five directives are read and compared: default-src, script-src and style-src
//    'self'; img-src 'self' data:; connect-src 'none' (sprint 693; it was 'self' until then, and
//    the page's own-origin fetch succeeded). Held, with a second local server that answers every
//    route with CORS open, so only the CSP can stop a request:
//      - fetch, EventSource and an <img> to the other origin are each refused with a
//        securitypolicyviolation naming connect-src (twice) and img-src, and the server sees no
//        request;
//      - fetch of the page's own origin is refused too, with a third connect-src violation (sprint
//        693: it resolved 200 before);
//      - a data: image loads.
//
// Plants (NAV_PLANT=<name>; the gate must fail, and runs only the part that holds the plant):
//   is-external  a copy of dist-main/main/daemon_process.js in which isOutsideApp returns false
//                (part 2);
//   health       a copy of dist-main/main/daemon_readiness.js in which pollHealth treats any status
//                as up (part 1, first run);
//   csp          the launch bypasses the CSP (part 3).
// The copy lives in a scratch folder whose layout matches the repository's (symlinks to everything
// main.js reads by a path beside dist-main), so the working tree's files are untouched.
//
// Emits (reads): SERVER_SPAWNED, SERVER_BOUND, WINDOW_OPENED, NAVIGATION_BLOCKED,
// APP_QUIT_REQUESTED, SERVER_EXITED, INVARIANT_BROKEN. No tag is added. Run from substrate-ui/: npm
// run gate:health-nav. Exit 0 held; 1 not held.

import { healthNeverUp, healthOnlyOn200 } from "../gates/electron_main/startup_health_probe";
import { realApp } from "../gates/electron_main/navigation_filter_and_content_policy";
import { plantedApp } from "../library/planted_host";
import type { Step } from "../library/step_verdicts";

const PLANT = process.env.NAV_PLANT ?? "";
const PLANTS = ["", "is-external", "health", "csp"];

function plantedHost(prefix: string, file: string, from: string, to: string): string {
  return plantedApp({
    variable: "NAV_PLANT",
    prefix,
    file,
    edit: (source) => {
      if (source.split(from).length !== 2) {
        throw new Error(`plant: ${JSON.stringify(from)} is not in the compiled file exactly once`);
      }
      return source.replace(from, to);
    },
  });
}

/** The parts a plant runs: the plant lives in one of them, and a part that cannot see it is
 * skipped. */
function selectedParts(): (() => Promise<Step>)[] {
  const parts: (() => Promise<Step>)[] = [];
  if (PLANT === "" || PLANT === "health")
    parts.push(() =>
      healthOnlyOn200(
        PLANT === "health"
          ? plantedHost(
              "health-plant-",
              "main/daemon_readiness.js",
              "if (res.statusCode === 200)",
              "if (true)",
            )
          : null,
      ),
    );
  if (PLANT === "") parts.push(healthNeverUp);
  if (PLANT !== "health")
    parts.push(() =>
      realApp(
        PLANT === "is-external"
          ? plantedHost(
              "is-external-plant-",
              "main/daemon_process.js",
              "function isOutsideApp(url) {",
              "function isOutsideApp(url) { return false;",
            )
          : null,
        PLANT === "csp" ? "bypass" : "enforce",
      ),
    );
  return parts;
}

function report(seen: string[], problems: string[]): number {
  const planted = PLANT
    ? ` (planted ${PLANT}${problems.length > 0 ? ", as intended" : ": NOT DETECTED"})`
    : "";
  if (problems.length === 0)
    console.log(`health_nav_characterization: ok${planted}\n  - ${seen.join("\n  - ")}`);
  else
    console.error(
      `health_nav_characterization: FAIL${planted} — ${problems.join("; ")}\n  held before it: ${seen.filter(Boolean).join("; ") || "none"}`,
    );
  return problems.length > 0 || PLANT ? 1 : 0;
}

async function main(): Promise<void> {
  if (!PLANTS.includes(PLANT)) {
    console.error(
      `health_nav_characterization: NAV_PLANT must be one of ${PLANTS.filter(Boolean).join(", ")}`,
    );
    process.exit(2);
  }
  const seen: string[] = [];
  const problems: string[] = [];
  for (const part of selectedParts()) {
    const step = await part().catch((error: Error): Step => ({
      problems: [error.message],
      seen: "",
    }));
    seen.push(step.seen);
    problems.push(...step.problems);
    if (problems.length > 0) break;
  }
  process.exit(report(seen, problems));
}

void main();
