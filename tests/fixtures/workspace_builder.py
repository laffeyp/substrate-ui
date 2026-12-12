# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The fixture workspaces of the file-route characterization (sprint 652), written by the test.

`build_repo_workspace` makes one git repository holding every shape the file routes read: text, a
file that is not UTF-8, a file with a NUL byte, a nested folder, a file past the lines route's page,
files and a folder an ignore file hides, a folder the search's walk always skips, a link out of the
workspace, and exactly one change since the last commit. `build_plain_workspace` makes a folder
outside every repository, `build_workspace_of_repositories` a plain folder holding one repository
with one change, and `build_uncommitted_workspace` a repository with no commit. Nothing is copied
from a machine: every byte is written here, and every modified time is set to FIXED_MTIME so the
listings' answers do not move between runs.
"""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

# Whole seconds, so the float a listing reports compares exactly.
FIXED_MTIME = 1_700_000_000

#: The file's name, its text before the one change, and its text after it.
CHANGED_FILE = "src/app.py"
COMMITTED_TEXT = "def main():\n    return 1\n"
CHANGED_TEXT = "def main():\n    return 2\n"

#: Files committed unchanged, by path: the bytes each route reads.
COMMITTED: dict[str, bytes] = {
    ".gitignore": b"*.log\nbuild/\nnode_modules/\n/link_out\n",
    "README.md": b"# Fixture\nfind the needle here\n",
    "latin.txt": b"caf\xe9\n",
    "utf16.txt": "hi\n".encode("utf-16"),
    "data/pic.bin": b"\x00\x01\x02\xff" + bytes(range(256)),
    "src/deep/nested/util.py": b"NEEDLE = 1\nneedles = 2\nOTHER = 3\n",
    "big_lines.txt": b"".join(b"line %d\n" % n for n in range(1, 2501)),
}

#: Present on disk but hidden from git and from the walks: the ignore file's `*.log` and `build/`,
#: and `node_modules/`, which the walk skips by name as well.
IGNORED: dict[str, bytes] = {
    "debug.log": b"needle in an ignored log\n",
    "build/out.js": b"needle in an ignored folder\n",
    "node_modules/pkg/index.js": b"needle in a skipped folder\n",
}

#: The link out of the workspace, to a folder that holds `secret.txt`.
LINK_NAME = "link_out"


def _git(root: Path, *args: str) -> None:
    subprocess.run(
        [
            "git",
            "-C",
            str(root),
            "-c",
            "user.email=fixture@example.invalid",
            "-c",
            "user.name=fixture",
            "-c",
            "commit.gpgsign=false",
            *args,
        ],
        check=True,
        capture_output=True,
    )


def _write(root: Path, files: dict[str, bytes]) -> None:
    for rel, data in files.items():
        target = root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)


def _fix_times(root: Path) -> None:
    """Every file, folder and link under `root` (and `root`) gets FIXED_MTIME, deepest first, so a
    listing's `modified` is the same number on every run."""
    for dirpath, dirnames, filenames in os.walk(root, topdown=False, followlinks=False):
        for name in [*filenames, *dirnames]:
            os.utime(Path(dirpath) / name, (FIXED_MTIME, FIXED_MTIME), follow_symlinks=False)
    os.utime(root, (FIXED_MTIME, FIXED_MTIME))


def build_repo_workspace(root: Path, outside: Path) -> Path:
    """A git repository at `root` with the committed files, the changed one, the ignored ones and a
    link named LINK_NAME to the folder `outside` (which the caller owns and which holds
    `secret.txt`)."""
    root.mkdir(parents=True)
    outside.mkdir(parents=True, exist_ok=True)
    (outside / "secret.txt").write_text("outside the workspace\n")
    _git(root, "init", "-q", "-b", "main")
    _write(root, {**COMMITTED, CHANGED_FILE: COMMITTED_TEXT.encode()})
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "base")
    (root / CHANGED_FILE).write_text(CHANGED_TEXT)
    _write(root, IGNORED)
    os.symlink(outside, root / LINK_NAME)
    _fix_times(root)
    return root


def build_plain_workspace(root: Path) -> Path:
    """A folder outside every repository: one file, one nested file."""
    _write(root, {"a.txt": b"a\n", "sub/b.txt": b"b\n"})
    _fix_times(root)
    return root


def build_workspace_of_repositories(root: Path) -> Path:
    """A folder outside every repository that holds `proj`, a repository with `x.py` changed since
    its commit, and a loose file beside it."""
    _write(root, {"loose.txt": b"loose\n"})
    inner = root / "proj"
    inner.mkdir()
    _git(inner, "init", "-q", "-b", "main")
    _write(inner, {"x.py": b"one\ntwo\n"})
    _git(inner, "add", "-A")
    _git(inner, "commit", "-q", "-m", "base")
    (inner / "x.py").write_text("one\nTWO\n")
    _fix_times(root)
    return root


def build_uncommitted_workspace(root: Path) -> Path:
    """A repository with no commit, holding one file."""
    root.mkdir(parents=True)
    _git(root, "init", "-q", "-b", "main")
    _write(root, {"a.txt": b"a\n"})
    _fix_times(root)
    return root
