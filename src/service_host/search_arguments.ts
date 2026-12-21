// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a search or a replace asks for, read from its query or its JSON body as the daemon reads it.
//
// A form the host cannot show it reads as Python does is refused as `Unsupported`, and the daemon
// answers it: a field of a type Python would turn into text, a boolean where Python reads an int.

import { FilesReplacePreparedScope } from "../shared/signals.gen";
import { Unsupported, readJsonBody as readBody, type Lexeme } from "./daemon_forms";

export interface SearchArgs {
  q: string;
  regex: boolean;
  caseSensitive: boolean;
  word: boolean;
  include: string;
  exclude: string;
  buffers: ReadonlyMap<string, string>;
}

export interface ReplaceArgs extends SearchArgs {
  replacement: string;
  path: string | null;
  line: number | null;
  index: number | null;
  scope: FilesReplacePreparedScope;
}

const INTEGER_LEXEME = /^(?:0|-?[1-9]\d{0,14})$/;

function buffersOf(body: Record<string, unknown>): Map<string, string> {
  const raw = body.buffers;
  const out = new Map<string, string>();
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw))
    if (typeof value === "string") out.set(key, value);
  return out;
}

function argText(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return value ? "1" : "0";
  throw new Unsupported("a search field of a type the host does not read");
}

export function searchArgsFromQuery(query: ReadonlyMap<string, string>): SearchArgs {
  const flag = (name: string): boolean => query.get(name) === "1";
  return {
    q: query.get("q") ?? "",
    regex: flag("regex"),
    caseSensitive: flag("case"),
    word: flag("word"),
    include: query.get("include") ?? "",
    exclude: query.get("exclude") ?? "",
    buffers: new Map(),
  };
}

export function searchArgsFromBody(text: string): SearchArgs {
  const { body } = readBody(text);
  const field = (name: string): string => (name in body ? argText(body[name]) : "");
  return {
    q: field("q"),
    regex: field("regex") === "1",
    caseSensitive: field("case") === "1",
    word: field("word") === "1",
    include: field("include"),
    exclude: field("exclude"),
    buffers: buffersOf(body),
  };
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value;
  if (
    value === undefined ||
    value === null ||
    value === false ||
    value === 0 ||
    (Array.isArray(value) && value.length === 0)
  )
    return "";
  throw new Unsupported("a replace field of a type the host does not read");
}

function wholeOrNone(
  body: Record<string, unknown>,
  lexemes: readonly Lexeme[],
  name: string,
): number | null {
  const value = body[name];
  if (typeof value === "boolean") throw new Unsupported("a boolean where Python reads an int");
  if (typeof value !== "number") return null;
  const lexeme = lexemes.find((entry) => entry.holder === body && entry.key === name);
  return lexeme !== undefined && INTEGER_LEXEME.test(lexeme.source) ? value : null;
}

export function replaceArgsFromBody(text: string): ReplaceArgs {
  const { body, lexemes } = readBody(text);
  const path = textOf(body.path);
  const index = body.index;
  return {
    q: textOf(body.q),
    regex: body.regex === true,
    caseSensitive: body.case === true,
    word: body.word === true,
    include: textOf(body.include),
    exclude: textOf(body.exclude),
    buffers: buffersOf(body),
    replacement: textOf(body.replace),
    path: path === "" ? null : path,
    line: wholeOrNone(body, lexemes, "line"),
    index: wholeOrNone(body, lexemes, "index"),
    scope:
      index !== undefined && index !== null
        ? FilesReplacePreparedScope.ONE
        : path !== ""
          ? FilesReplacePreparedScope.FILE
          : FilesReplacePreparedScope.ALL,
  };
}
