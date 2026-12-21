// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The listing group: each workspace built, its cases run, its refusals asked once.

import { join } from "node:path";
import { scratchDir } from "../library/scratch_folders";
import { capCases, listingCases, lowerCases, oddCases } from "./listing_cases";
import { capWorkspace, listingWorkspace, oddWorkspace, unlockListing } from "./listing_workspaces";
import type { ReadCase } from "./read_cases";
import { runReadCase } from "./read_checks";
import { caseReadRefusals } from "./read_refusals";
import { openWorld } from "./read_world";
import { timed } from "./report";
import { put, type Fixture } from "./workspaces";

const LISTING_REFUSALS: ReadonlyArray<readonly [string, string]> = [
  ["files", "files"],
  ["list", "files/list"],
  ["find", "files/find?q=a"],
];

async function listingWorld(
  daemonSocket: string,
  fixture: Fixture,
  cases: ReadCase[],
  refusals = false,
): Promise<void> {
  const opened = await openWorld(daemonSocket, fixture);
  for (const c of cases) await runReadCase(opened.world, c);
  if (refusals)
    await caseReadRefusals(opened.world, opened.real, opened.hostLink, LISTING_REFUSALS);
  opened.close();
}

export async function caseListings(daemonSocket: string): Promise<void> {
  const main = await timed("listing workspace built", () =>
    listingWorkspace(join(scratchDir("fsp-listing-"), "one")),
  );
  try {
    await listingWorld(daemonSocket, main, listingCases(), true);
  } finally {
    unlockListing(main);
  }
  await listingWorld(
    daemonSocket,
    oddWorkspace(join(scratchDir("fsp-listing-odd-"), "one")),
    oddCases(),
  );
  const exotic = join(scratchDir("fsp-listing-exotic-"), "ws");
  put(exotic, { "\ua7ce.txt": "x", "plain.txt": "x" });
  await listingWorld(daemonSocket, { ws: exotic, outside: exotic }, lowerCases());
  const cap = await timed("listing cap workspace built (50,000 files)", () =>
    capWorkspace(scratchDir("fsp-listing-cap-")),
  );
  await listingWorld(daemonSocket, cap, capCases());
}
