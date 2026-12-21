// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The service host's reports, written to main's trace. A report names a tag of the file service, a
// window and a payload; one whose tag or fields are not what the vocabulary says is dropped.

import {
  DiffReadBase,
  FileReadEncoding,
  FilesReplacePreparedScope,
  FileWrittenEncoding,
  FileWrittenWritten,
  Signal,
} from "../../shared/signals.gen";
import { traceEmit } from "../trace/trace";

type Fields = Record<string, unknown>;
type Write = (windowId: number, sessionId: string, fields: Fields) => void;

const WRITES = new Map<unknown, Write>([
  [Signal.FILES_WATCH_OPENED, writeWatchOpened],
  [Signal.FILES_WATCH_CLOSED, writeWatchClosed],
  [Signal.FILE_READ, writeFileRead],
  [Signal.FILE_LINES_READ, writeLinesRead],
  [Signal.FILE_BYTES_READ, writeBytesRead],
  [Signal.FILES_LISTED, writeFilesListed],
  [Signal.FILES_LISTED_ALL, writeFilesListedAll],
  [Signal.FILES_FOUND, writeFilesFound],
  [Signal.DIFF_READ, writeDiffRead],
  [Signal.FILES_SEARCHED, writeFilesSearched],
  [Signal.FILES_REPLACE_PREPARED, writeReplacePrepared],
  [Signal.FILE_WRITTEN, writeFileWritten],
]);

export function noteServiceReport(message: unknown) {
  const report = message as {
    type?: unknown;
    window?: unknown;
    name?: unknown;
    payload?: unknown;
  } | null;
  if (!report || report.type !== "trace" || typeof report.window !== "number") return;
  const fields = (report.payload ?? {}) as Fields;
  if (typeof fields.session_id !== "string") return;
  WRITES.get(report.name)?.(report.window, fields.session_id, fields);
}

const isFlag = (value: unknown): value is boolean => typeof value === "boolean";
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isFileReadEncoding = (value: unknown): value is FileReadEncoding =>
  Object.values<unknown>(FileReadEncoding).includes(value);
const isDiffReadBase = (value: unknown): value is DiffReadBase =>
  Object.values<unknown>(DiffReadBase).includes(value);
const isReplaceScope = (value: unknown): value is FilesReplacePreparedScope =>
  Object.values<unknown>(FilesReplacePreparedScope).includes(value);
const isFileWrittenWritten = (value: unknown): value is FileWrittenWritten =>
  Object.values<unknown>(FileWrittenWritten).includes(value);
const isFileWrittenEncoding = (value: unknown): value is FileWrittenEncoding =>
  Object.values<unknown>(FileWrittenEncoding).includes(value);

function writeWatchOpened(windowId: number, sessionId: string, fields: Fields) {
  const { files, truncated } = fields;
  if (typeof files === "number" && isFlag(truncated))
    traceEmit(Signal.FILES_WATCH_OPENED, { session_id: sessionId, files, truncated }, windowId);
}

function writeWatchClosed(windowId: number, sessionId: string, fields: Fields) {
  const { change_events } = fields;
  if (typeof change_events === "number")
    traceEmit(Signal.FILES_WATCH_CLOSED, { session_id: sessionId, change_events }, windowId);
}

function writeFileRead(windowId: number, sessionId: string, fields: Fields) {
  const { bytes, encoding } = fields;
  if (isCount(bytes) && isFileReadEncoding(encoding))
    traceEmit(Signal.FILE_READ, { session_id: sessionId, bytes, encoding }, windowId);
}

function writeLinesRead(windowId: number, sessionId: string, fields: Fields) {
  const { from, count } = fields;
  if (isCount(from) && isCount(count))
    traceEmit(Signal.FILE_LINES_READ, { session_id: sessionId, from, count }, windowId);
}

function writeBytesRead(windowId: number, sessionId: string, fields: Fields) {
  const { offset, length } = fields;
  if (isCount(offset) && isCount(length))
    traceEmit(Signal.FILE_BYTES_READ, { session_id: sessionId, offset, length }, windowId);
}

