// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// electron/service_host/git.ts
// Sprint 715 (connection refactor, stage 5): the file service's diff group, the one route that runs
// git.
//
//   GET /api/session/<id>/diff              `daemon/workspace/git.py` `workspace_diff`: what
//                                           changed in the workspace since its branch's last
//                                           commit, `{base, files, repos}`; each file `{path,
//                                           status}`, status `A`, `M` or `D`; the tree's dots,
//                                           quick open's changed list and the editor's marks.
//   GET /api/session/<id>/diff?path=<rel>   `workspace_hunks`: one file's hunks against the same
//                                           base, `{base, path, hunks}`.
//
// How the daemon runs git, and what this file does the same (`daemon/workspace/git.py` `_git_out`,
// `_git_bytes`, `_diff_base`, `_scratch_index`):
//   - arguments: `git -C <workspace> <args>`, git from PATH, the arguments of the functions below,
//     in the same order;
//   - environment: the process's own, and for the runs under a scratch index also `GIT_INDEX_FILE`;
//     the service host is forked with the environment the daemon's child gets (`electron/main.ts`),
//     after main restored the login shell's PATH;
//   - working directory: the process's own; `-C` makes it moot;
//   - input: none (the daemon's stdin is /dev/null; the child's stdin is closed at once);
//   - deadline: 30 s a run, then the child is killed (`subprocess.run(timeout=30)`, here
//     `execFile`'s `timeout` with SIGKILL, which is what Python sends);
//   - output: `_git_out` decodes with the locale's encoding, strictly, and Python's text mode turns
//     `\r\n` and `\r` into `\n`; `_git_bytes` keeps the bytes. The host decodes UTF-8 strictly (the
//     daemon's locale is UTF-8 on the machines it runs on) and a failure to decode is a null
//     answer, as the daemon's would be its 500;
//   - failure: git missing (`OSError`), a run past its deadline (`SubprocessError`) and an exit
//     code outside `ok` give None, which the daemon reads as "not a repository" (a base of `none`),
//     "no commit", or an empty list, as each caller decides; `execFile`'s error code ENOENT, its
//     `killed` flag and its numeric exit code are those three cases. No output cap: `maxBuffer` is
//     unbounded, as `capture_output` is.
//
// A read its window host cancels (`{op:"cancel"}`, from a pane that closed or a deadline that
// passed) aborts the runs it has started, so no git is left running; a cancelled read reports
// nothing and answers nothing. A repository the daemon reads with an environment, a locale or a git
// configuration the host does not share is the same for both: the service host and the daemon
// inherit one environment, and the configuration is git's.
//
// The host answers only what it can answer as the daemon does. What the daemon refuses (a path
// outside the workspace: 400 with its text), what it faults on (an output that does not decode, a
// file it cannot read) and the forms the host does not read as Python does (a folder name that is
// not valid text, a symlink loop) are null answers: the window host asks the daemon, which gives
// each its own text, status and trace.

import { execFile } from "node:child_process";
import {
  copyFile,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { DiffReadBase, Signal, type SignalPayloads } from "../signals.gen";
import {
  Unsupported,
  byCodePoint,
  checked,
  decodeAny,
  hasUtf8Mark,
  jsonText,
  pyStrip,
  resolveWithin,
  splitLines,
} from "./daemon_forms";

/** What a diff that succeeded reports to the trace, as the daemon wrote it. */
export type DiffReport = { name: Signal.DIFF_READ; payload: SignalPayloads[Signal.DIFF_READ] };

/** A diff that succeeded: the daemon's body, and the tag the daemon wrote with it. */
export interface DiffSuccess {
  body: string;
  report: DiffReport;
}

/** `daemon/workspace/git.py` `_git_out` and `_git_bytes`: each run's deadline. */
export const GIT_DEADLINE_MS = 30_000;
/** `daemon/workspace/git.py` `_REPO_SCAN_SKIP` and `_REPO_SCAN_DEPTH`: the folders a scan for
 * repositories does not enter, and how deep it goes. */
const REPO_SCAN_SKIP: ReadonlySet<string> = new Set([
  "node_modules",
  ".venv",
  "venv",
  "__pycache__",
  "dist",
  "build",
  "target",
]);
const REPO_SCAN_DEPTH = 4;

/** The read was cancelled: its answer is nobody's. */
class Cancelled extends Error {}

// ── running git
// ───────────────────────────────────────────────────────────────────────────────────

/** One read's git: `out` is `_git_out` (text, or null), `bytes` is `_git_bytes` (bytes, or null
 * when the exit code is not in `ok`). */
interface Git {
  out(root: string, args: readonly string[], env?: NodeJS.ProcessEnv): Promise<string | null>;
  bytes(root: string, args: readonly string[], ok?: readonly number[]): Promise<Buffer | null>;
  /** Runs a program that is not git (`touch`), failing the read when it fails. */
  other(program: string, args: readonly string[]): Promise<void>;
}

/** `bytes` decoded as UTF-8, strictly, the byte-order mark kept (Python's `utf-8` codec). */
const utf8Strict = (data: Buffer): string =>
  new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data);

