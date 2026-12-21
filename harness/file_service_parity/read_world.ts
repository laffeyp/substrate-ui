// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// One workspace with its session and its two answerers beside the daemon: the service host over a
// raw link, and the window host's routing, whose requests to the daemon are written down.

import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { DaemonRequests } from "../../src/window_host/requests";
import { routedDaemon } from "../../src/window_host/routed_daemon";
import { ServiceLink } from "../../src/window_host/service_link";
import { newService, rawLink, type Harness } from "./service_links";
import { session } from "./test_daemon";
import type { Fixture } from "./workspaces";
import { hostEnd } from "../library/host_ports";

export interface ReadWorld {
  fixture: Fixture;
  session: string;
  service: Harness;
  link: { port: NodePort; close(): void };
  asked: string[];
  routed: ReturnType<typeof routedDaemon>;
}

export const ROUTE_PATH =
  /\/api\/session\/[^/?]+\/(files\/list|files\/find|files|file|lines|bytes|diff|search\/replace|search)(\?|$)/;
const ROUTE_NAMES: Record<string, string> = {
  "files/list": "list",
  "files/find": "find",
  "search/replace": "replace",
};
export function routeOf(target: string): string {
  const named = ROUTE_PATH.exec(target)?.[1] ?? "";
  return ROUTE_NAMES[named] ?? named;
}

interface Opened {
  world: ReadWorld;
  real: DaemonRequests;
  hostLink: ServiceLink;
  close: () => void;
}

export async function openWorld(daemonSocket: string, fixture: Fixture): Promise<Opened> {
  const sid = await session(fixture.ws);
  const service = newService();
  const link = rawLink(service.service, 1);
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  service.service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const counting = {
    request: (spec: Parameters<DaemonRequests["request"]>[0]) => {
      asked.push(spec.path);
      return real.request(spec);
    },
    openStream: real.openStream.bind(real),
  };
  const world: ReadWorld = {
    fixture,
    session: sid,
    service,
    link,
    asked,
    routed: routedDaemon(counting, hostLink),
  };
  return {
    world,
    real,
    hostLink,
    close: () => {
      link.close();
      channel.port1.close();
      real.destroy();
    },
  };
}
