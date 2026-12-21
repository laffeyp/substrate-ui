const { existsSync, readdirSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

const entriesFolder = join(__dirname, "scripts", "checks", "baselines", "entries");
const entryFiles = existsSync(entriesFolder) ? readdirSync(entriesFolder) : [];
const entryNames = entryFiles.filter((name) => name.endsWith(".json")).sort();
const productImports = entryNames.reduce((listed, name) => {
  const changes = JSON.parse(readFileSync(join(entriesFolder, name), "utf-8")).product_imports ?? {};
  const removed = new Set(changes.remove ?? []);
  return [...listed.filter((product) => !removed.has(product)), ...(changes.add ?? [])];
}, require("./harness/library/product_imports.json"));
const listedProductPaths = `^(${productImports.map((path) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})$`;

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
      comment: "A module under src/renderer/controller/ is a collaborator the controller holds; it never imports the controller.",
      severity: "error",
      from: { path: "^src/renderer/controller/", pathNot: "^src/renderer/controller/(run_controller|index)\\.ts$|^src/renderer/controller/(binding|__tests__)/" },
      to: { path: "^src/renderer/controller/run_controller\\.ts$" },
    },
    {
      name: "editor-module-imports-component",
      comment: "A .ts module under src/renderer/app/editor/ or src/renderer/editor/ holds actions and state that components call; it never imports a .tsx component, which would close a cycle with the component that imports it.",
      severity: "error",
      from: { path: "^src/renderer/(app/)?editor/.*\\.ts$" },
      to: { path: "\\.tsx$" },
    },
    {
      name: "editor-cm-module-imports-outside",
      comment: "A module under src/renderer/editor/codemirror/ holds CodeMirror extensions the centre builds its buffers with; it imports only its own folder, src/renderer/editor/status_line_text.ts (the vim mode's type), src/renderer/views/line_diff.ts (the `Hunk` type), src/renderer/surface/appearance/look.ts, src/renderer/surface/viewer_settings.ts (the binding's type) and packages, never the editor's state or components.",
      severity: "error",
      from: { path: "^src/renderer/editor/codemirror/" },
      to: { path: "^src/renderer/", pathNot: "^src/renderer/editor/(codemirror/|status_line_text\\.ts$)|^src/renderer/surface/(appearance/look|viewer_settings)\\.ts$|^src/renderer/views/line_diff\\.ts$" },
    },
    {
      name: "harness-imports-listed-product-only",
      comment: "Harness code imports a product module (under src/) only when harness/library/product_imports.json names it; a new import is added to that list in the commit that adds it.",
      severity: "error",
      from: { path: "^harness/" },
      to: { path: "^src/", pathNot: listedProductPaths },
    },
    {
      name: "surface-only-controller",
      comment:
        "A module under src/renderer/surface/ reaches the controller and nothing above it; it never " +
        "imports src/renderer/window/, src/renderer/editor/ or src/renderer/views/.",
      severity: "error",
      from: { path: "^src/renderer/surface/" },
      to: { path: "^src/renderer/(window|editor|views)/" },
    },
    {
      name: "views-not-up",
      comment:
        "A module under src/renderer/views/ never imports src/renderer/window/ or src/renderer/editor/, which sit above it.",
      severity: "error",
      from: { path: "^src/renderer/views/" },
      to: { path: "^src/renderer/(window|editor)/" },
    },
    {
      name: "editor-not-window",
      comment: "A module under src/renderer/editor/ never imports src/renderer/window/, which sits above it.",
      severity: "error",
      from: { path: "^src/renderer/editor/" },
      to: { path: "^src/renderer/window/" },
    },
    {
      name: "input-imports-no-session",
      comment:
        "A module under src/renderer/controller/input/ never imports the session side: run_record/, " +
        "catalog/, binding/, projections/, run_controller.ts or index.ts; what it needs of them " +
        "it declares as a port that the controller implements.",
      severity: "error",
      from: { path: "^src/renderer/controller/input/" },
      to: {
        path: "^src/renderer/controller/(run_record|catalog|binding|projections)/|^src/renderer/controller/(run_controller|index)\\.ts$",
      },
    },
    {
      name: "controller-not-surface",
      comment:
        "A module under src/renderer/controller/ never imports src/renderer/window/, src/renderer/editor/, src/renderer/views/ or " +
        "src/renderer/surface/, which sit above it.",
      severity: "error",
      from: { path: "^src/renderer/controller/" },
      to: { path: "^src/renderer/(window|editor|views|surface)/" },
    },
    {
      name: "window-reads-controller-through-index",
      comment:
        "A module under src/renderer/window/, src/renderer/editor/, src/renderer/views/ or src/renderer/surface/ reads the controller " +
        "through src/renderer/controller/index.ts and no other module of it.",
      severity: "error",
      from: { path: "^src/renderer/((window|editor|views|surface)/|main\\.tsx$)" },
      to: { path: "^src/renderer/controller/", pathNot: "^src/renderer/controller/index\\.ts$" },
    },
    {
      name: "below-controller-imports-no-controller",
      comment:
        "A module under src/renderer/transport/, src/renderer/instrumentation/, src/renderer/vocabulary/, src/renderer/display_settings/ " +
        "or src/renderer/workspace/ sits below the controller; the one controller module it may import is " +
        "src/renderer/controller/record_view/record_types.ts.",
      severity: "error",
      from: { path: "^src/renderer/(transport|instrumentation|vocabulary|display_settings|workspace)/" },
      to: {
        path: "^src/renderer/(controller|window|editor|views|surface)/",
        pathNot: "^src/renderer/controller/record_view/record_types\\.ts$",
      },
    },
    {
      name: "main-trace-is-a-leaf",
      comment:
        "A module under src/main/trace/ records what the other owners tell it and imports " +
        "none of them.",
      severity: "error",
      from: { path: "^src/main/trace/" },
      to: {
        path: "^src/main/(hosts|ports|windows|channels|quit|deep_links|dialogs|backend_process|index)",
      },
    },
    {
      name: "main-only-root-wires",
      comment: "src/main/index.ts starts the app when it loads, so no module of src/main/ imports it.",
      severity: "error",
      from: { path: "^src/main/" },
      to: { path: "^src/main/index\\.ts$" },
    },
    {
      name: "main-and-hosts-not-window",
      comment:
        "Main, the preload script, the two hosts and what they share never import src/renderer/, the " +
        "page's own code. Their specs may.",
      severity: "error",
      from: {
        path: "^src/(main|preload|window_host|service_host|shared)/",
        pathNot: "/__tests__/",
      },
      to: { path: "^src/renderer/" },
    },
    {
      name: "main-no-host-internals",
      comment: "Main reaches a host by its entry path and its messages; it never imports a host's modules.",
      severity: "error",
      from: { path: "^src/main/" },
      to: { path: "^src/(window_host|service_host)/" },
    },
    {
      name: "menu-commands-is-a-leaf",
      comment:
        "src/shared/menu_commands.ts is the one list of menu words shared by main, the preload script and " +
        "the page, so it imports nothing.",
      severity: "error",
      from: { path: "^src/shared/menu_commands\\.ts$" },
      to: {},
    },
    {
      name: "preload-imports-electron-only",
      comment:
        "The sandboxed preload script reaches Electron's allowlist at run time; it imports the " +
        "menu words as a type and nothing else.",
      severity: "error",
      from: { path: "^src/preload/index\\.ts$" },
      to: { pathNot: "(^|/)node_modules/electron/|^src/shared/menu_commands\\.ts$" },
    },
    {
      name: "window-only-from-entry",
      comment:
        "Only src/renderer/main.tsx and modules under src/renderer/window/ import " +
        "src/renderer/window/, and only src/renderer/index.html loads src/renderer/main.tsx.",
      severity: "error",
      from: {
        path: "^src/renderer/(?!window/|main\\.tsx$)",
        pathNot: "^src/renderer/index\\.html$",
      },
      to: { path: "^src/renderer/(window/|main\\.tsx$)" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "^(harness/fixtures|harness/shakeout/\\.scratch|harness/\\.scratch|web/dist|dist-main)/" },
    tsConfig: { fileName: "tsconfig.json" },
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
