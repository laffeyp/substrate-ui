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

from topologies.session.session_inputs.attachments import decode_any
from topologies.session.workspace_access.folder import workspace_target
from signals_gen import DiffReadBase


def _git_out(root: Path, *args: str, env: dict[str, str] | None = None) -> str | None:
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


_REPO_SCAN_SKIP = frozenset(
    {"node_modules", ".venv", "venv", "__pycache__", "dist", "build", "target"}
)
_REPO_SCAN_DEPTH = 4


def _repositories_under(root: Path) -> list[str]:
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
    parts = rel.strip("/").split("/")[:-1]
    for n in range(len(parts), 0, -1):
        cand = "/".join(parts[:n])
        if (root / cand / ".git").exists():
            return cand
    return None


def workspace_diff(root: Path) -> dict[str, object]:
    base_kind, base = _diff_base(root)
    if base_kind == DiffReadBase.NONE:
        repos = _repositories_under(root)
        if not repos:
            return {"base": base_kind, "files": [], "repos": []}
        files: list[dict[str, str]] = []
        for repo in repos:
            inner = cast(list[dict[str, str]], workspace_diff(root / repo)["files"])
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
    return {"base": base_kind, "files": files, "repos": [""]}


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
    with tempfile.TemporaryDirectory(prefix="substrate-ui-diff-") as tmp:
        scratch = Path(tmp) / "index"
        if index_path.is_file():
            shutil.copy2(index_path, scratch)
        env = {**os.environ, "GIT_INDEX_FILE": str(scratch)}
        _git_out(root, "add", "-A", "--intent-to-add", ".", env=env)
        yield env


_HUNK_HEADER = re.compile(r"^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@")


def workspace_hunks(root: Path, rel: str) -> dict[str, object]:
    target = workspace_target(root, rel)
    base_kind, base = _diff_base(root)
    if base_kind == DiffReadBase.NONE:
        repo = _repository_of(root, rel)
        if repo is None:
            return {"base": base_kind, "path": rel, "hunks": []}
        inner = workspace_hunks(root / repo, rel.strip("/")[len(repo) + 1 :])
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
    decoded = decode_any(data)
    return decoded is not None and decoded[1] == "UTF-8" and not data.startswith(b"\xef\xbb\xbf")


def _shown_text(data: bytes) -> str:
    decoded = decode_any(data)
    if decoded is None:
        return data.decode("latin-1")
    return re.sub(r"\r\n?", "\n", decoded[0])


def _decoded_hunks(root: Path, base: str, rel: str, target: Path) -> list[dict[str, object]] | None:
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