/** What a finished run gave: its stdout, and how it failed (`code` is the exit status, or a name
 * such as ENOENT; `killed` is a run past its deadline), if it did. */
interface Finished {
  error: { code?: unknown } | null;
  stdout: Buffer;
}

function runProgram(
  program: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv | undefined,
  signal: AbortSignal,
  deadlineMs: number,
): Promise<Finished> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Cancelled());
      return;
    }
    try {
      const child = execFile(
        program,
        [...args],
        {
          encoding: "buffer",
          timeout: deadlineMs,
          killSignal: "SIGKILL",
          maxBuffer: Infinity,
          env,
          signal,
        },
        (error, stdout) => {
          if (signal.aborted) reject(new Cancelled());
          else resolve({ error, stdout });
        },
      );
      // a child that is gone before its stdin closes is no fault of the read
      child.stdin?.on("error", () => undefined);
      child.stdin?.end();
    } catch (err) {
      reject(new Unsupported(err instanceof Error ? err.message : "the run did not start"));
    }
  });
}

function gitFor(signal: AbortSignal, deadlineMs: number): Git {
  const bytes = async (
    root: string,
    args: readonly string[],
    ok: readonly number[] = [0],
    env?: NodeJS.ProcessEnv,
  ): Promise<Buffer | null> => {
    const { error, stdout } = await runProgram(
      "git",
      ["-C", root, ...args],
      env,
      signal,
      deadlineMs,
    );
    if (error === null) return stdout;
    return typeof error.code === "number" && ok.includes(error.code) ? stdout : null;
  };
  return {
    bytes: (root, args, ok) => bytes(root, args, ok),
    out: async (root, args, env) => {
      const data = await bytes(root, args, [0], env);
      return data === null ? null : utf8Strict(data).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    },
    other: async (program, args) => {
      const { error } = await runProgram(program, args, undefined, signal, deadlineMs);
      if (error !== null) throw new Unsupported(`${program} failed`);
    },
  };
}

const isFile = (target: string): Promise<boolean> =>
  stat(target).then(
    (info) => info.isFile(),
    () => false,
  );
const exists = (target: string): Promise<boolean> =>
  stat(target).then(
    () => true,
    () => false,
  );

// ── the base
// ──────────────────────────────────────────────────────────────────────────────────────

/** `_diff_base`: the kind of base and, for HEAD, its id; `none` outside a work tree and `no_commit`
 * before the first commit. */
async function diffBase(
  git: Git,
  root: string,
): Promise<{ kind: DiffReadBase; id: string | null }> {
  if ((await git.out(root, ["rev-parse", "--is-inside-work-tree"])) === null)
    return { kind: DiffReadBase.NONE, id: null };
  if ((await git.out(root, ["rev-parse", "--verify", "--quiet", "HEAD"])) === null)
    return { kind: DiffReadBase.NO_COMMIT, id: null };
  return {
    kind: DiffReadBase.HEAD,
    id: pyStrip((await git.out(root, ["rev-parse", "HEAD"])) ?? ""),
  };
}

/** `_scratch_index`: runs `use` with an environment whose GIT_INDEX_FILE is a scratch copy of the
 *  workspace's index, every new file marked intent-to-add, so a diff counts new files and the
 *  workspace's own index is untouched. The copy keeps the index's modification time to the
 *  nanosecond (Python's `copy2`; `touch -r` sets both times from the original's, where `fs.utimes`
 *  rounds to a double of seconds and loses hundreds of nanoseconds), so git's racy-clean rule still
 *  sees a file rewritten in the second the index was written. */
