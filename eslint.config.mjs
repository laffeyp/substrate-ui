// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// ESLint flat config for web/, harness/ and electron/. It holds:
//   1. `id-length` — no short names except `_`.
//   2. `max-len` — no line over 100 columns (URLs and strings excepted).
//   3. `complexity` — cyclomatic complexity at most 10.
//   4. `no-restricted-syntax` — every raw envelope-kind string must
//      go through `EnvelopeKind.*`. The enum is the source of truth;
//      an off-enum literal fails lint.
//
// The `@typescript-eslint/recommended` style preset is not on: it pulls in a
// wave of style rules that fight the existing codebase.
//
// typescript-eslint's `recommended-type-checked` and the React hooks plugin's
// `rules-of-hooks` and `exhaustive-deps` are on for web/**. The type-aware rules read the
// TypeScript program through `parserOptions.projectService` (typescript-eslint.io/getting-started/typed-linting);
// the reports that stood on the day this landed are the baseline in eslint-suppressions.json.

import tsParser from "@typescript-eslint/parser";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

const webFiles = ["web/**/*.ts", "web/**/*.tsx"];
// The gates under harness/ take `id-length`, `complexity` and `recommended-type-checked`
// (a gate is code, and the observer is held to the bar of the observed). Not the hooks rules: harness/
// holds no React component (no .tsx, no import of react). Not the envelope-kind ban: no gate imports
// EnvelopeKind, and the gates compare against the raw wire strings (128 literal uses in 58 files).
const harnessFiles = ["harness/**/*.ts", "scripts/**/*.ts"];
// electron/ (main, preload, menu, the invariant checker, the window host and the service host) takes the same
// rules as web/ and harness/: `id-length`, `complexity`, `recommended-type-checked` against electron/tsconfig.json, and
// the envelope-kind ban (no file in electron/ names a raw kind today, so it reports nothing there; a new one fails).
// Not the hooks rules: no component here.
const electronFiles = ["electron/**/*.ts"];
const checkedFiles = [...webFiles, ...harnessFiles, ...electronFiles];

// The banned literals are every generated envelope kind, read from the generated
// file, so the list can no longer drift from the kernel (it used to be a third hand copy).
import { readFileSync } from "node:fs";
const restrictedKindLiterals = [
  ...readFileSync(new URL("./web/vocabulary/envelope_kinds.gen.ts", import.meta.url), "utf8")
    .matchAll(/^\s+\w+: "([^"]+)",$/gm),
].map((m) => m[1].replace(/[.]/g, "\\."));

const envelopeKindBan = {
  selector: `Literal[value=/^(${restrictedKindLiterals.join("|")})$/]`,
  message: "Use EnvelopeKind.* instead of a raw envelope-kind string. See web/vocabulary/envelope_kinds.gen.ts.",
};
const callingInitialiser = ":matches(CallExpression, AwaitExpression, NewExpression[callee.name!=/^(Map|Set)$/])";
const initialiserMessage = "A top-level initialiser under electron/main/ is a literal, a new Map or Set, or a function; the call goes into a function that startApplication calls.";
const nothingRunsAtImport = [
  {
    selector: "Program > ExpressionStatement",
    message: "A module under electron/main/ runs nothing when it loads; this statement goes into a function that startApplication calls.",
  },
  {
    selector: `Program > VariableDeclaration > VariableDeclarator > ${callingInitialiser}`,
    message: initialiserMessage,
  },
  {
    selector: `Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > ${callingInitialiser}`,
    message: initialiserMessage,
  },
];

export default [
  // The shared config is an array of config objects with no `files`; each is scoped to the checked files.
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({ ...config, files: checkedFiles })),
  {
    // The React areas (.tsx) are linted as well as the .ts files.
    files: checkedFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true }, projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { window: "readonly", document: "readonly", console: "readonly", performance: "readonly", setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly", clearInterval: "readonly", requestAnimationFrame: "readonly", fetch: "readonly", URL: "readonly", URLSearchParams: "readonly", MutationObserver: "readonly", AbortController: "readonly", EventSource: "readonly", HTMLElement: "readonly", HTMLInputElement: "readonly", HTMLDivElement: "readonly", ParentNode: "readonly" },
    },
    rules: {
      "id-length": ["error", {
        min: 2,
        exceptions: ["_"],
        properties: "never",
      }],
      // Prettier wraps the code and substrate's scripts/wrap_comments.py the comments, both at commit.
      // A string is data and keeps its length; a directive and its reason stay on one line.
      "max-len": [
        "error",
        {
          code: 100,
          ignoreUrls: true,
          ignoreStrings: true,
          ignoreTemplateLiterals: true,
          ignoreRegExpLiterals: true,
          // A comment of one word (a long path) has nowhere to break.
          ignorePattern: "eslint-disable|^\\s*//\\s*\\S+$",
        },
      ],
      // Cyclomatic complexity at most 10, McCabe's limit (NIST SP 500-235 as quoted by
      // the plan's source document; ESLint's own default is 20). The functions over 10 on the day
      // this landed are the baseline, held in eslint-suppressions.json (written by
      // `eslint web/ --suppress-rule complexity`): ESLint matches them by file path and rule,
      // so a new function over 10, or a new violation in a file whose suppressed count is used up,
      // fails `npm run lint`. A fixed function leaves an unused suppression, which also fails
      // lint until `eslint web/ --prune-suppressions` removes it.
      complexity: ["error", 10],
    },
  },
  {
    // Written by a script, and left unformatted (.prettierignore).
    files: ["**/*.gen.ts"],
    rules: { "max-len": "off" },
  },
  {
    // web/ only: the hooks rules.
    files: webFiles,
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Only the two fundamental hooks rules, not the plugin's `recommended` preset, which in
      // 7.x also turns on the React Compiler diagnostics (react.dev/reference/eslint-plugin-react-hooks).
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    // web/ and electron/: the envelope-kind ban.
    files: [...webFiles, ...electronFiles],
    rules: {
      "no-restricted-syntax": ["error", envelopeKindBan],
    },
  },
  {
    files: ["electron/main/**/*.ts"],
    ignores: ["electron/main/**/__tests__/**"],
    rules: {
      "no-restricted-syntax": ["error", envelopeKindBan, ...nothingRunsAtImport],
    },
  },
  {
    // The window reaches the daemon through one door. `fetch` and `EventSource` are named nowhere under web/.
    // The window's CSP (`connect-src 'none'`) refuses them at run time.
    files: webFiles,
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Reach the daemon through web/transport/daemon_requests.ts (daemonFetch) or SubstrateClient." },
        { name: "EventSource", message: "Open daemon streams through web/transport/daemon_requests.ts (daemonEvents) or SubstrateClient." },
      ],
    },
  },
  {
    // harness/fixtures/ holds test inputs the gates read as given, not source.
    // harness/shakeout/.scratch/ holds the files the gates write while they run (the editor gates write .ts
    // files there); git ignores it, and a lint run during a gate run must not read them.
    ignores: ["node_modules/**", "web/dist/**", "_deprecated/**", "harness/fixtures/**", "harness/shakeout/.scratch/**", "harness/.scratch/**", "app/**"],
  },
];
