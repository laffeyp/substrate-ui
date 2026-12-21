// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Packaged-app smoke.
//
// Every existing Electron harness (electron_smoke.ts and its callers)
// launches `electron .` against the source tree. None of them exercise
// the packaged binary at dist-electron/mac-arm64/Substrate.app. The
// "typed text does not appear in transcript" failure reported on the
// packaged .app on 2026-09-28 is invisible to source-mode smokes for
// two reasons:
//
//   1. Source-mode uses `uv run python server.py`; packaged mode uses
//      the bundled `python/bin/python3` interpreter with a stdlib zip
//      and a purged site-packages. Import behavior differs.
//   2. electron_smoke.ts drives turns via `window.__vm.get(1).input.sendTurn`,
//      which skips the prompt input handlers entirely. A regression in
//      the input path — controlled input state, keydown/keyup handlers,
//      onChange — would not surface.
//
// This smoke launches the packaged .app itself, types into the prompt
// input via real keyboard events, and waits for the literal typed text
// to appear in the transcript DOM. It is deliberately kept out of the
// default shakeout axes: it needs a fresh packaged build, and the AB
// runner is not the right place to fail a whole matrix on a stale
// dist-electron/.
//
// Invocation: `npx tsx harness/shakeout/packaged_app_smoke.ts`.
//
// Preconditions the smoke asserts (fails fast, before launch):
//   - dist-electron/mac-arm64/Substrate.app/Contents/MacOS/Substrate
//     exists and is executable.
//   - It is signed with the expected Apple team (ZVL8XB9XGU).
//   - It is fresher than every input the builder configuration packs: its
//     `files` list, the `from` of its extraResources and extraFiles, the
//     mac icon and entitlements, and electron-builder.config.js itself.
//
// Preconditions asserted after launch:
//   - `process.resourcesPath` in the main process points at
//     dist-electron/mac-arm64/Substrate.app/Contents/Resources.
//   - main's "spawning server: ..." log names the bundled
//     python3 (build/python/bin/python3 → Contents/Resources/python/bin/python3),
//     not `uv`.
//   - stderr contains no ModuleNotFoundError.
//
// Behavior verified:
//   - The prompt input accepts real keyboard input.
//   - The typed literal appears in the transcript DOM.
//   - The turn runs on a real model: the app's own default driver
//     (`default` in /api/models; SMOKE_DRIVER overrides) and parks.
//   - After the turn, the pane's topologyGraph holds producers: the field meta's structure lens
//     draws (src/renderer/views/StructureView.tsx, "no topology loaded" when empty). Review
//     2026-09-28, postmortem § 11.
//   - Launched with launchd's PATH (/usr/bin:/bin:/usr/sbin:/sbin), as a
//     Finder launch is, every CLI driver found on the harness's own PATH
//     still appears in the driver roster (review § F2).
//   - Teardown leaves no orphan python3 child of THIS bundle. The sweep
//     matches this bundle's absolute path only; another Substrate.app
//     running on the machine is never touched.
//
// SMOKE_TARGET=source runs the same steps against `electron .` from the
// source tree (bundle preconditions skipped) — the source half of the
// source-vs-packaged parity check.

import { _electron as electron } from "playwright";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, rmSync, statSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { scratchDir } from "../library/scratch_folders";
import { bindPaneAsUser } from "../library/binding";
import { daemonOf } from "../library/daemon_client";
import { backendPids as backendPidsFor } from "../library/process_lookup";
import { testAppEnvironment } from "../library/app_environment";

const REPO_ROOT = resolve(__dirname, "..", "..");
const CONFIG_PATH = join(REPO_ROOT, "electron-builder.config.js");
const APP_ROOT =
  process.env.SHAKEOUT_APP || join(REPO_ROOT, "dist-electron", "mac-arm64", "Substrate.app");
const APP_EXE = join(APP_ROOT, "Contents", "MacOS", "Substrate");
const APP_RESOURCES = join(APP_ROOT, "Contents", "Resources");
const EXPECTED_TEAM = "ZVL8XB9XGU";
const TYPED_LITERAL =
  "reply with the single word ok and use no tools (smoke " + Date.now().toString(36) + ")";