function writeFilesListed(windowId: number, sessionId: string, fields: Fields) {
  const { entries } = fields;
  if (isCount(entries))
    traceEmit(Signal.FILES_LISTED, { session_id: sessionId, entries }, windowId);
}

function writeFilesListedAll(windowId: number, sessionId: string, fields: Fields) {
  const { files, truncated, unreadable } = fields;
  if (isCount(files) && isFlag(truncated) && isCount(unreadable))
    traceEmit(
      Signal.FILES_LISTED_ALL,
      { session_id: sessionId, files, truncated, unreadable },
      windowId,
    );
}

function writeFilesFound(windowId: number, sessionId: string, fields: Fields) {
  const { fuzzy, name_length, files, folders, truncated, unreadable } = fields;
  if (
    !isFlag(fuzzy) ||
    !isFlag(truncated) ||
    !isCount(name_length) ||
    !isCount(files) ||
    !isCount(folders) ||
    !isCount(unreadable)
  )
    return;
  traceEmit(
    Signal.FILES_FOUND,
    { session_id: sessionId, fuzzy, name_length, files, folders, truncated, unreadable },
    windowId,
  );
}

function diffReadExtra(fields: Fields): { hunks?: number; repositories?: number } | null {
  const { hunks, repositories } = fields;
  if (hunks !== undefined && repositories !== undefined) return null;
  if (hunks !== undefined) return isCount(hunks) ? { hunks } : null;
  if (repositories !== undefined) return isCount(repositories) ? { repositories } : null;
  return {};
}

function writeDiffRead(windowId: number, sessionId: string, fields: Fields) {
  const { base, files } = fields;
  const extra = diffReadExtra(fields);
  if (isDiffReadBase(base) && isCount(files) && extra !== null)
    traceEmit(Signal.DIFF_READ, { session_id: sessionId, base, files, ...extra }, windowId);
}

const isSearchFlags = (fields: Fields): fields is Record<"regex" | "word" | "truncated", boolean> =>
  isFlag(fields.regex) && isFlag(fields.word) && isFlag(fields.truncated);
const isSearchCounts = (
  fields: Fields,
): fields is Record<"files" | "lines" | "matches" | "buffers" | "unreadable" | "names", number> =>
  isCount(fields.files) &&
  isCount(fields.lines) &&
  isCount(fields.matches) &&
  isCount(fields.buffers) &&
  isCount(fields.unreadable) &&
  isCount(fields.names);

function writeFilesSearched(windowId: number, sessionId: string, fields: Fields) {
  if (!isSearchFlags(fields) || !isSearchCounts(fields)) return;
  traceEmit(
    Signal.FILES_SEARCHED,
    {
      session_id: sessionId,
      regex: fields.regex,
      word: fields.word,
      files: fields.files,
      lines: fields.lines,
      matches: fields.matches,
      truncated: fields.truncated,
      buffers: fields.buffers,
      unreadable: fields.unreadable,
      names: fields.names,
    },
    windowId,
  );
}

function writeReplacePrepared(windowId: number, sessionId: string, fields: Fields) {
  const { scope, files, replaced } = fields;
  if (isReplaceScope(scope) && isCount(files) && isCount(replaced))
    traceEmit(
      Signal.FILES_REPLACE_PREPARED,
      { session_id: sessionId, scope, files, replaced },
      windowId,
    );
}

function writeFileWritten(windowId: number, sessionId: string, fields: Fields) {
  const { bytes, created, written, seq, encoding } = fields;
  if (
    !isCount(bytes) ||
    !isFlag(created) ||
    !isFileWrittenWritten(written) ||
    !isFileWrittenEncoding(encoding)
  )
    return;
  if (seq !== null && !isCount(seq)) return;
  traceEmit(
    Signal.FILE_WRITTEN,
    { session_id: sessionId, bytes, created, written, seq, encoding },
    windowId,
  );
}
