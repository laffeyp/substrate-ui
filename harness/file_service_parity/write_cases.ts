// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The saves of the write group, `PUT /file`: every encoding, base, path and body, and who answers
// each.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { join } from "node:path";

export interface WriteCase {
  name: string;
  rel: string;
  body: WriteBody;
  kind: "serves" | "refuses" | "delegates";
  created?: boolean;
  encoding?: string;
  query?: string;
}
type WriteBody = string | object;

const hashOfFile = (ws: string, rel: string): string =>
  createHash("sha256")
    .update(fs.readFileSync(join(ws, rel)))
    .digest("hex");
export const asText = (body: unknown): string =>
  typeof body === "string" ? body : JSON.stringify(body);
export const bodyFor = (c: WriteCase, ws: string): unknown =>
  typeof c.body === "function" ? (c.body as (dir: string) => unknown)(ws) : c.body;
export const served = (
  name: string,
  rel: string,
  body: WriteCase["body"],
  created: boolean,
  encoding = "utf8",
  query?: string,
): WriteCase => ({ name, rel, body, kind: "serves", created, encoding, query });
const refused = (
  name: string,
  rel: string,
  body: WriteCase["body"],
  query?: string,
): WriteCase => ({ name, rel, body, kind: "refuses", query });
const delegated = (name: string, rel: string, body: WriteCase["body"]): WriteCase => ({
  name,
  rel,
  body,
  kind: "delegates",
});
const hashed =
  (rel: string, body: Record<string, unknown>) =>
  (ws: string): unknown => ({ ...body, base_sha256: hashOfFile(ws, rel) });

