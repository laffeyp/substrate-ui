// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The test server's address comes from its handle, never from a module binding:
// flows/test_server.ts exports no BASE_URL, and a handle's `baseUrl` names the port its own
// start() bound.

import * as testServer from "./flows/test_server";

async function main(): Promise<void> {
  const failures: string[] = [];
  if ("BASE_URL" in testServer) {
    failures.push("flows/test_server.ts exports BASE_URL, which start() rebinds");
  }
  const server = new testServer.ServerHandle();
  try {
    await server.start();
    const address: unknown = Reflect.get(server, "baseUrl");
    const port = typeof address === "string" ? Number(new URL(address).port) : 0;
    if (!(port > 0)) {
      failures.push(`the handle's baseUrl after start() is ${String(address)}, not a bound port`);
    }
  } finally {
    await server.stop();
  }
  if (failures.length > 0) {
    failures.forEach((failure) => console.error(`test_server_address: FAIL ${failure}`));
    process.exit(1);
  }
  console.log("test_server_address: ok");
}

void main();
