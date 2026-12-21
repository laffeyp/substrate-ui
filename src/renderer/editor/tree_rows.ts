// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The files tree as rows: each folder's entries in the order the server lists them, with the
// entries of an open folder under it. No I/O.

export interface TreeEntry {
  name: string;
  kind: "dir" | "file" | "link";
  size: number;
  modified: number;
}

export type Listing = { entries: TreeEntry[] } | { error: string };

export interface Row {
  rel: string;
  name: string;
  kind: TreeEntry["kind"] | "error";
  depth: number;
  open: boolean;
}

export const foldersAbove = (rel: string): string[] =>
  rel
    .split("/")
    .slice(0, -1)
    .map((_, index, folders) => folders.slice(0, index + 1).join("/"));

export function listedRows(
  listings: Record<string, Listing>,
  open: Record<string, boolean>,
  folder = "",
  depth = 0,
): Row[] {
  const listing = listings[folder];
  if (!listing) return [];
  if ("error" in listing) {
    const name = `cannot list: ${listing.error}`;
    return [{ rel: folder, name, kind: "error", depth, open: false }];
  }
  return listing.entries
    .filter((entry) => entry.name !== ".git")
    .flatMap((entry) => {
      const rel = folder ? `${folder}/${entry.name}` : entry.name;
      const isOpen = entry.kind === "dir" && !!open[rel];
      const row: Row = { rel, name: entry.name, kind: entry.kind, depth, open: isOpen };
      return isOpen ? [row, ...listedRows(listings, open, rel, depth + 1)] : [row];
    });
}
