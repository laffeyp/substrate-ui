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

// The UI commit a build records. scripts/release.sh sets SUBSTRATE_UI_COMMIT from a clean tree; any
// other build records HEAD, marked "+dirty" when release.sh's clean-tree paths have uncommitted
// changes, so APP_BOOTED in a local build's trace names the code it was built from (sprint 354).
const UI_COMMIT = (() => {
  if (process.env.SUBSTRATE_UI_COMMIT) return process.env.SUBSTRATE_UI_COMMIT;
  const { spawnSync } = require("node:child_process");
  const head = spawnSync("git", ["-C", __dirname, "rev-parse", "HEAD"], { encoding: "utf8" });
  if (head.status !== 0) return "unrecorded";
  const st = spawnSync("git", ["-C", __dirname, "status", "--porcelain", "--", ".", ":!runs/packaged", ":!captures"], { encoding: "utf8" });
  if (st.status !== 0) return head.stdout.trim() + "+unknown";
  return head.stdout.trim() + (st.stdout.trim() ? "+dirty" : "");
})();

/** @type {import("electron-builder").Configuration} */
const KERNEL_SOURCE = (() => {
  try {
    return JSON.parse(require("node:fs").readFileSync(require("node:path").join(__dirname, "build", "python", "KERNEL_SOURCE"), "utf8"));
  } catch {
    return { commit: "unrecorded", version: "unrecorded", releasable: false };
  }
})();

// Sprint 488: one identity record per install (electron/identity.json), as VS Code's product.json
// gives Stable and Insiders theirs. SUBSTRATE_INSTALL names the record (`substrate`, the working
// install, by default; `next`, the test install, for `npm run pack:next`). The record's name goes
// into the packaged package.json too, where electron/main.ts reads which install it is.
const INSTALL = process.env.SUBSTRATE_INSTALL || "substrate";
const IDENTITY = require("./electron/identity.json")[INSTALL];
if (!IDENTITY) throw new Error(`SUBSTRATE_INSTALL=${INSTALL}: no such record in electron/identity.json`);

module.exports = {
  appId: IDENTITY.appId,
  productName: IDENTITY.productName,
  extraMetadata: { productName: IDENTITY.productName },
  copyright: "Copyright © 2026 Green Rose Systems, LLC",
  asar: true,

  // server.py opens its sibling .py files by name — Python's import
  // system needs them on disk, not inside asar. They go to
  // Contents/Resources/app.asar.unpacked/ (Sprint 088's bug: only
  // session_registry.py was listed; the others caused
  // ModuleNotFoundError at first launch; substrate_boundary.py joined
  // them when sprints 541-543 routed every kernel import through it).
  // The session registry itself now ships in the kernel wheel
  // (substrate.session_registry).
  asarUnpack: [
    "server.py",
    "session_errors.py",
    "language_child.py",
    "demo_topologies.py",
    "signals_gen.py",
    "substrate_boundary.py",
    "daemon/**",
    // Python's http server serves the reveal shell from disk via
    // `Path(__file__).parent / "web" / "dist"`. Inside asar the
    // files are compressed archive members Python can't stat.
    // asarUnpack pulls them to Contents/Resources/app.asar.unpacked/
    // so the server finds them where it expects.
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

  // The bundled Python runtime lands in Contents/Resources/python/.
  // scripts/fetch-python-runtime.sh materialises it under
  // build/python/ before this config runs.
  extraResources: [
    { from: "build/python", to: "python", filter: ["**/*"] },
  ],
  // F10: the runtime's Mach-O code (interpreter, libpython, extension modules), split out by
  // scripts/fetch-python-runtime.sh step 11. Resources/python keeps symlinks to these.
  extraFiles: [
    { from: "build/python-native", to: "Frameworks/python-native", filter: ["**/*"] },
  ],

  directories: {
    // The test install builds beside the working one, never over it.
    output: INSTALL === "substrate" ? "dist-electron" : `dist-electron-${INSTALL}`,
    buildResources: "build",
  },

  // Declare `substrate://` in the bundle's Info.plist. Electron's
  // `app.setAsDefaultProtocolClient` documentation: "On macOS, you can
  // only register protocols that have been added to your app's
  // info.plist, which cannot be modified at runtime." The runtime call
  // in electron/main.js is source-mode-only without this. Review
  // 2026-09-28 § F5.
  protocols: [
    // Each install its own scheme: two apps claiming one leave macOS to pick which opens a link.
    { name: `${IDENTITY.productName} deep-link`, schemes: [IDENTITY.scheme], role: "Editor" },
  ],

  // Every new signed build gets a CFBundleVersion strictly greater
  // than the last (Apple's monotonically-increasing build-string
  // requirement, per review 2026-09-28 § F10). Epoch seconds keeps it
  // unique across every rebuild without a manual bump.
  // CFBundleShortVersionString stays at 1.1.0 (product-visible
  // version); only the internal build number ticks.
  buildVersion: String(Math.floor(Date.now() / 1000)),

  mac: {
    category: "public.app-category.developer-tools",
    // Both installs run Contents/MacOS/Substrate, the path the gates launch (harness/shakeout/lib/electron.ts).
    executableName: IDENTITY.executableName,
    // F10 (review 2026-09-28): the app shipped Electron's default icon. Built from the canonical
    // mascot by scripts/make_icon.py; committed so a build does not need Pillow.
    icon: "build/icon.icns",
    target: [
      { target: "dmg", arch: ["arm64"] },
    ],
    // Apple's seven-bullet notarization requirements: hardened runtime
    // on, entitlements plist attached, secure timestamp (default), no
    // get-task-allow (enforced by the entitlements file itself).
    hardenedRuntime: true,
    gatekeeperAssess: false,
    entitlements: "build/entitlements.mac.plist",
    entitlementsInherit: "build/entitlements.mac.plist",
    // Team-name form. electron-builder strips the "Developer ID
    // Application: " prefix itself; passing the full common name
    // errors out (Sprint 088 trip-up).
    identity: "Green Rose Systems, LLC (ZVL8XB9XGU)",
    notarize: true,
    // Sprint 098: the build records the commits it was built from, in Info.plist, BEFORE
    // signing (a change to a signed bundle breaks its seal, Apple TN2206). scripts/release.sh
    // sets SUBSTRATE_UI_COMMIT; a build made outside it records HEAD (UI_COMMIT). Sprint 100: the
    // kernel fields come from build/python/KERNEL_SOURCE, which fetch-python-runtime.sh writes
    // for every build, so pack:dev records the kernel commit too.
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
