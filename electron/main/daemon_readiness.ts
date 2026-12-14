// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Waits for the backend port and health response within their deadlines.
// An early daemon exit stops either probe and carries the daemon's failure reason.

import * as http from "node:http";
import { setTimeout as delay } from "node:timers/promises";

export const READBACK_TIMEOUT_MS = 5_000;
export const HEALTH_TIMEOUT_MS = 15_000;
const HEALTH_POLL_MS = 200;

async function pollReadiness<Result>(
  probe: () => Result | null | Promise<Result | null>,
  deadline: number,
  interval: number,
  timeoutMessage: string,
  startupFailure: AbortSignal,
): Promise<Result> {
  try {
    while (true) {
      startupFailure.throwIfAborted();
      const result = await probe();
      startupFailure.throwIfAborted();
      if (result !== null) return result;
      if (Date.now() > deadline) throw new Error(timeoutMessage);
      await delay(interval, undefined, { signal: startupFailure });
    }
  } catch (failure) {
    startupFailure.throwIfAborted();
    throw failure;
  }
}

export function waitForPortReadback(
  readPort: () => number | null,
  deadline: number,
  startupFailure: AbortSignal,
): Promise<number> {
  return pollReadiness(
    readPort,
    deadline,
    50,
    "port readback timed out after " + READBACK_TIMEOUT_MS + "ms",
    startupFailure,
  );
}

function probeHealth(port: number, startupFailure: AbortSignal): Promise<true | null> {
  return new Promise((resolve) => {
    const request = http.get(
      { host: "127.0.0.1", port, path: "/", timeout: 500, signal: startupFailure },
      (response) => {
        response.resume();
        resolve(response.statusCode === 200 ? true : null);
      },
    );
    request.on("error", () => resolve(null));
    request.on("timeout", () => {
      request.destroy();
      resolve(null);
    });
  });
}

export async function pollHealth(
  port: number,
  deadline: number,
  startupFailure: AbortSignal,
): Promise<void> {
  await pollReadiness(
    () => probeHealth(port, startupFailure),
    deadline,
    HEALTH_POLL_MS,
    "server health-check timed out after " + HEALTH_TIMEOUT_MS + "ms",
    startupFailure,
  );
}
