// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// How electron-builder packs the app for macOS, into dist-electron/ as an app and a disk image.
//
// It uploads, publishes and updates nothing. With `mac.notarize` it signs the app, has Apple
// notarize it, staples the ticket to it and then makes the disk image. The credentials for
// Apple come from APPLE_API_KEY, APPLE_API_KEY_ID and APPLE_API_ISSUER in the environment.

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
const IDENTITY = require("./src/main/identity.json")[INSTALL];
if (!IDENTITY) throw new Error(`SUBSTRATE_INSTALL=${INSTALL}: no such record in src/main/identity.json`);

module.exports = {
  appId: IDENTITY.appId,
  productName: IDENTITY.productName,
  extraMetadata: { productName: IDENTITY.productName },
  copyright: "Copyright © 2026 Green Rose Systems, LLC",
  asar: true,

  asarUnpack: [
    "server.py",
    "scripts/generate/demo_topologies.py",
    "signals_gen.py",
    "backend/**",
    "topologies/**",
    "command_line/**",
    "web/dist/**",
  ],

  files: [
    "dist-main/**/*",
    "web/dist/**/*",
    "server.py",
    "scripts/generate/demo_topologies.py",
    "signals_gen.py",
    "backend/**",
    "topologies/**",
    "command_line/**",
    "package.json",
    "src/main/identity.json",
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
