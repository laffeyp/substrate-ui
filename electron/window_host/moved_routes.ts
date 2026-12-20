// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The routes the service host answers in the daemon's place, and how a request is matched to one.
//
// A request that matches no row is the daemon's. So is one whose path holds a percent escape, and
// one whose body was sent as bytes, because the link to the service host carries a body as a
// string.

import type { ReadRoute } from "../service_host/files";

export interface MovedRoute {
  name: string;
  path: RegExp;
}
export const MOVED_STREAMS: readonly MovedRoute[] = [
  { name: "files watch", path: /^\/api\/session\/([^/]+)\/files\/watch$/ },
];

export interface MovedRequest extends MovedRoute {
  route: ReadRoute;
  get?: boolean;
  post?: boolean;
  put?: boolean;
}
export const MOVED_REQUESTS: readonly MovedRequest[] = [
  {
    name: "file read",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/file$/,
    route: "file",
  },
  {
    name: "lines read",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/lines$/,
    route: "lines",
  },
  {
    name: "bytes read",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/bytes$/,
    route: "bytes",
  },
  {
    name: "folder listing",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/files$/,
    route: "files",
  },
  {
    name: "file list",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/files\/list$/,
    route: "list",
  },
  {
    name: "name find",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/files\/find$/,
    route: "find",
  },
  {
    name: "workspace diff",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/diff$/,
    route: "diff",
  },
  {
    name: "workspace search",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/search$/,
    route: "search",
    post: true,
  },
  {
    name: "workspace replace",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/search\/replace$/,
    route: "replace",
    get: false,
    post: true,
  },
  {
    name: "file write",
    path: /^\/api\/session\/([A-Za-z0-9_][A-Za-z0-9_.-]*)\/file$/,
    route: "write",
    get: false,
    put: true,
  },
];

export function movedRequest(
  method: string | undefined,
  target: string,
  body?: string | Uint8Array,
): { route: ReadRoute; session: string; query: string; body?: string } | null {
  const verb = method ?? "GET";
  const url = verb === "GET" || verb === "POST" || verb === "PUT" ? plainTarget(target) : null;
  const found = url === null ? null : movedRow(url.pathname, verb);
  if (url === null || found === null) return null;
  const query = url.search.startsWith("?") ? url.search.slice(1) : "";
  return verb === "GET"
    ? { route: found.moved.route, session: found.session, query }
    : movedWithBody(found.moved, found.session, query, body);
}

function movedRow(pathname: string, verb: string): { moved: MovedRequest; session: string } | null {
  for (const moved of MOVED_REQUESTS) {
    const match = moved.path.exec(pathname);
    if (match && takesVerb(moved, verb)) return { moved, session: match[1] };
  }
  return null;
}

function takesVerb(moved: MovedRequest, verb: string): boolean {
  if (verb === "GET") return moved.get !== false;
  return verb === "POST" ? moved.post === true : moved.put === true;
}

function plainTarget(target: string): URL | null {
  try {
    const url = new URL(target, "http://daemon.invalid");
    return url.pathname.includes("%") ? null : url;
  } catch {
    return null;
  }
}

function movedWithBody(
  moved: MovedRequest,
  session: string,
  query: string,
  body: string | Uint8Array | undefined,
): { route: ReadRoute; session: string; query: string; body: string } | null {
  if (body !== undefined && typeof body !== "string") return null;
  return { route: moved.route, session, query, body: body ?? "" };
}

export function movedStreamSession(path: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(path, "http://daemon.invalid").pathname;
  } catch {
    return null;
  }
  for (const route of MOVED_STREAMS) {
    const match = route.path.exec(pathname);
    if (match) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return null;
      }
    }
  }
  return null;
}
