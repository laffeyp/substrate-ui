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
from typing import TypedDict

from signals_gen import DiffReadBase

from backend.workspace.listing import folders_above
from topologies.session.session_inputs.attachments import decode_any
from topologies.session.workspace_access.folder import workspace_target

_GIT_TIMEOUT_S = 30
_REPO_SCAN_SKIP = frozenset(
    {"node_modules", ".venv", "venv", "__pycache__", "dist", "build", "target"}
)
_REPO_SCAN_DEPTH = 4
_HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


ChangedFile = TypedDict("ChangedFile", {"path": str, "status": str})
WorkspaceDiff = TypedDict(
    "WorkspaceDiff", {"base": DiffReadBase, "files": list[ChangedFile], "repos": list[str]}
)
Hunk = TypedDict(
    "Hunk",
    {
        "old_start": int,
        "old_count": int,
        "new_start": int,
        "new_count": int,
        "lines": list[str],
    },
)
FileHunks = TypedDict("FileHunks", {"base": DiffReadBase, "path": str, "hunks": list[Hunk]})


def _git_out(root: Path, *arguments: str, environment: dict[str, str] | None = None) -> str | None:
    try:
        done = subprocess.run(
            ["git", "-C", str(root), *arguments],
            capture_output=True,
            text=True,
            timeout=_GIT_TIMEOUT_S,
            env=environment,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 else None


def _git_bytes(root: Path, *arguments: str, accepted: tuple[int, ...] = (0,)) -> bytes | None:
    try:
        done = subprocess.run(
            ["git", "-C", str(root), *arguments],
            capture_output=True,
            timeout=_GIT_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode in accepted else None


def _is_searched(entry: os.DirEntry[str]) -> bool:
    if entry.name.startswith(".") or entry.name in _REPO_SCAN_SKIP:
        return False
    try:
        return entry.is_dir(follow_symlinks=False)
    except OSError:
        return False


def _repositories_under(folder: Path, place: str = "", depth: int = 1) -> list[str]:
    try:
        entries = sorted(os.scandir(folder), key=lambda entry: entry.name)
    except OSError:
        return []
    found: list[str] = []
    for entry in filter(_is_searched, entries):
        path = f"{place}/{entry.name}" if place else entry.name
        if (Path(entry.path) / ".git").exists():
            found.append(path)
        elif depth < _REPO_SCAN_DEPTH:
            found += _repositories_under(Path(entry.path), path, depth + 1)
    return found


def _repository_of(root: Path, rel: str) -> str | None:
    nearest_first = reversed(folders_above(rel.strip("/")))
    return next((folder for folder in nearest_first if (root / folder / ".git").exists()), None)


def _diff_base(root: Path) -> tuple[DiffReadBase, str | None]:
    if _git_out(root, "rev-parse", "--is-inside-work-tree") is None:
        return DiffReadBase.NONE, None
    if _git_out(root, "rev-parse", "--verify", "--quiet", "HEAD") is None:
        return DiffReadBase.NO_COMMIT, None
    return DiffReadBase.HEAD, (_git_out(root, "rev-parse", "HEAD") or "").strip()


@contextlib.contextmanager
def _scratch_index(root: Path) -> Iterator[dict[str, str]]:
    index = (_git_out(root, "rev-parse", "--git-path", "index") or "").strip()
    index_path = Path(index) if Path(index).is_absolute() else root / index
    with tempfile.TemporaryDirectory(prefix="substrate-ui-diff-") as folder:
        scratch = Path(folder) / "index"
        if index_path.is_file():
            shutil.copy2(index_path, scratch)
        environment = {**os.environ, "GIT_INDEX_FILE": str(scratch)}
        _git_out(root, "add", "-A", "--intent-to-add", ".", environment=environment)
        yield environment


def _changed_files(listed: str) -> list[ChangedFile]:
    rows = (line.partition("\t") for line in listed.splitlines())
    return [{"path": path, "status": status[:1]} for status, _, path in rows if path]


def _repositories_diff(root: Path, repositories: list[str]) -> WorkspaceDiff:
    files: list[ChangedFile] = [
        {"path": f"{repository}/{file['path']}", "status": file["status"]}
        for repository in repositories
        for file in workspace_diff(root / repository)["files"]
    ]
    return {"base": DiffReadBase.REPOSITORIES, "files": files, "repos": repositories}


def workspace_diff(root: Path) -> WorkspaceDiff:
    base_kind, base = _diff_base(root)
    if base_kind == DiffReadBase.NONE:
        repositories = _repositories_under(root)
        if repositories:
            return _repositories_diff(root, repositories)
        return {"base": base_kind, "files": [], "repos": []}
    if base is None:
        return {"base": base_kind, "files": [], "repos": [""]}
    command = ("diff", "--name-status", "--no-renames", "--relative", base)
    with _scratch_index(root) as environment:
        listed = _git_out(root, *command, environment=environment) or ""
    return {"base": base_kind, "files": _changed_files(listed), "repos": [""]}


def workspace_hunks(root: Path, rel: str) -> FileHunks:
    target = workspace_target(root, rel)
    base_kind, base = _diff_base(root)
    if base_kind == DiffReadBase.NONE:
        repository = _repository_of(root, rel)
        if repository is None:
            return {"base": base_kind, "path": rel, "hunks": []}
        inner = workspace_hunks(root / repository, rel.strip("/")[len(repository) + 1 :])
        return {**inner, "path": rel}
    if base is None:
        return {"base": base_kind, "path": rel, "hunks": []}
    place = target.relative_to(root.resolve())
    hunks = _decoded_hunks(root, base, place.as_posix(), target) if target.is_file() else None
    if hunks is None:
        hunks = _git_hunks(root, base, str(place))
    return {"base": base_kind, "path": rel, "hunks": hunks}


def _git_hunks(root: Path, base: str, place: str) -> list[Hunk]:
    options = ("-U0", "--no-color", "--no-ext-diff", "--no-renames", "--relative")
    return _parse_hunks((_git_out(root, "diff", *options, base, "--", place) or "").splitlines())


def _hunk(header: re.Match[str]) -> Hunk:
    old_start, old_count, new_start, new_count = (int(number) for number in header.groups("1"))
    return {
        "old_start": old_start,
        "old_count": old_count,
        "new_start": new_start,
        "new_count": new_count,
        "lines": [],
    }


def _parse_hunks(lines: Iterable[str]) -> list[Hunk]:
    hunks: list[Hunk] = []
    for line in lines:
        header = _HUNK_HEADER.match(line)
        if header:
            hunks.append(_hunk(header))
        elif hunks and line[:1] in ("-", "+") and not line.startswith(("--- ", "+++ ")):
            hunks[-1]["lines"].append(line)
    return hunks


def _plain_utf8(data: bytes) -> bool:
    decoded = decode_any(data)
    return decoded is not None and decoded[1] == "UTF-8" and not data.startswith(b"\xef\xbb\xbf")


def _shown_text(data: bytes) -> str:
    decoded = decode_any(data)
    if decoded is None:
        return data.decode("latin-1")
    return re.sub(r"\r\n?", "\n", decoded[0])


def _text_hunks(root: Path, before: bytes, after: bytes) -> list[Hunk]:
    options = ("--no-index", "-U0", "--text", "--no-color", "--no-ext-diff")
    with tempfile.TemporaryDirectory(prefix="substrate-ui-hunks-") as folder:
        old, new = Path(folder) / "base", Path(folder) / "file"
        old.write_text(_shown_text(before), encoding="utf-8", newline="")
        new.write_text(_shown_text(after), encoding="utf-8", newline="")
        shown = _git_bytes(root, "diff", *options, str(old), str(new), accepted=(0, 1))
    return _parse_hunks((shown or b"").decode("utf-8").split("\n"))


def _decoded_hunks(root: Path, base: str, rel: str, target: Path) -> list[Hunk] | None:
    data = target.read_bytes()
    committed = _git_bytes(root, "show", f"{base}:./{rel}")
    if committed is None:
        if _git_out(root, "check-ignore", "-q", "--", rel) is not None:
            return []
    elif _plain_utf8(data) and _plain_utf8(committed):
        return None
    return _text_hunks(root, committed or b"", data)
