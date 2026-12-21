// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The routes of a group asked of a session the daemon does not know and of a workspace that is
// gone: the daemon's 404 and its text through the window host, and no answer from the service host.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DaemonRequests } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import type { ServiceLink } from "../../src/window_host/service_link";
import { scratchDir } from "../library/scratch_folders";
import { answerHashOf, daemonGet, rawOf, sameAnswer } from "./answers";
import type { ReadWorld } from "./read_world";
import { row, checks } from "./report";
import { rawRead } from "./service_links";
import { session } from "./test_daemon";

export async function caseReadRefusals(
  world: ReadWorld,
  real: DaemonRequests,
  hostLink: ServiceLink,
  routes: ReadonlyArray<readonly [string, string]>,
): Promise<void> {
  const base = scratchDir("fsp-read-gone-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const cases = [
    ["a session the daemon does not know", "s_nope"],
    ["a workspace that is gone", sid],
  ] as const;
  for (const [what, id] of cases) {
    for (const [route, rest] of routes) {
      const target = `/api/session/${id}/${rest}`;
      const direct = await daemonGet(target);
      world.asked.length = 0;
      const routed = rawOf(
        await routedDaemon(
          {
            request: (spec) => {
              world.asked.push(spec.path);
              return real.request(spec);
            },
            openStream: real.openStream.bind(real),
          },
          hostLink,
        ).request({ path: target, method: "GET", deadlineMs: 30_000 }),
      );
      checks.check(
        `read, ${route} of ${what}: the daemon's 404 and its text, through the window host`,
        direct.status === 404 && sameAnswer(routed, direct),
        `${direct.status} ${direct.body.toString("utf8")}`,
      );
      row(route, `refusal: ${what}`, answerHashOf(direct), answerHashOf(routed));
    }
  }
  for (const [route, rest] of routes) {
    const raw = await rawRead(
      world.link,
      route,
      sid,
      gone,
      rest.includes("?") ? rest.slice(rest.indexOf("?") + 1) : "",
    );
    checks.check(
      `read, ${route} of a workspace that is gone: the service host refuses a root that is not a folder`,
      raw === null,
    );
  }
}
