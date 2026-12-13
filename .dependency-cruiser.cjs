// dependency-cruiser 17.4.3 (pinned in package.json): the import graph of web/, electron/ and harness/ against rules.
// Docs: https://github.com/sverweij/dependency-cruiser/blob/v17.4.3/doc/rules-reference.md and
// .../doc/options-reference.md. Run as `npm run cycles` (`depcruise web electron harness --config --ignore-known`).
//
// `no-circular` (rules-reference, "circular": `to: { circular: true }`) fails a module that can reach itself
// through its imports. Cycles that exist today are in `.dependency-cruiser-known-violations.json` (written by
// `depcruise-baseline`, read by `--ignore-known`); the command fails on a cycle that is not in that file, whose
// entries name module paths and move with the code they name. The forbidden-edge rules hold a split file's
// layers: each names the import it forbids. `harness-imports-listed-product-only` holds the harness to the
// product modules named in harness/library/product_imports.json, which the config reads with `require`.
const { readdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

const entriesFolder = join(__dirname, "scripts", "baselines", "entries");
const entryNames = readdirSync(entriesFolder).filter((name) => name.endsWith(".json")).sort();
const productImports = entryNames.reduce((listed, name) => {
  const changes = JSON.parse(readFileSync(join(entriesFolder, name), "utf-8")).product_imports ?? {};
  const removed = new Set(changes.remove ?? []);
  return [...listed.filter((product) => !removed.has(product)), ...(changes.add ?? [])];
}, require("./harness/library/product_imports.json"));
const listedProductPaths = `^(${productImports.map((path) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment:
        "This module is part of a circular import. Break the cycle by moving what both sides need into a " +
        "third module that imports neither, or by passing the value in instead of importing it.",
      from: {},
      to: { circular: true },
    },
    {
      name: "controller-module-imports-controller",
      comment: "A module under web/controller/ is a collaborator the controller holds; it never imports the controller.",
      severity: "error",
      from: { path: "^web/controller/", pathNot: "^web/controller/(run_controller|index)\\.ts$|^web/controller/(binding|__tests__)/" },
      to: { path: "^web/controller/run_controller\\.ts$" },
    },
    {
      name: "editor-module-imports-component",
      comment: "A .ts module under web/app/editor/ or web/editor/ holds actions and state that components call; it never imports a .tsx component, which would close a cycle with the component that imports it.",
      severity: "error",
      from: { path: "^web/(app/)?editor/.*\\.ts$" },
      to: { path: "\\.tsx$" },
    },
    {
      name: "editor-cm-module-imports-outside",
      comment: "A module under web/editor/codemirror/ holds CodeMirror extensions the centre builds its buffers with; it imports only its own folder, web/editor/status_line_text.ts (the vim mode's type), web/views/line_diff.ts (the `Hunk` type), web/surface/appearance/look.ts, web/surface/viewer_settings.ts (the binding's type) and packages, never the editor's state or components.",
      severity: "error",
      from: { path: "^web/editor/codemirror/" },
      to: { path: "^web/", pathNot: "^web/editor/(codemirror/|status_line_text\\.ts$)|^web/surface/(appearance/look|viewer_settings)\\.ts$|^web/views/line_diff\\.ts$" },
    },
    {
      name: "harness-imports-listed-product-only",
      comment: "Harness code imports a product module (under web/ or electron/) only when harness/library/product_imports.json names it; a new import is added to that list in the commit that adds it.",
      severity: "error",
      from: { path: "^harness/" },
      to: { path: "^(web|electron)/", pathNot: listedProductPaths },
    },
    {
      name: "surface-only-controller",
      comment:
        "A module under web/surface/ reaches the controller and nothing above it; it never " +
        "imports web/window/, web/editor/ or web/views/.",
      severity: "error",
      from: { path: "^web/surface/" },
      to: { path: "^web/(window|editor|views)/" },
    },
    {
      name: "views-not-up",
      comment:
        "A module under web/views/ never imports web/window/ or web/editor/, which sit above it.",
      severity: "error",
      from: { path: "^web/views/" },
      to: { path: "^web/(window|editor)/" },
    },
    {
      name: "editor-not-window",
      comment: "A module under web/editor/ never imports web/window/, which sits above it.",
      severity: "error",
      from: { path: "^web/editor/" },
      to: { path: "^web/window/" },
    },
    {
      name: "input-imports-no-session",
      comment:
        "A module under web/controller/input/ never imports the session side: run_record/, " +
        "catalog/, binding/, projections/, run_controller.ts or index.ts; what it needs of them " +
        "it declares as a port that the controller implements.",
      severity: "error",
      from: { path: "^web/controller/input/" },
      to: {
        path: "^web/controller/(run_record|catalog|binding|projections)/|^web/controller/(run_controller|index)\\.ts$",
      },
    },
    {
      name: "controller-not-surface",
      comment:
        "A module under web/controller/ never imports web/window/, web/editor/, web/views/ or " +
        "web/surface/, which sit above it.",
      severity: "error",
      from: { path: "^web/controller/" },
      to: { path: "^web/(window|editor|views|surface)/" },
    },
    {
      name: "window-reads-controller-through-index",
      comment:
        "A module under web/window/, web/editor/, web/views/ or web/surface/ reads the controller " +
        "through web/controller/index.ts and no other module of it.",
      severity: "error",
      from: { path: "^web/(window|editor|views|surface)/" },
      to: { path: "^web/controller/", pathNot: "^web/controller/index\\.ts$" },
    },
    {
      name: "below-controller-imports-no-controller",
      comment:
        "A module under web/transport/, web/instrumentation/, web/vocabulary/, web/display_settings/ " +
        "or web/workspace/ sits below the controller; the one controller module it may import is " +
        "web/controller/record_view/record_types.ts.",
      severity: "error",
      from: { path: "^web/(transport|instrumentation|vocabulary|display_settings|workspace)/" },
      to: {
        path: "^web/(controller|window|editor|views|surface)/",
        pathNot: "^web/controller/record_view/record_types\\.ts$",
      },
    },
    {
      name: "main-trace-is-a-leaf",
      comment:
        "A module under electron/main/trace/ records what the other owners tell it and imports " +
        "none of them.",
      severity: "error",
      from: { path: "^electron/main/trace/" },
      to: {
        path: "^electron/main/(hosts|ports|windows|channels|quit|deep_links|dialogs|daemon_process|application)",
      },
    },
    {
      name: "main-only-root-wires",
      comment: "Only electron/main.ts and electron/main/application.ts import electron/main/application.ts.",
      severity: "error",
      from: { path: "^electron/main/", pathNot: "^electron/main/application\\.ts$" },
      to: { path: "^electron/main/application\\.ts$" },
    },
    {
      name: "main-no-host-internals",
      comment: "Main reaches a host by its entry path and its messages; it never imports a host's modules.",
      severity: "error",
      from: { path: "^electron/main/" },
      to: { path: "^electron/(window_host|service_host)/" },
    },
    {
      name: "window-only-from-entry",
      comment:
        "Only web/reveal.html and modules under web/window/ import web/window/; no other module " +
        "under web/ does.",
      severity: "error",
      from: { path: "^web/(?!window/)", pathNot: "^web/reveal\\.html$" },
      to: { path: "^web/window/" },
    },
  ],
  options: {
    // Edges into node_modules are kept in the graph but not followed: the cycle check is over this repository.
    doNotFollow: { path: "node_modules" },
    // harness/fixtures/ holds test inputs the gates read as given; web/dist and dist-main are build output.
    exclude: { path: "^(harness/fixtures|harness/shakeout/\\.scratch|harness/\\.scratch|web/dist|dist-main)/" }, // .scratch: files the gates write while running
    // Resolve imports the way the compiler does (moduleResolution Bundler in tsconfig.json; harness/ extends it).
    tsConfig: { fileName: "tsconfig.json" },
    // options-reference, tsPreCompilationDeps: false (the default) drops an import the compiler erases, such as
    // `import type`, so a cycle through one is not seen; true keeps it.
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
