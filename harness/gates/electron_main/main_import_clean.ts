// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CheckCount } from "../../library/step_verdicts";

type Callable = (...args: unknown[]) => unknown;
type Keyed = Record<string, unknown>;
type Keys = (string | symbol)[];

const ROOT = resolve(__dirname, "..", "..", "..");
const ENTRY = join(ROOT, "dist-main", "main", "index.js");
const OWN_MODULE = /require\("(\.{1,2}\/[^"]+)"\)/g;
const START = /^startApplication\(\);$/gm;
const THROWING = ["execFileSync", "execSync", "execFile", "exec", "spawn", "spawnSync", "fork"];
const TIMERS = ["setTimeout", "setInterval", "setImmediate"];

const checks = new CheckCount("-");

function touched(label: string, seen: string[]): EventEmitter {
  const emitter = new EventEmitter();
  return new Proxy(emitter, {
    get(target, key, receiver) {
      if (key in target) return Reflect.get(target, key, receiver) as unknown;
      seen.push(`${label}.${String(key)}`);
      return (): undefined => {
        seen.push(`${label}.${String(key)}()`);
        return undefined;
      };
    },
  });
}

function listenerCounts(emitter: EventEmitter): Map<string | symbol, number> {
  const counts = new Map<string | symbol, number>();
  for (const name of emitter.eventNames()) counts.set(name, emitter.listenerCount(name));
  return counts;
}

function added(before: Map<string | symbol, number>, after: Map<string | symbol, number>): Keys {
  return [...after.keys()].filter((name) => (after.get(name) ?? 0) > (before.get(name) ?? 0));
}

function replaceAll(target: Keyed, names: string[], make: (name: string) => Callable): Keyed {
  const originals: Keyed = {};
  for (const name of names) {
    originals[name] = target[name];
    target[name] = make(name);
  }
  return originals;
}

function restore(target: Keyed, originals: Keyed): void {
  for (const [name, original] of Object.entries(originals)) target[name] = original;
}

function load(modules: string[]): { failure: string | null; log: LoadLog } {
  const log: LoadLog = { seen: [], timers: [], spawned: [], reads: [], loaded: new Set() };
  const loader = createRequire(join(ROOT, "package.json"));
  const electron = {
    app: touched("app", log.seen),
    ipcMain: touched("ipcMain", log.seen),
    BrowserWindow: touched("BrowserWindow", log.seen),
    MessageChannelMain: touched("MessageChannelMain", log.seen),
    shell: touched("shell", log.seen),
    dialog: touched("dialog", log.seen),
    screen: touched("screen", log.seen),
    utilityProcess: touched("utilityProcess", log.seen),
    Menu: touched("Menu", log.seen),
  };
  const electronPath = loader.resolve("electron");
  loader.cache[electronPath] = {
    id: electronPath,
    filename: electronPath,
    loaded: true,
    exports: electron,
  } as unknown as NodeJS.Module;
  const childProcess = loader("node:child_process") as Keyed;
  const fsModule = loader("node:fs") as Keyed;
  const extensions = loader.extensions as unknown as Record<string, Callable>;
  const timers = globalThis as unknown as Keyed;
  const spawned = replaceAll(childProcess, THROWING, (name) => () => {
    log.spawned.push(name);
    return undefined;
  });
  const originalRead = fsModule.readFileSync as Callable;
  fsModule.readFileSync = (target: unknown, ...rest: unknown[]) => {
    log.reads.push(String(target));
    return originalRead(target, ...rest);
  };
  const originalExtensions: Keyed = {};
  for (const extension of [".js", ".json"]) {
    const original = extensions[extension];
    originalExtensions[extension] = original;
    extensions[extension] = (module: unknown, filename: unknown) => {
      log.loaded.add(String(filename));
      return original(module, filename);
    };
  }
  const originalTimers = replaceAll(timers, TIMERS, (name) => (...args: unknown[]) => {
    log.timers.push(name);
    return (originalTimerOf(name) as Callable)(...args);
  });
  const processBefore = listenerCounts(process);
  const appBefore = listenerCounts(electron.app);
  const ipcBefore = listenerCounts(electron.ipcMain);
  let failure: string | null = null;
  try {
    for (const path of modules) loader(path);
  } catch (error) {
    failure = String(error);
  } finally {
    restore(timers, originalTimers);
    restore(extensions, originalExtensions);
    fsModule.readFileSync = originalRead;
    restore(childProcess, spawned);
  }
  log.processAdded = added(processBefore, listenerCounts(process));
  log.appAdded = added(appBefore, listenerCounts(electron.app));
  log.ipcAdded = added(ipcBefore, listenerCounts(electron.ipcMain));
  return { failure, log };
}

interface LoadLog {
  seen: string[];
  timers: string[];
  spawned: string[];
  reads: string[];
  loaded: Set<string>;
  processAdded?: Keys;
  appAdded?: Keys;
  ipcAdded?: Keys;
}

const realTimers: Keyed = {
  setTimeout: globalThis.setTimeout,
  setInterval: globalThis.setInterval,
  setImmediate: globalThis.setImmediate,
};

function originalTimerOf(name: string): unknown {
  return realTimers[name];
}

function report(failure: string | null, log: LoadLog): void {
  const strayReads = log.reads.filter((target) => !log.loaded.has(target));
  checks.check("the entry's modules load under a stub electron", failure === null, failure ?? "");
  checks.check(
    "loading adds no listener to process",
    log.processAdded?.length === 0,
    String(log.processAdded),
  );
  checks.check("loading adds no listener to app", log.appAdded?.length === 0, String(log.appAdded));
  checks.check(
    "loading adds no listener to ipcMain",
    log.ipcAdded?.length === 0,
    String(log.ipcAdded),
  );
  checks.check("loading starts no timer", log.timers.length === 0, log.timers.join(","));
  checks.check("loading touches no electron member", log.seen.length === 0, log.seen.join(","));
  checks.check(
    "loading never calls requestSingleInstanceLock, setName or setPath",
    !log.seen.some((use) => /requestSingleInstanceLock|setName|setPath/.test(use)),
  );
  checks.check(
    "loading reads no file but the modules it loads",
    strayReads.length === 0,
    strayReads.join(","),
  );
  checks.check("loading starts no child process", log.spawned.length === 0, log.spawned.join(","));
}

function main(): number {
  if (!existsSync(ENTRY)) {
    console.error(`main_import_clean: ${ENTRY} is missing; run npm run build first`);
    return 2;
  }
  const source = readFileSync(ENTRY, "utf8");
  const modules = [...source.matchAll(OWN_MODULE)].map((own) => join(dirname(ENTRY), own[1]));
  checks.check("the entry starts the app once", [...source.matchAll(START)].length === 1);
  checks.check("the entry requires its modules", modules.length > 0);
  const { failure, log } = load(modules);
  report(failure, log);
  console.log(
    checks.failures === 0
      ? "main_import_clean: ok"
      : `main_import_clean: ${checks.failures} FAILED`,
  );
  return checks.failures === 0 ? 0 : 1;
}

process.exit(main());
