// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A port of Node's worker_threads as the end a host's link speaks to, which names its events as a
// port of Electron does.

import type { MessagePort } from "node:worker_threads";
import type { HostPort } from "../../src/window_host/host_port";

export function hostEnd(port: MessagePort): HostPort {
  const end: HostPort = {
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message")
        port.on("message", (data: unknown) => {
          listener({ data });
        });
      else
        port.on("close", () => {
          listener();
        });
      return end;
    },
    postMessage: (message: unknown) => {
      port.postMessage(message);
    },
    start: () => {
      port.start();
    },
    close: () => {
      port.close();
    },
  };
  return end;
}
