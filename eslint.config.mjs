// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// ESLint flat config for src/, harness/ and scripts/. It holds:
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
// `rules-of-hooks` and `exhaustive-deps` are on for src/renderer/**. The type-aware rules read the
// TypeScript program through `parserOptions.projectService` (typescript-eslint.io/getting-started/typed-linting);
// the reports that stood on the day this landed are the baseline in eslint-suppressions.json.

import tsParser from "@typescript-eslint/parser";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

const webFiles = ["src/renderer/**/*.ts", "src/renderer/**/*.tsx"];
const harnessFiles = ["harness/**/*.ts", "scripts/**/*.ts"];
const electronFiles = ["src/{main,preload,window_host,service_host,shared}/**/*.ts"];
const checkedFiles = [...webFiles, ...harnessFiles, ...electronFiles];

import { readFileSync } from "node:fs";
const restrictedKindLiterals = [
  ...readFileSync(new URL("./src/renderer/vocabulary/envelope_kinds.gen.ts", import.meta.url), "utf8")
    .matchAll(/^\s+\w+: "([^"]+)",$/gm),
].map((m) => m[1].replace(/[.]/g, "\\."));

const envelopeKindBan = {
  selector: `Literal[value=/^(${restrictedKindLiterals.join("|")})$/]`,
  message: "Use EnvelopeKind.* instead of a raw envelope-kind string. See src/renderer/vocabulary/envelope_kinds.gen.ts.",
};
const callingInitialiser = ":matches(CallExpression, AwaitExpression, NewExpression[callee.name!=/^(Map|Set)$/])";
const initialiserMessage = "A top-level initialiser under src/main/ is a literal, a new Map or Set, or a function; the call goes into a function that startApplication calls.";
const nothingRunsAtImport = [
  {
    selector: "Program > ExpressionStatement[expression.callee.name!='startApplication']",
    message: "A module under src/main/ runs nothing when it loads; this statement goes into a function that startApplication calls.",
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
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({ ...config, files: checkedFiles })),
  {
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
      "max-len": [
        "error",
        {
          code: 100,
          ignoreUrls: true,
          ignoreStrings: true,
          ignoreTemplateLiterals: true,
          ignoreRegExpLiterals: true,
          ignorePattern: "eslint-disable|^\\s*//\\s*\\S+$",
        },
      ],
      complexity: ["error", 10],
    },
  },
  {
    files: ["**/*.gen.ts"],
    rules: { "max-len": "off" },
  },
  {
    files: webFiles,
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: [...webFiles, ...electronFiles],
    rules: {
      "no-restricted-syntax": ["error", envelopeKindBan],
    },
  },
  {
    files: ["src/main/**/*.ts"],
    ignores: ["src/main/**/__tests__/**"],
    rules: {
      "no-restricted-syntax": ["error", envelopeKindBan, ...nothingRunsAtImport],
    },
  },
  {
    files: webFiles,
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Reach the daemon through src/renderer/transport/daemon_requests.ts (daemonFetch) or SubstrateClient." },
        { name: "EventSource", message: "Open daemon streams through src/renderer/transport/daemon_requests.ts (daemonEvents) or SubstrateClient." },
      ],
    },
  },
  {
    ignores: ["node_modules/**", "web/dist/**", "_deprecated/**", "harness/fixtures/**", "harness/shakeout/.scratch/**", "harness/.scratch/**", "app/**"],
  },
];