async function withScratchIndex<T>(
  git: Git,
  root: string,
  use: (env: NodeJS.ProcessEnv) => Promise<T>,
): Promise<T> {
  const index = pyStrip((await git.out(root, ["rev-parse", "--git-path", "index"])) ?? "");
  const indexPath = path.isAbsolute(index) ? index : path.join(root, index);
  const tmp = await mkdtemp(path.join(tmpdir(), "substrate-ui-diff-"));
  try {
    const scratch = path.join(tmp, "index");
    if (await isFile(indexPath)) {
      await copyFile(indexPath, scratch);
      await git.other("touch", ["-r", indexPath, scratch]);
    }
    const env = { ...process.env, GIT_INDEX_FILE: scratch };
    await git.out(root, ["add", "-A", "--intent-to-add", "."], env);
    return await use(env);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

// ── the whole workspace
// ───────────────────────────────────────────────────────────────────────────

interface Changed {
  path: string;
  status: string;
}
interface WholeDiff {
  base: DiffReadBase;
  files: Changed[];
  repos: string[];
}

/** `_repositories_under`: the repositories inside a workspace that is not itself in one, as
 *  workspace-relative folders in the walk's order: a folder holding `.git` is one and is not
 *  entered; hidden folders and `REPO_SCAN_SKIP` are not entered; the walk goes `REPO_SCAN_DEPTH`
 *  folders deep. */
async function repositoriesUnder(root: string): Promise<string[]> {
  const found: string[] = [];
  const walk = async (dir: string, rel: string, depth: number): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => null);
    if (entries === null) return;
    const names = entries
      .map((entry) => ({ entry, name: checked(entry.name) }))
      .sort((left, right) => byCodePoint(left.name, right.name));
    for (const { entry, name } of names) {
      if (name.startsWith(".") || REPO_SCAN_SKIP.has(name) || !entry.isDirectory()) continue;
      const child = rel === "" ? name : `${rel}/${name}`;
      if (await exists(path.join(dir, name, ".git"))) found.push(child);
      else if (depth < REPO_SCAN_DEPTH) await walk(path.join(dir, name), child, depth + 1);
    }
  };
  await walk(root, "", 1);
  return found;
}

/** `workspace_diff`. A plain workspace is read through the repositories inside it, each against its
 * own HEAD. */
async function workspaceDiff(git: Git, root: string): Promise<WholeDiff> {
  const { kind, id } = await diffBase(git, root);
  if (kind === DiffReadBase.NONE) {
    const repos = await repositoriesUnder(root);
    if (repos.length === 0) return { base: kind, files: [], repos: [] };
    const files: Changed[] = [];
    for (const repo of repos) {
      const inner = await workspaceDiff(git, path.join(root, repo));
      files.push(
        ...inner.files.map((file) => ({ path: `${repo}/${file.path}`, status: file.status })),
      );
    }
    return { base: DiffReadBase.REPOSITORIES, files, repos };
  }
  if (id === null) return { base: kind, files: [], repos: [""] };
  const listed = await withScratchIndex(git, root, (env) =>
    git.out(root, ["diff", "--name-status", "--no-renames", "--relative", id], env),
  );
  const files: Changed[] = [];
  for (const line of splitLines(listed ?? "")) {
    const tab = line.indexOf("\t");
    const file = tab < 0 ? "" : line.slice(tab + 1);
    if (file !== "") files.push({ path: file, status: [...line.slice(0, tab)][0] ?? "" });
  }
  return { base: kind, files, repos: [""] };
}

// ── one file's hunks
// ──────────────────────────────────────────────────────────────────────────────

interface Hunk {
  old_start: number;
  old_count: number;
  new_start: number;
  new_count: number;
  lines: string[];
}
interface FileHunks {
  base: DiffReadBase;
  path: string;
  hunks: Hunk[];
}

const HUNK_HEADER = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

/** `_parse_hunks`: each header's ranges (a count of 0 for a pure insertion or removal) and its `-`
 * and `+` lines. */
function parseHunks(lines: readonly string[]): Hunk[] {
  const hunks: Hunk[] = [];
  for (const line of lines) {
    const header = HUNK_HEADER.exec(line);
    if (header) {
      hunks.push({
        old_start: Number(header[1]),
        old_count: Number(header[2] ?? 1),
        new_start: Number(header[3]),
        new_count: Number(header[4] ?? 1),
        lines: [],
      });
    } else if (
      hunks.length > 0 &&
      (line.startsWith("-") || line.startsWith("+")) &&
      !line.startsWith("--- ") &&
      !line.startsWith("+++ ")
    ) {
      hunks[hunks.length - 1].lines.push(line);
    }
  }
  return hunks;
}

/** `_plain_utf8`: UTF-8 with no byte-order mark and no NUL byte in its first 8 KiB, which git diffs
 * as the editor shows it. */
function plainUtf8(data: Buffer): boolean {
  const decoded = decodeAny(data);
  return decoded !== null && decoded.name === "UTF-8" && !hasUtf8Mark(data);
}

/** `_shown_text`: text as the editor shows it, line ends as `\n`; a file that is not text, every
 * byte one character (Latin-1). */
function shownText(data: Buffer): string {
  const decoded = decodeAny(data);
  return decoded === null ? data.toString("latin1") : decoded.text.replace(/\r\n?/g, "\n");
}