const TARGET = process.env.SMOKE_TARGET === "source" ? "source" : "packaged";
const STATE = process.env.SMOKE_STATE || scratchDir("smoke-state-");
const T0 = Date.now();
const MARKS: Record<string, number> = {};
const mark = (k: string) => {
  if (!(k in MARKS)) MARKS[k] = Date.now() - T0;
};
function commandOf(pid: number): string {
  return spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" }).stdout.trim();
}

function backendPids(): number[] {
  return backendPidsFor(STATE);
}
const DRIVER_OVERRIDE = process.env.SMOKE_DRIVER || "";
let DRIVER = "";
const LAUNCHD_PATH = "/usr/bin:/bin:/usr/sbin:/sbin";
const BUNDLED_PY = join(APP_RESOURCES, "python", "bin", "python3");
const CLI_NAMES = ["claude", "codex", "cursor-agent"];

type Fail = (msg: string) => never;
const die: Fail = (msg) => {
  throw new Error(msg);
};

type BuilderConfig = {
  files: string[];
  extraResources?: { from: string }[];
  extraFiles?: { from: string }[];
  mac?: { icon?: string; entitlements?: string };
};

const BUILD_SOURCES = [
  "src/main",
  "src/preload",
  "src/window_host",
  "src/service_host",
  "src/shared",
  "src/tsconfig.json",
  "scripts/release/fetch-python-runtime.sh",
];

