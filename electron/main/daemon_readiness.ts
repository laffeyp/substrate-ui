// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as http from "node:http";

// Sprint 079: --port 0 asks server.py to bind an ephemeral port.
// The bound value comes back as the first stdout line matching
// /^substrate-ui port=(\d+)$/. main() waits up to READBACK_TIMEOUT_MS
// for that line before polling the health endpoint on the parsed port.
export const READBACK_TIMEOUT_MS = 5_000;
export const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;

export function waitForPortReadback(readPort: () => number | null, deadline: number) {
  return new Promise<number>((resolve, reject) => {
    const tick = () => {
      const port = readPort();
      if (port !== null) resolve(port);
      else if (Date.now() > deadline)
        reject(new Error("port readback timed out after " + READBACK_TIMEOUT_MS + "ms"));
      else setTimeout(tick, 50);
    };
    tick();
  });
}

export function pollHealth(port: number, deadline: number) {
  return new Promise<void>((resolve, reject) => {
    const attempt = () => {
      const request = http.get({ host: "127.0.0.1", port, path: "/", timeout: 500 }, (res) => {
        res.resume();
        if (res.statusCode === 200) resolve();
        else retry();
      });
      request.on("error", retry);
      request.on("timeout", () => {
        request.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() > deadline)
        reject(new Error("server health-check timed out after " + HEALTH_TIMEOUT_MS + "ms"));
      else setTimeout(attempt, HEALTH_POLL_MS);
    };
    attempt();
  });
}