/** `_decoded_hunks`: the hunks of a file that is not plain UTF-8, or whose base is not, in the text
 *  the editor shows: each side decoded and git comparing the two texts written in UTF-8 (`git diff
 *  --no-index -U0 --text`). Null for a plain UTF-8 file and base (git diffs those); a file not in
 *  the base reads as all added, in any encoding, and an ignored one has no hunk. */
async function decodedHunks(
  git: Git,
  root: string,
  base: string,
  rel: string,
  target: string,
): Promise<Hunk[] | null> {
  const data = await readFile(target);
  const show = await git.bytes(root, ["show", `${base}:./${rel}`]);
  if (show === null) {
    if ((await git.out(root, ["check-ignore", "-q", "--", rel])) !== null) return [];
  } else if (plainUtf8(data) && plainUtf8(show)) return null;
  const tmp = await mkdtemp(path.join(tmpdir(), "substrate-ui-hunks-"));
  try {
    const [old, current] = [path.join(tmp, "base"), path.join(tmp, "file")];
    await writeFile(old, shownText(show ?? Buffer.alloc(0)));
    await writeFile(current, shownText(data));
    const out = await git.bytes(
      root,
      ["diff", "--no-index", "-U0", "--text", "--no-color", "--no-ext-diff", old, current],
      [0, 1],
    );
    return parseHunks(utf8Strict(out ?? Buffer.alloc(0)).split("\n"));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

/** `_repository_of`: the repository inside a plain workspace that holds `rel`, the nearest folder
 * above it with `.git`; null when no folder on its path is one. */
async function repositoryOf(root: string, rel: string): Promise<string | null> {
  const parts = rel
    .replace(/^\/+|\/+$/g, "")
    .split("/")
    .slice(0, -1);
  for (let n = parts.length; n > 0; n -= 1) {
    const candidate = parts.slice(0, n).join("/");
    if (await exists(`${root}/${candidate}/.git`)) return candidate;
  }
  return null;
}

/** `workspace_hunks`: one file's changes against the base `workspaceDiff` uses. Throws
 *  `Unsupported` for a path outside the workspace, which the daemon refuses with 400 and its text.
 */
async function workspaceHunks(git: Git, root: string, rel: string): Promise<FileHunks> {
  const target = await resolveWithin(root, rel);
  if (target === null) throw new Unsupported("a path outside the workspace");
  const { kind, id } = await diffBase(git, root);
  if (kind === DiffReadBase.NONE) {
    const repo = await repositoryOf(root, rel);
    if (repo === null) return { base: kind, path: rel, hunks: [] };
    const inner = await workspaceHunks(
      git,
      await realpath(`${root}/${repo}`),
      rel.replace(/^\/+|\/+$/g, "").slice(repo.length + 1),
    );
    return { ...inner, path: rel };
  }
  if (id === null) return { base: kind, path: rel, hunks: [] };
  const relative = target === root ? "." : target.slice(root === "/" ? 1 : root.length + 1);
  if (await isFile(target)) {
    const decoded = await decodedHunks(git, root, id, relative, target);
    if (decoded !== null) return { base: kind, path: rel, hunks: decoded };
  }
  const out = await git.out(root, [
    "diff",
    "-U0",
    "--no-color",
    "--no-ext-diff",
    "--no-renames",
    "--relative",
    id,
    "--",
    relative,
  ]);
  return { base: kind, path: rel, hunks: parseHunks(splitLines(out ?? "")) };
}

// ── the route
// ─────────────────────────────────────────────────────────────────────────────────────

/** `session_diff` for a resolved workspace folder: the whole workspace's changes, or with `rel` one
 *  file's hunks. Null for whatever the daemon is to answer, and for a read cancelled through
 *  `signal`. `deadlineMs` is each git run's deadline (the daemon's 30 s; a test passes a short
 *  one). */
export async function readDiff(
  base: string,
  rel: string,
  session: string,
  signal: AbortSignal,
  deadlineMs: number = GIT_DEADLINE_MS,
): Promise<DiffSuccess | null> {
  try {
    const git = gitFor(signal, deadlineMs);
    if (rel !== "") {
      const one = await workspaceHunks(git, base, rel);
      const payload = {
        session_id: session,
        base: one.base,
        files: one.hunks.length > 0 ? 1 : 0,
        hunks: one.hunks.length,
      };
      return { body: jsonText(one), report: { name: Signal.DIFF_READ, payload } };
    }
    const whole = await workspaceDiff(git, base);
    const payload = {
      session_id: session,
      base: whole.base,
      files: whole.files.length,
      ...(whole.base === DiffReadBase.REPOSITORIES ? { repositories: whole.repos.length } : {}),
    };
    return { body: jsonText(whole), report: { name: Signal.DIFF_READ, payload } };
  } catch {
    return null;
  }
}
