// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the files tree reads from the server: each folder's entries when it is first asked for, the
// files and folders changed against the base, and all of it again when the watch says a file
// changed.

import * as React from "react";
import { foldersAbove, type Listing, type TreeEntry } from "./tree_rows";
import { daemonEvents, daemonFetch } from "../transport/daemon_requests";

interface Diff {
  files: { path: string; status: string }[];
  repos?: string[];
}

const NO_DIFF: Diff = { files: [], repos: [] };

async function listingOf(response: Response): Promise<Listing> {
  if (response.ok) return (await response.json()) as { entries: TreeEntry[] };
  const refused = (await response.json().catch(() => ({ error: "" }))) as { error?: string };
  return { error: `${response.status} ${refused.error ?? ""}`.trim() };
}

const changedFiles = (diff: Diff): Set<string> =>
  new Set(diff.files.filter((file) => file.status !== "D").map((file) => file.path));

function changedFolders(diff: Diff): Set<string> {
  const repositories = diff.repos ?? [""];
  const isInRepository = (folder: string) =>
    repositories.some(
      (repository) =>
        repository === "" || folder === repository || folder.startsWith(`${repository}/`),
    );
  return new Set(diff.files.flatMap((file) => foldersAbove(file.path)).filter(isInRepository));
}

export function useTreeListings(sessionId: string): {
  listings: Record<string, Listing>;
  changed: Set<string>;
  changedDirs: Set<string>;
  read: (folder: string) => void;
} {
  const sessionPath = `/api/session/${encodeURIComponent(sessionId)}`;
  const [listings, setListings] = React.useState<Record<string, Listing>>({});
  const [changed, setChanged] = React.useState<Set<string>>(new Set());
  const [changedDirs, setChangedDirs] = React.useState<Set<string>>(new Set());
  const asked = React.useRef(new Set<string>());

  const readListing = React.useCallback(
    (folder: string) => {
      void daemonFetch(`${sessionPath}/files?dir=${encodeURIComponent(folder)}`)
        .then(listingOf)
        .catch((error: unknown) => ({ error: String(error) }))
        .then((listing) => setListings((was) => ({ ...was, [folder]: listing })));
    },
    [sessionPath],
  );

  const read = React.useCallback(
    (folder: string) => {
      if (asked.current.has(folder)) return;
      asked.current.add(folder);
      readListing(folder);
    },
    [readListing],
  );

  const readDiff = React.useCallback(() => {
    void daemonFetch(`${sessionPath}/diff`)
      .then((response) => (response.ok ? (response.json() as Promise<Diff>) : NO_DIFF))
      .catch(() => NO_DIFF)
      .then((diff) => {
        setChanged(changedFiles(diff));
        setChangedDirs(changedFolders(diff));
      });
  }, [sessionPath]);

  React.useEffect(() => {
    read("");
    readDiff();
  }, [read, readDiff]);

  React.useEffect(() => {
    const changes = daemonEvents(`${sessionPath}/files/watch`);
    changes.onmessage = () => {
      for (const folder of Array.from(asked.current)) readListing(folder);
      readDiff();
    };
    return () => changes.close();
  }, [sessionPath, readListing, readDiff]);

  return { listings, changed, changedDirs, read };
}
