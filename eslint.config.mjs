// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// ESLint flat config. Sprint 062 — the reveal shell lives in TypeScript
// files (web/reveal.ts, web/app/**, web/vm/*); ESLint gives us:
//   1. `id-length` — no cryptic single-letter names outside a small
//      set of idiomatic exceptions (index, coordinate).
//   2. `no-restricted-syntax` — every raw envelope-kind string must
//      go through `EnvelopeKind.*`. The enum is the source of truth;
//      an off-enum literal fails lint.
//
// Kept narrow on purpose. Not turning on `@typescript-eslint/recommended`
// yet; that pulls in a wave of style rules that fight the existing
// codebase. This config lands two rules that catch real bugs.
//
// Sprint 611: typescript-eslint's `recommended-type-checked` and the React hooks plugin's
// `rules-of-hooks` and `exhaustive-deps` are on for web/**. The type-aware rules read the
// TypeScript program through `parserOptions.projectService` (typescript-eslint.io/getting-started/typed-linting);
// the reports that stood on the day this landed are the baseline in eslint-suppressions.json.

import tsParser from "@typescript-eslint/parser";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

const webFiles = ["web/**/*.ts", "web/**/*.tsx"];
// Sprint 612: the gates under harness/ take `id-length`, `complexity` and `recommended-type-checked`
// (a gate is code, and the observer is held to the bar of the observed). Not the hooks rules: harness/
// holds no React component (no .tsx, no import of react). Not the envelope-kind ban: no gate imports
// EnvelopeKind, and the gates compare against the raw wire strings (128 literal uses in 58 files).
const harnessFiles = ["harness/**/*.ts"];
// Sprint 711: electron/ (main, preload, menu, the invariant checker, the window host and the service host) takes the same
// rules as web/ and harness/: `id-length`, `complexity`, `recommended-type-checked` against electron/tsconfig.json, and
// the envelope-kind ban (no file in electron/ names a raw kind today, so it reports nothing there; a new one fails).
// Not the hooks rules: no component here.
const electronFiles = ["electron/**/*.ts"];
const checkedFiles = [...webFiles, ...harnessFiles, ...electronFiles];

// Sprint 096: the banned literals are every generated envelope kind, read from the generated
// file, so the list can no longer drift from the kernel (it used to be a third hand copy).
import { readFileSync } from "node:fs";
const restrictedKindLiterals = [
  ...readFileSync(new URL("./web/vm/envelope_kinds.gen.ts", import.meta.url), "utf8")
    .matchAll(/^\s+\w+: "([^"]+)",$/gm),
].map((m) => m[1].replace(/[.]/g, "\\."));

export default [
  // Sprint 611: the shared config is an array of config objects with no `files`; each is scoped to web/ and harness/.
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({ ...config, files: checkedFiles })),
  {
    // Sprint 330: the React areas (.tsx) are linted too; before, the glob read .ts only, so neither
    // rule had checked a component.
    files: checkedFiles,
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true }, projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { window: "readonly", document: "readonly", console: "readonly", performance: "readonly", setTimeout: "readonly", clearTimeout: "readonly", setInterval: "readonly", clearInterval: "readonly", requestAnimationFrame: "readonly", fetch: "readonly", URL: "readonly", URLSearchParams: "readonly", MutationObserver: "readonly", AbortController: "readonly", EventSource: "readonly", HTMLElement: "readonly", HTMLInputElement: "readonly", HTMLDivElement: "readonly", ParentNode: "readonly" },
    },
    rules: {
      "id-length": ["error", {
        min: 2,
        exceptions: ["_", "x", "y", "i", "j", "k", "n", "m", "s", "p", "e", "t", "r", "v", "c", "a", "b", "d", "f", "q", "l"],
        properties: "never",
      }],
      // Sprint 609: cyclomatic complexity at most 10, McCabe's limit (NIST SP 500-235 as quoted by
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
    // web/ only (sprint 611): the hooks rules.
    files: webFiles,
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Sprint 611: only the two fundamental hooks rules, not the plugin's `recommended` preset, which in
      // 7.x also turns on the React Compiler diagnostics (react.dev/reference/eslint-plugin-react-hooks).
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    // web/ and electron/ (sprints 096, 711): the envelope-kind ban.
    files: [...webFiles, ...electronFiles],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: `Literal[value=/^(${restrictedKindLiterals.join("|")})$/]`,
          message: "Use EnvelopeKind.* instead of a raw envelope-kind string. See web/vm/kinds.ts.",
        },
      ],
    },
  },
  {
    // Connection refactor stage 0: the window reaches the daemon through one door. Sprint 693: `fetch` and
    // `EventSource` are allowed only in web/vm/client.ts (`BrowserSubstrateClient`, `browserFetch`, `browserEvents`,
    // kept for vm_smoke and axis A, which run outside Electron); web/vm/daemon.ts calls those outside the Electron shell.
    // The window's CSP (`connect-src 'none'`) refuses them at run time.
    files: webFiles,
    ignores: ["web/vm/client.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        { name: "fetch", message: "Reach the daemon through web/vm/daemon.ts (daemonFetch) or SubstrateClient." },
        { name: "EventSource", message: "Open daemon streams through web/vm/daemon.ts (daemonEvents) or SubstrateClient." },
      ],
    },
  },
  {
    // harness/fixtures/ holds test inputs the gates read as given, not source (sprint 612).
    // harness/shakeout/.scratch/ holds the files the gates write while they run (the editor gates write .ts
    // files there); git ignores it, and a lint run during a gate run must not read them.
    ignores: ["node_modules/**", "web/dist/**", "_deprecated/**", "harness/fixtures/**", "harness/shakeout/.scratch/**", "app/**"],
  },
];