export function writeCases(): WriteCase[] {
  const bytesOf =
    (rel: string) =>
    (ws: string): unknown => ({
      text: fs.readFileSync(join(ws, rel)).toString("latin1"),
      encoding: "latin-1",
      base_sha256: hashOfFile(ws, rel),
    });
  return [
    served(
      "overwrite with the hash it was read at",
      "README.md",
      hashed("README.md", { text: "# Changed\n" }),
      false,
    ),
    served("overwrite with no base", "src/app.py", { text: "def main():\n    return 3\n" }, false),
    served("a null base is no base", "src/app.py", { text: "x\n", base_sha256: null }, false),
    served("a new file", "src/new.py", { text: "x = 1\n" }, true),
    served("a new file in a nested folder", "src/deep/nested/new.txt", { text: "n\n" }, true),
    served(
      "a base on a new file is not read",
      "src/ignored_base.txt",
      { text: "n\n", base_sha256: "0".repeat(64) },
      true,
    ),
    served("empty text over a file", "README.md", { text: "" }, false),
    served("empty text over an empty file", "empty.txt", { text: "" }, false),
    served("overwrite an executable", "exec.sh", { text: "#!/bin/sh\necho saved\n" }, false),
    served(
      "text with NUL, CRLF, a tab, U+2028, astral and non-Latin characters",
      "src/shapes.txt",
      { text: "a\u0000b\r\n\ttab é 日本 😀   end" },
      true,
    ),
    served("no final newline", "nonl.txt", { text: "still none" }, false),
    served(
      "CRLF kept as the text has it",
      "crlf.txt",
      hashed("crlf.txt", { text: "x\r\ny\r\n" }),
      false,
    ),
    served("view send", "src/app.py", { text: "v\n", view: "send" }, false),
    served("view empty is editor", "src/app.py", { text: "v2\n", view: "" }, false),
    served("view null is editor", "src/app.py", { text: "v3\n", view: null }, false),
    served(
      "utf-8-bom, a new file",
      "src/bom_new.txt",
      { text: "é", encoding: "utf-8-bom" },
      true,
      "utf8_bom",
    ),
    served(
      "utf-8-bom over a file with a mark",
      "bom.txt",
      hashed("bom.txt", { text: "again é\n", encoding: "utf-8-bom" }),
      false,
      "utf8_bom",
    ),
    served(
      "utf-8-bom over a file with no mark",
      "README.md",
      { text: "marked\n", encoding: "utf-8-bom" },
      false,
      "utf8_bom",
    ),
    served(
      "utf-8 over a file with a mark: the mark is a character of the old text",
      "bom.txt",
      { text: "plain\n" },
      false,
    ),
    served(
      "utf-16, a new file is little-endian with its mark",
      "src/wide.txt",
      { text: "hi 😀", encoding: "utf-16" },
      true,
      "utf16",
    ),
    served(
      "utf-16 over a big-endian file keeps its order",
      "be16.txt",
      hashed("be16.txt", { text: "new be\n", encoding: "utf-16" }),
      false,
      "utf16",
    ),
    served(
      "utf-16 over a little-endian file",
      "le16.txt",
      hashed("le16.txt", { text: "new le\n", encoding: "utf-16" }),
      false,
      "utf16",
    ),
    served(
      "utf-16 over a file with no mark reads it little-endian",
      "nomark16.txt",
      { text: "marked now\n", encoding: "utf-16" },
      false,
      "utf16",
    ),
    served(
      "utf-16 over a UTF-8 file of even length: read as UTF-16 it is other text",
      "even.txt",
      { text: "wide\n", encoding: "utf-16" },
      false,
      "utf16",
    ),
    served(
      "latin-1, a new file",
      "src/latin_new.txt",
      { text: "abc é", encoding: "latin-1" },
      true,
      "latin1",
    ),
    served(
      "latin-1 over a Latin-1 file",
      "latin.txt",
      hashed("latin.txt", { text: "café!\n", encoding: "latin-1" }),
      false,
      "latin1",
    ),
    served(
      "latin-1 writes a binary file back byte for byte",
      "data/pic.bin",
      bytesOf("data/pic.bin"),
      false,
      "bytes",
    ),
    served("latin-1 over a file with a NUL byte", "nul.bin", bytesOf("nul.bin"), false, "bytes"),
    served(
      "latin-1, a new file holding NUL",
      "src/new_nul.bin",
      { text: "a\u0000b", encoding: "latin-1" },
      true,
      "bytes",
    ),
    served(
      "a path with a dot segment",
      "./README.md",
      { text: "dot\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("./README.md")}`,
    ),
    served(
      "a path with a double slash",
      "src//app.py",
      { text: "slash\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("src//app.py")}`,
    ),
    served(
      "a path with a dot-dot segment",
      "src/../README.md",
      { text: "dotdot\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("src/../README.md")}`,
    ),
    served(
      "a path with a trailing slash",
      "README.md/",
      { text: "trail\n" },
      false,
      "utf8",
      `path=${encodeURIComponent("README.md/")}`,
    ),
    served("a link to a file writes the file", "link_file", { text: "through the link\n" }, false),
    served(
      "a link that points at nothing writes where it points",
      "link_dangling",
      { text: "dangling\n" },
      true,
    ),
    served("a path through a link to a folder", "link_dir/app.py", { text: "via dir\n" }, false),
    served(
      "a name with a space, a quote and non-ASCII characters",
      "odd name é 日本 😀.txt",
      { text: "odd!\n" },
      false,
    ),
    served(
      "a name with a percent sign",
      "a%b.txt",
      { text: "pct\n" },
      true,
      "utf8",
      `path=${encodeURIComponent("a%b.txt")}`,
    ),
    served(
      "the first path wins",
      "README.md",
      { text: "first\n" },
      false,
      "utf8",
      `path=README.md&path=src/app.py`,
    ),
    served(
      "a file of 7 MB",
      "src/big.txt",
      { text: `${"0123456789".repeat(99_999)}x\n`.repeat(7) },
      true,
    ),
    refused("a stale hash is a 409", "README.md", { text: "a", base_sha256: "0".repeat(64) }),
    refused("a hash that is not text is a 409", "README.md", { text: "a", base_sha256: 5 }),
    refused("a Latin-1 file saved as utf-8 is a 409", "latin.txt", { text: "a" }),
    refused("a binary file saved as utf-8 is a 409", "data/pic.bin", { text: "a" }),
    refused("an odd-length UTF-16 file saved as utf-16 is a 409", "bad16.txt", {
      text: "a",
      encoding: "utf-16",
    }),
    refused("an odd-length UTF-8 file saved as utf-16 is a 409", "src/deep/nested/keep.txt", {
      text: "a",
      encoding: "utf-16",
    }),
    refused("a lone surrogate in a UTF-16 file saved as utf-16 is a 409", "lone16.txt", {
      text: "a",
      encoding: "utf-16",
    }),
    refused("a folder is a 400", "src", { text: "a" }),
    refused("a folder that does not exist is a 404", "zz/q.txt", { text: "a" }),
    refused("outside the workspace is a 400", "../q.txt", { text: "a" }),
    refused("through a link out is a 400", "link_out/q.txt", { text: "a" }),
    refused("an absolute path is a 400", "/q.txt", { text: "a" }),
    refused("a NUL in the path is a 400", "a\u0000b", { text: "a" }, "path=a%00b"),
    refused("the workspace itself is a folder", "", { text: "a" }, "path="),
    refused("no path is a folder", "", { text: "a" }, "x=1"),
    refused("a name in capitals is no path", "README.md", { text: "a" }, "PATH=README.md"),
    refused("no text", "README.md", { x: 1 }),
    refused("text that is not a string", "README.md", { text: 5 }),
    refused("an encoding outside the four", "README.md", { text: "a", encoding: "ascii" }),
    refused("an encoding that is not text", "README.md", { text: "a", encoding: 5 }),
    refused("a character latin-1 cannot hold", "src/euro.txt", { text: "€", encoding: "latin-1" }),
    refused("a lone surrogate escape in the text", "src/surrogate.txt", '{"text":"a\\ud800b"}'),
    refused("a body that is not JSON", "README.md", "not json"),
    refused("an empty body", "README.md", ""),
    refused("a body that is an array", "README.md", "[]"),
    refused("a body that is a string", "README.md", '"text"'),
    delegated("a view that is a number is its text", "src/view_number.txt", { text: "a", view: 5 }),
    delegated("a view that is true is its text", "src/view_true.txt", { text: "a", view: true }),
    delegated(
      "a number past 15 digits in the body",
      "src/big_number.txt",
      '{"text":"a","x":12345678901234567890}',
    ),
  ];
}
