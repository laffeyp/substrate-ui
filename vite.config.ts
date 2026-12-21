// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
import { defineConfig } from "vite";
import { resolve } from "path";

export default defineConfig({
  root: "src/renderer",
  build: {
    target: "es2020",
    outDir: resolve(__dirname, "web/dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        reveal: resolve(__dirname, "src/renderer/reveal.html"),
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
