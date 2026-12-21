// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { app } from "electron";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

export type Identity = {
  productName: string;
  appId: string;
  executableName: string;
  store: string;
  scheme: string;
};
export type InstallIdentity = { identity: Identity; storeEnvironment: Record<string, string> };

export const distMain = (): string => path.join(__dirname, "..");

export function nameInstall(): InstallIdentity {
  const identities = JSON.parse(
    fs.readFileSync(path.join(distMain(), "..", "src", "main", "identity.json"), "utf8"),
  ) as Record<string, Identity>;
  const identity =
    Object.values(identities).find((row) => row.productName === app.getName()) ??
    identities.substrate;
  app.setName(process.env.SUBSTRATE_HOME ? "Substrate Dev" : identity.productName);
  const storeEnvironment: Record<string, string> =
    process.env.SUBSTRATE_HOME || identity.store === ".substrate"
      ? {}
      : { SUBSTRATE_HOME: path.join(os.homedir(), identity.store) };
  return { identity, storeEnvironment };
}

export function keepStateUnderHome(): void {
  const home = process.env.SUBSTRATE_HOME;
  if (!home) return;
  let root = path.join(home, "electron");
  try {
    fs.mkdirSync(path.join(root, "profile"), { recursive: true });
  } catch (failure) {
    process.stderr.write(
      "[electron] SUBSTRATE_HOME unusable for app state: " + (failure as Error).message + "\n",
    );
    root = fs.mkdtempSync(path.join(os.tmpdir(), "substrate-electron-"));
    fs.mkdirSync(path.join(root, "profile"));
    app.on("will-quit", () => {
      try {
        fs.rmSync(root, { recursive: true, force: true });
      } catch {}
    });
  }
  app.setAppLogsPath(path.join(root, "logs"));
  if (!app.commandLine.hasSwitch("user-data-dir")) {
    app.setPath("userData", path.join(root, "profile"));
    app.setPath("sessionData", path.join(root, "profile"));
  }
}