function bundleInputs(): string[] {
  const config = createRequire(__filename)(CONFIG_PATH) as BuilderConfig;
  const globStart = /[*?{[]|$/;
  const packed = config.files
    .filter((entry) => !entry.startsWith("!"))
    .map((entry) => entry.slice(0, entry.search(globStart)));
  const sources = [...(config.extraResources ?? []), ...(config.extraFiles ?? [])].map(
    (entry) => entry.from,
  );
  const named = [config.mac?.icon, config.mac?.entitlements].filter(
    (name): name is string => name !== undefined,
  );
  const inputs = [...packed, ...sources, ...named, ...BUILD_SOURCES];
  return inputs.map((rel) => join(REPO_ROOT, rel)).concat(CONFIG_PATH);
}

function newestMtime(paths: string[]): { path: string; mtimeMs: number } {
  let best = { path: paths[0], mtimeMs: 0 };
  const walk = (p: string) => {
    if (!existsSync(p)) return;
    const s = statSync(p);
    if (s.isDirectory()) {
      if (basename(p) === "__pycache__") return;
      for (const name of readdirSync(p)) walk(join(p, name));
    } else if (s.mtimeMs > best.mtimeMs && !p.endsWith(".pyc")) {
      best = { path: p, mtimeMs: s.mtimeMs };
    }
  };
  for (const p of paths) walk(p);
  return best;
}

function clisOnHarnessPath(): string[] {
  return CLI_NAMES.filter(
    (n) => spawnSync("/usr/bin/which", [n], { encoding: "utf8" }).status === 0,
  );
}

async function main(): Promise<void> {
  if (TARGET === "packaged") await checkBundle();
  await run();
}

async function checkBundle(): Promise<void> {
  if (!existsSync(APP_EXE))
    die("no packaged binary at " + APP_EXE + " — run `npm run pack:dev` first");

  const bundleMtime = statSync(APP_EXE).mtimeMs;
  const newest = newestMtime(bundleInputs());
  if (newest.mtimeMs > bundleMtime) {
    die(
      "stale build: " + newest.path + " is newer than the bundle. rebuild with `npm run pack:dev`",
    );
  }

  if (process.env.SMOKE_UNSIGNED === "1") return;
  const cs = spawnSync("codesign", ["--display", "--verbose=2", APP_ROOT], { encoding: "utf8" });
  const csOut = (cs.stdout || "") + (cs.stderr || "");
  if (cs.status !== 0) die("codesign check failed: " + csOut.slice(0, 400));
  if (!csOut.includes("TeamIdentifier=" + EXPECTED_TEAM)) {
    die("wrong team: expected TeamIdentifier=" + EXPECTED_TEAM + "\n" + csOut);
  }
}

async function run(): Promise<void> {
  const expectedClis = clisOnHarnessPath();

  const userDataDir = scratchDir("packaged-smoke-");
  const stderrChunks: string[] = [];
  const consoleChunks: string[] = [];

  const app =
    TARGET === "packaged"
      ? await electron.launch({
          executablePath: APP_EXE,
          args: ["--user-data-dir=" + userDataDir],
          env: {
            ...testAppEnvironment(process.env),
            PATH: LAUNCHD_PATH,
            SUBSTRATE_HOME: STATE,
          } as Record<string, string>,
          timeout: 30_000,
        })
      : await electron.launch({
          args: [REPO_ROOT, "--user-data-dir=" + userDataDir],
          env: { ...testAppEnvironment(process.env), SUBSTRATE_HOME: STATE } as Record<
            string,
            string
          >,
          timeout: 30_000,
        });

  const mainPid = app.process().pid;
  app.process().stderr?.on("data", (b) => stderrChunks.push(b.toString("utf8")));
  app.process().stdout?.on("data", (b) => stderrChunks.push(b.toString("utf8")));

  let exitCode = 1;
  try {
    const resPath = (await app.evaluate(({ app: a }) => ({
      rp: process.resourcesPath,
      packaged: a.isPackaged,
    }))) as {
      rp: string;
      packaged: boolean;
    };
    if (TARGET === "packaged") {
      if (!resPath.packaged)
        die("app.isPackaged=false — Electron thinks it is running from source");
      if (resPath.rp !== APP_RESOURCES)
        die("wrong resourcesPath: " + resPath.rp + " (expected " + APP_RESOURCES + ")");
    } else if (resPath.packaged) {
      die("SMOKE_TARGET=source but app.isPackaged=true");
    }

    const win = await app.firstWindow({ timeout: 20_000 });
    mark("window_created");
    win.on("console", (m) => consoleChunks.push("[" + m.type() + "] " + m.text()));

    await win.waitForFunction(
      () => (window as unknown as { __vm?: unknown }).__vm != null,
      undefined,
      { timeout: 10_000 },
    );
    await bindPaneAsUser(win);

    await win.waitForFunction(
      () => document.querySelectorAll('[data-vm-atom-root="terminal"]').length >= 1,
      undefined,
      { timeout: 30_000 },
    );

    const listed = await daemonOf(win).json<{
      models?: string[];
      cli?: string[];
      default?: string;
    }>("/api/models");
    const opened = await win.evaluate(
      async ([override, fallback]) => {
        const vm = (
          window as unknown as { __vm: { get(id: number): unknown; spawn(id: number): unknown } }
        ).__vm;
        const c = (vm.get(1) ?? vm.spawn(1)) as {
          catalog: {
            loadDriverRoster: () => Promise<void>;
          };
          form: {
            pickDriver: (n: string) => void;
          };
          attach: {
            openSession: (o: { driver: string }) => Promise<void>;
          };
        };
        await c.catalog.loadDriverRoster();
        const driver = override || fallback;
        if (driver) {
          c.form.pickDriver(driver);
          await c.attach.openSession({ driver });
        }
        return driver;
      },
      [DRIVER_OVERRIDE, listed.default ?? ""] as const,
    );
    const roster = { models: listed.models ?? [], cli: listed.cli ?? [], driver: opened };
    DRIVER = roster.driver;
    if (!DRIVER) die("/api/models returned no default driver and SMOKE_DRIVER is unset");
    if (!roster.models.includes(DRIVER) && !roster.cli.includes(DRIVER))
      die("driver " + DRIVER + " not in /api/models roster (models or cli)");
    const missingClis = expectedClis.filter((n) => !roster.cli.includes(n));
    if (missingClis.length > 0) {
      die(
        "CLI drivers visible on the harness PATH but missing from the app's roster: " +
          missingClis.join(", ") +
          " (app cli=" +
          JSON.stringify(roster.cli) +
          ")",
      );
    }

    const prompt = win.locator("[data-input-bar]").first();
    await prompt.waitFor({ state: "visible", timeout: 10_000 });
    mark("prompt_visible");
    await prompt.click();
    await prompt.type(TYPED_LITERAL, { delay: 15 });

    const inputValue = await prompt.inputValue();
    if (inputValue !== TYPED_LITERAL) {
      die(
        "typed text did not land in input: got " +
          JSON.stringify(inputValue) +
          " (expected " +
          JSON.stringify(TYPED_LITERAL) +
          ")",
      );
    }
    await win.keyboard.press("Enter");
    mark("turn_sent");

    await win.waitForFunction(
      (needle) => {
        const root = document.querySelector('[data-vm-atom-root="terminal"]');
        return root != null && root.textContent != null && root.textContent.includes(needle);
      },
      TYPED_LITERAL,
      { timeout: 15_000 },
    );

    await win.waitForFunction(
      () =>
        (
          window as unknown as {
            __vm: { get(id: number): { snapshot(): { parkReason: unknown } } };
          }
        ).__vm
          .get(1)
          .snapshot().parkReason != null,
      undefined,
      { timeout: 180_000 },
    );
    mark("turn_parked");
    await win
      .waitForFunction(
        () => {
          const g = (
            window as unknown as {
              __vm: {
                get(id: number): { snapshot(): { topologyGraph: { producers: unknown[] } | null } };
              };
            }
          ).__vm
            .get(1)
            .snapshot().topologyGraph;
          return g != null && g.producers.length > 0;
        },
        undefined,
        { timeout: 15_000 },
      )
      .catch(() =>
        die(
          'Structure data empty after a parked turn: topologyGraph has no producers (the pane would say "no topology loaded")',
        ),
      );
    mark("structure_populated");

    exitCode = 0;
  } catch (err) {
    process.stderr.write(
      "packaged_app_smoke: " +
        (err instanceof Error ? (err.stack ?? err.message) : String(err)) +
        "\n",
    );
    if (stderrChunks.length > 0)
      process.stderr.write("--- captured stderr ---\n" + stderrChunks.join("") + "\n");
    if (consoleChunks.length > 0)
      process.stderr.write("--- renderer console ---\n" + consoleChunks.join("\n") + "\n");
    exitCode = 1;
  } finally {
    const backendsBeforeQuit = backendPids();
    const backendCommands = backendsBeforeQuit.map(commandOf);
    const tq = Date.now();
    await app.close().catch(() => undefined);
    for (let i = 0; i < 600 && backendPids().length > 0; i++)
      await new Promise((r) => setTimeout(r, 100));
    MARKS.quit_to_backend_gone_ms = Date.now() - tq;
    MARKS.backends_before_quit = backendsBeforeQuit.length;
    MARKS.backends_after_quit = backendPids().length;
    process.stdout.write(
      "timing " + JSON.stringify({ target: TARGET, state: STATE, driver: DRIVER, ...MARKS }) + "\n",
    );
    const allErr = stderrChunks.join("") + "\n" + consoleChunks.join("\n");
    if (TARGET === "packaged" && exitCode === 0) {
      const bundled = backendCommands.filter((line) => line.startsWith(BUNDLED_PY + " "));
      if (bundled.length === 0 || backendCommands.some((line) => /\buv\b/.test(line))) {
        process.stderr.write(
          "packaged_app_smoke: backend not spawned on the bundled python3: " +
            (backendCommands.join(" | ") || "(no backend process)") +
            "\n",
        );
        exitCode = 5;
      }
    }
    if (/ModuleNotFoundError/.test(allErr)) {
      const lines = allErr.split("\n").filter((l) => /ModuleNotFoundError/.test(l));
      process.stderr.write(
        "packaged_app_smoke: ModuleNotFoundError observed:\n" + lines.join("\n") + "\n",
      );
      if (exitCode === 0) exitCode = 3;
    }
    const survivors = backendPids();
    if (survivors.length > 0) {
      process.stderr.write(
        "packaged_app_smoke: backend(s) of this run alive after close: " +
          survivors.join(",") +
          "\n",
      );
      for (const pid of survivors) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {}
      }
      if (exitCode === 0) exitCode = 4;
    }
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }

  if (exitCode === 0) {
    process.stdout.write(
      "packaged_app_smoke[" +
        TARGET +
        "]: ok — typed " +
        TYPED_LITERAL +
        " reached the transcript, " +
        DRIVER +
        " turn parked, Structure graph populated, cli roster " +
        JSON.stringify(expectedClis) +
        " (main pid " +
        String(mainPid) +
        ")\n",
    );
  }
  process.exit(exitCode);
}

main().catch((err) => {
  process.stderr.write(
    "packaged_app_smoke: unhandled — " +
      (err instanceof Error ? (err.stack ?? err.message) : String(err)) +
      "\n",
  );
  process.exit(1);
});
