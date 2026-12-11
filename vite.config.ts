// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
import { defineConfig } from "vite";
import { resolve } from "path";

// Build config for substrate-ui. The one entry is web/reveal.html; output goes to web/dist/.
// React and ReactDOM are bundled from node_modules. The dev server on port 5173 forwards /api
// to the server at 127.0.0.1:8765.

export default defineConfig({
  root: "web",
  build: {
    target: "es2020",
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        reveal: resolve(__dirname, "web/reveal.html"),
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8765",
    },
  },
});
