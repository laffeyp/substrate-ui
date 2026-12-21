// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The tag and payload the daemon's own answer implies for a request, which the service host has to
// report for the same one.

import { DiffReadBase, Signal } from "../../src/shared/signals.gen";
import type { Raw } from "./answers";

const firstValue = (query: URLSearchParams, name: string): string | undefined =>
  query.getAll(name).find((value) => value !== "");

function expectedListing(
  route: string,
  session: string,
  body: Record<string, unknown>,
  query: URLSearchParams,
): { name: Signal; payload: Record<string, unknown> } | null {
  const count = (field: string): number => (body[field] as unknown[]).length;
  if (route === "files")
    return {
      name: Signal.FILES_LISTED,
      payload: { session_id: session, entries: count("entries") },
    };
  if (route === "list")
    return {
      name: Signal.FILES_LISTED_ALL,
      payload: {
        session_id: session,
        files: count("files"),
        truncated: body.truncated,
        unreadable: body.unreadable,
      },
    };
  if (route !== "find") return null;
  const fuzzy = firstValue(query, "fuzzy") === "1";
  const length = Array.from(firstValue(query, "q") ?? "").length;
  return {
    name: Signal.FILES_FOUND,
    payload: {
      session_id: session,
      fuzzy,
      name_length: length,
      files: count("files"),
      folders: count("folders"),
      truncated: body.truncated,
      unreadable: body.unreadable,
    },
  };
}

function expectedDiff(
  session: string,
  body: Record<string, unknown>,
): { name: Signal; payload: Record<string, unknown> } {
  const hunks = body.hunks as unknown[] | undefined;
  if (hunks !== undefined)
    return {
      name: Signal.DIFF_READ,
      payload: {
        session_id: session,
        base: body.base,
        files: hunks.length > 0 ? 1 : 0,
        hunks: hunks.length,
      },
    };
  const repositories =
    body.base === DiffReadBase.REPOSITORIES
      ? { repositories: (body.repos as unknown[]).length }
      : {};
  return {
    name: Signal.DIFF_READ,
    payload: {
      session_id: session,
      base: body.base,
      files: (body.files as unknown[]).length,
      ...repositories,
    },
  };
}

const flagOn = (value: unknown): boolean => value === true || value === "1";

function sentObject(request: string | undefined): Record<string, unknown> {
  const parsed = request === undefined || request === "" ? null : (JSON.parse(request) as unknown);
  return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
}

function expectedSearch(
  route: string,
  session: string,
  body: Record<string, unknown>,
  query: URLSearchParams,
  request: string | undefined,
): { name: Signal; payload: Record<string, unknown> } {
  const sent = sentObject(request);
  if (route === "replace") {
    const scope =
      sent.index !== undefined && sent.index !== null ? "one" : sent.path ? "file" : "all";
    return {
      name: Signal.FILES_REPLACE_PREPARED,
      payload: {
        session_id: session,
        scope,
        files: (body.files as unknown[]).length,
        replaced: body.replaced,
      },
    };
  }
  const flag = (name: string): boolean =>
    request === undefined ? firstValue(query, name) === "1" : flagOn(sent[name]);
  const payload = {
    session_id: session,
    regex: flag("regex"),
    word: flag("word"),
    files: (body.files as unknown[]).length,
    lines: body.lines,
    matches: body.matches,
    truncated: body.truncated,
    buffers: body.buffers,
    unreadable: body.unreadable,
    names: (body.names as unknown[]).length,
  };
  return { name: Signal.FILES_SEARCHED, payload };
}

export function expectedReport(
  route: string,
  session: string,
  daemon: Raw,
  query: URLSearchParams,
  request?: string,
): { name: Signal; payload: Record<string, unknown> } | null {
  if (daemon.status !== 200) return null;
  const body = JSON.parse(daemon.body.toString("utf8")) as Record<string, unknown>;
  if (route === "search" || route === "replace")
    return expectedSearch(route, session, body, query, request);
  if (route === "files" || route === "list" || route === "find")
    return expectedListing(route, session, body, query);
  return expectedRead(route, session, body, query);
}

function expectedRead(
  route: string,
  session: string,
  body: Record<string, unknown>,
  query: URLSearchParams,
): { name: Signal; payload: Record<string, unknown> } {
  if (route === "diff") return expectedDiff(session, body);
  if (route === "file")
    return {
      name: Signal.FILE_READ,
      payload: {
        session_id: session,
        bytes: body.size,
        encoding:
          body.encoding === "utf-8-bom" ? "utf8_bom" : String(body.encoding).replace("-", ""),
      },
    };
  if (route === "lines")
    return {
      name: Signal.FILE_LINES_READ,
      payload: { session_id: session, from: body.from, count: (body.lines as unknown[]).length },
    };
  return {
    name: Signal.FILE_BYTES_READ,
    payload: {
      session_id: session,
      offset: Number(query.get("offset") ?? "0"),
      length: body.length,
    },
  };
}
