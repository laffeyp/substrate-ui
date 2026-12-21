// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The file list of a folder attached to a message: read from the service host's files/list when the
// message is sent, and put in the attachment as its text, as a line range carries its selection.

import type { SubstrateClient } from "../../transport/substrate_client";

export const FOLDER_LIST_MAX = 200;
const LISTING_DEADLINE_MS = 8_000;
const WORKSPACE = ".";

interface FolderAttachment {
  kind: string;
  ref: string;
  text?: string;
}

interface Listed {
  files: string[];
  truncated: boolean;
}

const withCommas = (count: number): string => String(count).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const filesOf = (count: number): string => `${withCommas(count)} file${count === 1 ? "" : "s"}`;

function folderOf(ref: string): string {
  const named = ref.replace(/^(\.\/)+/, "").replace(/\/+$/, "");
  return named === "" ? WORKSPACE : named;
}

function isPaths(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((path) => typeof path === "string");
}

const under = (files: string[], folder: string): string[] =>
  files.filter((path) => path.startsWith(`${folder}/`));

async function listed(
  client: SubstrateClient,
  sessionId: string,
  folder: string,
): Promise<Listed | null> {
  const query = folder === WORKSPACE ? "" : `?dir=${encodeURIComponent(folder)}`;
  try {
    const result = await client.fetchJson<{ files?: unknown; truncated?: unknown } | null>(
      `/api/session/${encodeURIComponent(sessionId)}/files/list${query}`,
      { timeoutMs: LISTING_DEADLINE_MS },
    );
    if (!result.ok || !isPaths(result.data?.files)) return null;
    const files = folder === WORKSPACE ? result.data.files : under(result.data.files, folder);
    return { files, truncated: result.data.truncated === true };
  } catch {
    return null;
  }
}

function listingText(folder: string, found: Listed): string {
  const shown = found.files.slice(0, FOLDER_LIST_MAX);
  const stopped = found.truncated ? ", the walk stopped there" : "";
  const rest = found.files.length - shown.length;
  return [
    `(${folder}/, ${filesOf(found.files.length)}${stopped})`,
    ...shown,
    ...(rest > 0 ? [`(and ${filesOf(rest)} more)`] : []),
  ].join("\n");
}

export function withFolderListings<T extends FolderAttachment>(
  client: SubstrateClient,
  sessionId: string,
  attachments: readonly T[],
): Promise<T[]> {
  return Promise.all(
    attachments.map(async (attachment) => {
      if (attachment.kind !== "folder") return attachment;
      const folder = folderOf(attachment.ref);
      const found = await listed(client, sessionId, folder);
      return found === null ? attachment : { ...attachment, text: listingText(folder, found) };
    }),
  );
}
