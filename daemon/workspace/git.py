# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The workspace's git diff: its changed files and each file's hunks."""

from __future__ import annotations

import contextlib
import os
import re
import shutil
import subprocess
import tempfile
from collections.abc import Iterable, Iterator
from pathlib import Path
from typing import cast

from daemon.text_forms import _decode_any
from daemon.workspace.target import _workspace_target
from signals_gen import DiffReadBase


def _git_out(root: Path, *args: str, env: dict[str, str] | None = None) -> str | None:
    """`git -C root args…` stdout, or None when git fails or is missing."""
    try:
        proc = subprocess.run(  # noqa: S603 — git with fixed arguments, in the session's workspace
            ["git", "-C", str(root), *args],  # noqa: S607 — git from PATH
            capture_output=True,
            text=True,
            timeout=30,
            env=env,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return proc.stdout if proc.returncode == 0 else None


def _git_bytes(root: Path, *args: str, ok: tuple[int, ...] = (0,)) -> bytes | None:
    """`git -C root args…` stdout as bytes, or None when git is missing or exits outside `ok`.

    `ok` lists the accepted exit codes; `diff --no-index` exits 1 when the files differ."""
    try:
        proc = subprocess.run(  # noqa: S603 — git with fixed arguments, in the session's workspace
            ["git", "-C", str(root), *args],  # noqa: S607 — git from PATH
            capture_output=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return proc.stdout if proc.returncode in ok else None


# Folders a scan for repositories inside a plain workspace does not enter.
_REPO_SCAN_SKIP = frozenset(
    {"node_modules", ".venv", "venv", "__pycache__", "dist", "build", "target"}
)
_REPO_SCAN_DEPTH = 4


def _repositories_under(root: Path) -> list[str]:
    """The git repositories inside a workspace that is not itself in one, as sorted folders.

    A folder holding `.git` (a folder, or a file in a worktree or submodule) is a repository, and
    the scan does not enter it. The scan skips hidden folders and `_REPO_SCAN_SKIP`, and goes
    `_REPO_SCAN_DEPTH` folders deep."""
    found: list[str] = []

    def walk(d: Path, rel: str, depth: int) -> None:
        try:
            entries = sorted(os.scandir(d), key=lambda e: e.name)
        except OSError:
            return
        for e in entries:
            if e.name.startswith(".") or e.name in _REPO_SCAN_SKIP:
                continue
            try:
                if not e.is_dir(follow_symlinks=False):
                    continue
            except OSError:
                continue
            child = f"{rel}/{e.name}" if rel else e.name
            if (Path(e.path) / ".git").exists():
                found.append(child)
            elif depth < _REPO_SCAN_DEPTH:
                walk(Path(e.path), child, depth + 1)

    walk(root, "", 1)
    return found


def _repository_of(root: Path, rel: str) -> str | None:
    """The repository inside a plain workspace that holds `rel`: the nearest folder above it with
    `.git`, or None when no folder on its path has one."""
    parts = rel.strip("/").split("/")[:-1]
    for n in range(len(parts), 0, -1):
        cand = "/".join(parts[:n])
        if (root / cand / ".git").exists():
            return cand
    return None


def _workspace_diff(root: Path) -> dict[str, object]:
    """What changed in a session's workspace since the last commit of its branch (`_diff_base`).

    A repository with no commit has no base and no files (`no_commit`); a folder outside git is
    `none`. New files count: they are marked intent-to-add in a scratch copy of the index
    (`GIT_INDEX_FILE`), so the workspace's own index is never written, as the kernel's
    `worktree_diff` does. Paths are relative to the workspace; ignored files are left out. Each
    file is `{path, status}`, status `A`, `M` or `D`."""
    base_kind, base = _diff_base(root)
    if base_kind == DiffReadBase.NONE:
        # A plain workspace is read through the repositories inside it, each against its own HEAD,
        # paths relative to the workspace; `repos` names them, so the tree marks folders only from
        # a repository down.
        repos = _repositories_under(root)
        if not repos:
            return {"base": base_kind, "files": [], "repos": []}
        files: list[dict[str, str]] = []
        for repo in repos:
            inner = cast(list[dict[str, str]], _workspace_diff(root / repo)["files"])
            files += [{"path": f"{repo}/{f['path']}", "status": f["status"]} for f in inner]
        return {"base": DiffReadBase.REPOSITORIES, "files": files, "repos": repos}
    if base is None:
        return {"base": base_kind, "files": [], "repos": [""]}
    with _scratch_index(root) as env:
        out = (
            _git_out(root, "diff", "--name-status", "--no-renames", "--relative", base, env=env)
            or ""
        )
    files = []
    for line in out.splitlines():
        status, _, path = line.partition("\t")
        if path:
            files.append({"path": path, "status": status[:1]})
    # "" names the workspace itself as the repository.
    return {"base": base_kind, "files": files, "repos": [""]}


def _diff_base(root: Path) -> tuple[DiffReadBase, str | None]:
    """The base `_workspace_diff` and `_workspace_hunks` compare against, and its kind.

    The base is HEAD, the last commit of whichever branch the workspace is on (`git diff HEAD`),
    so a commit clears the changes. A repository with no commit has no base (NO_COMMIT: git's
    empty tree would mark every line added), and a folder outside a git work tree has none
    (NONE)."""
    if _git_out(root, "rev-parse", "--is-inside-work-tree") is None:
        return DiffReadBase.NONE, None
    if _git_out(root, "rev-parse", "--verify", "--quiet", "HEAD") is None:
        return DiffReadBase.NO_COMMIT, None
    return DiffReadBase.HEAD, (_git_out(root, "rev-parse", "HEAD") or "").strip()


@contextlib.contextmanager
def _scratch_index(root: Path) -> Iterator[dict[str, str]]:
    """An environment whose GIT_INDEX_FILE is a scratch copy of the workspace's index with every new
    file marked intent-to-add, so a diff counts new files and the workspace's own index is untouched."""
    index = (_git_out(root, "rev-parse", "--git-path", "index") or "").strip()
    index_path = Path(index) if Path(index).is_absolute() else root / index
    with tempfile.TemporaryDirectory(prefix="substrate-ui-diff-") as tmp:
        scratch = Path(tmp) / "index"
        if index_path.is_file():
            # The copy keeps the index's modification time, so git's racy-clean rule (an entry not
            # older than the index is checked by content) sees a file rewritten in the second the
            # index was written.
            shutil.copy2(index_path, scratch)
        env = {**os.environ, "GIT_INDEX_FILE": str(scratch)}
        _git_out(root, "add", "-A", "--intent-to-add", ".", env=env)
        yield env


_HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def _workspace_hunks(root: Path, rel: str) -> dict[str, object]:
    """One file's changes against the base `_workspace_diff` uses: `git diff -U0 <base> -- <path>`.

    The diff runs against the workspace's own index, read-only, for that file alone. A scratch
    index (`_scratch_index`) is not used: adding every untracked file to it took about a second
    with 60,000 untracked files, and a copy with a new modification time hid a same-second edit.
    A file not in the base reads as all added and an ignored one has none (`_decoded_hunks`).
    Each hunk has `old_start`, `old_count`, `new_start`, `new_count` (git's ranges, a count of 0
    for a pure insertion or removal) and `lines`, each `-text` or `+text`. Outside a git work
    tree the base is `none` and there are no hunks. The path is held to the workspace
    (`_workspace_target`)."""
    target = _workspace_target(root, rel)
    base_kind, base = _diff_base(root)
    if base_kind == DiffReadBase.NONE:
        # In a plain workspace, the file's hunks are its repository's, against that repository's
        # HEAD.
        repo = _repository_of(root, rel)
        if repo is None:
            return {"base": base_kind, "path": rel, "hunks": []}
        inner = _workspace_hunks(root / repo, rel.strip("/")[len(repo) + 1 :])
        return {**inner, "path": rel}
    if base is None:
        return {"base": base_kind, "path": rel, "hunks": []}
    if target.is_file():
        decoded = _decoded_hunks(root, base, target.relative_to(root.resolve()).as_posix(), target)
        if decoded is not None:
            return {"base": base_kind, "path": rel, "hunks": decoded}
    out = (
        _git_out(
            root,
            "diff",
            "-U0",
            "--no-color",
            "--no-ext-diff",
            "--no-renames",
            "--relative",
            base,
            "--",
            str(target.relative_to(root.resolve())),
        )
        or ""
    )
    return {"base": base_kind, "path": rel, "hunks": _parse_hunks(out.splitlines())}


def _parse_hunks(lines: Iterable[str]) -> list[dict[str, object]]:
    """`git diff -U0`'s hunks: each header's ranges (a count of 0 for a pure insertion or removal) and its `-` and
    `+` lines."""
    hunks: list[dict[str, object]] = []
    for line in lines:
        m = _HUNK_HEADER.match(line)
        if m:
            hunks.append(
                {
                    "old_start": int(m.group(1)),
                    "old_count": int(m.group(2) if m.group(2) is not None else 1),
                    "new_start": int(m.group(3)),
                    "new_count": int(m.group(4) if m.group(4) is not None else 1),
                    "lines": [],
                }
            )
        elif hunks and line[:1] in ("-", "+") and not line.startswith(("--- ", "+++ ")):
            cast(list[str], hunks[-1]["lines"]).append(line)
    return hunks


def _plain_utf8(data: bytes) -> bool:
    """True when `data` is UTF-8 with no byte-order mark and no NUL byte in its first 8 KB, so git
    diffs it as the editor shows it."""
    decoded = _decode_any(data)
    return decoded is not None and decoded[1] == "UTF-8" and not data.startswith(b"\xef\xbb\xbf")


def _shown_text(data: bytes) -> str:
    """`data` as the editor shows it: text by the file API's rule (`_decode_any`) with line ends as
    `\\n`; a file that is not text is Latin-1, every byte one character, its `\\r` bytes kept."""
    decoded = _decode_any(data)
    if decoded is None:
        return data.decode("latin-1")
    return re.sub(r"\r\n?", "\n", decoded[0])


def _decoded_hunks(root: Path, base: str, rel: str, target: Path) -> list[dict[str, object]] | None:
    """The hunks of a file that is not plain UTF-8, or whose base is not, as the editor shows it.

    git diffs bytes: a NUL byte or UTF-16 gives "Binary files differ" and no hunk, and a Latin-1
    diff does not decode as UTF-8. So each side is decoded (`_shown_text`) and git compares the
    two texts, written as UTF-8 to scratch files (`git diff --no-index -U0 --text`); the ranges
    are git's own, and lines split only at `\\n`, as the editor's do. Returns None for a plain
    UTF-8 file and base, which `_workspace_hunks` diffs with git directly. A file not in the base
    reads as all added, in any encoding, and an ignored one has no hunk."""
    data = target.read_bytes()
    show = _git_bytes(root, "show", f"{base}:./{rel}")
    if show is None:
        if _git_out(root, "check-ignore", "-q", "--", rel) is not None:
            return []
    elif _plain_utf8(data) and _plain_utf8(show):
        return None
    with tempfile.TemporaryDirectory(prefix="substrate-ui-hunks-") as tmp:
        old, new = Path(tmp) / "base", Path(tmp) / "file"
        old.write_text(_shown_text(show or b""), encoding="utf-8", newline="")
        new.write_text(_shown_text(data), encoding="utf-8", newline="")
        out = _git_bytes(
            root,
            "diff",
            "--no-index",
            "-U0",
            "--text",
            "--no-color",
            "--no-ext-diff",
            str(old),
            str(new),
            ok=(0, 1),
        )
    return _parse_hunks((out or b"").decode("utf-8").split("\n"))
