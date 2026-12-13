// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 089 — Mac packaging config, rebuilt from Apple's docs after
// Sprint 088's config produced a non-launchable .app.
//
// Design anchor:
//   process/planning/RESEARCH-2026-09-28-mac-packaging-from-apple-primary-sources-v2.md
//   process/sprints/sprint-089-mac-packaging-per-apple-rules.md
//
// Boundary of this config: it produces dist-electron/*.dmg on local
// disk. Hosting the .dmg is handed off; this config does not upload,
// does not publish, does not autoupdate. Notarization happens
// internally via the notarize block — Apple credentials come from
// APPLE_API_KEY / APPLE_API_KEY_ID / APPLE_API_ISSUER in the
// environment.
//
// Notary submission path (per Apple's customizing-the-notarization-
// workflow doc): the signed .app is zipped, submitted to notary,
// the ticket is stapled onto the .app, and then the .dmg is built
// around the stapled .app. electron-builder handles this whole
// sequence when `mac.notarize: true` is set.

const UI_COMMIT = (() => {
  if (process.env.SUBSTRATE_UI_COMMIT) return process.env.SUBSTRATE_UI_COMMIT;
  const { spawnSync } = require("node:child_process");
  const head = spawnSync("git", ["-C", __dirname, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (head.status !== 0) return "unrecorded";
  const st = spawnSync("git", ["-C", __dirname, "status", "--porcelain", "--", ".", ":!runs/packaged", ":!captures"], { encoding: "utf8" });
  if (st.status !== 0) return head.stdout.trim() + "+unknown";
  return head.stdout.trim() + (st.stdout.trim() ? "+dirty" : "");
})();

const KERNEL_SOURCE = (() => {
  try {
    return JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "build", "python", "KERNEL_SOURCE"), "utf8"));
  } catch {
    return { commit: "unrecorded", version: "unrecorded", releasable: false };
  }
})();

const INSTALL = process.env.SUBSTRATE_INSTALL || "substrate";
const IDENTITY = require("./electron/identity.json")[INSTALL];
if (!IDENTITY) throw new Error(`SUBSTRATE_INSTALL=${INSTALL}: no such record in electron/identity.json`);

module.exports = {
  appId: IDENTITY.appId,
  productName: IDENTITY.productName,
  extraMetadata: { productName: IDENTITY.productName },
  copyright: "Copyright © 2026 Green Rose Systems, LLC",
  asar: true,

  asarUnpack: [
    "server.py",
    "session_errors.py",
    "language_child.py",
    "demo_topologies.py",
    "signals_gen.py",
    "substrate_boundary.py",
    "daemon/**",
    "orchestration/**",
    "command_line/**",
    "web/dist/**",
  ],

  files: [
    "dist-main/**/*",
    "web/dist/**/*",
    "server.py",
    "session_errors.py",
    "language_child.py",
    "demo_topologies.py",
    "signals_gen.py",
    "substrate_boundary.py",
    "daemon/**",
    "orchestration/**",
    "command_line/**",
    "package.json",
    "electron/identity.json",
    "!**/node_modules/*/{CHANGELOG.md,README.md,README,readme.md,readme}",
    "!**/node_modules/*/{test,__tests__,tests,powered-test,example,examples}",
    "!**/node_modules/*.d.ts",
    "!**/node_modules/.bin",
    "!**/*.{iml,o,hprof,orig,pyc,pyo,rbc,swp,csproj,sln,xproj}",
    "!.editorconfig",
    "!**/._*",
    "!**/{.DS_Store,.git,.hg,.svn,CVS,RCS,SCCS,.gitignore,.gitattributes}",
    "!**/{__pycache__,thumbs.db,.flowconfig,.idea,.vs,.nyc_output}",
  ],

  extraResources: [
    { from: "build/python", to: "python", filter: ["**/*"] },
  ],
  extraFiles: [
    { from: "build/python-native", to: "Frameworks/python-native", filter: ["**/*"] },
  ],

  directories: {
    output: INSTALL === "substrate" ? "dist-electron" : `dist-electron-${INSTALL}`,
    buildResources: "build",
  },

  protocols: [
    { name: `${IDENTITY.productName} deep-link`, schemes: [IDENTITY.scheme], role: "Editor" },
  ],

  buildVersion: String(Math.floor(Date.now() / 1000)),

  mac: {
    category: "public.app-category.developer-tools",
    executableName: IDENTITY.executableName,
    icon: "build/icon.icns",
    target: [
      { target: "dmg", arch: ["arm64"] },
    ],
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    identity: "Green Rose Systems, LLC (ZVL8XB9XGU)",
    notarize: true,
    extendInfo: {
      SubstrateUICommit: UI_COMMIT,
      SubstrateKernelCommit: KERNEL_SOURCE.commit,
      SubstrateKernelVersion: KERNEL_SOURCE.version,
      SubstrateKernelReleasable: String(KERNEL_SOURCE.releasable),
    },
  },

  dmg: {
    title: "${productName} ${version}",
    iconSize: 96,
    window: { width: 540, height: 380 },
    contents: [
      { x: 140, y: 200, type: "file" },
      { x: 400, y: 200, type: "link", path: "/Applications" },
    ],
  },
};
