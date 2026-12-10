# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The daemon process: its open-file limit, and its quit on SIGTERM or the app's death."""

from __future__ import annotations

import resource
import sys


# The soft open-file limit the daemon asks for at start. A process launchd starts has a soft
# limit of 256 (`launchctl limit maxfiles`); every connection a window host holds is one
# descriptor here, beside record files, blobs, model sockets and pty descriptors. 10240 is
# `OPEN_MAX` (`sys/syslimits.h`), the value `man setrlimit` on macOS names for `RLIMIT_NOFILE`:
# "Use `rlim_cur = min(OPEN_MAX, rlim_max)`". It is 82 times the 124 connections four windows
# of six streaming panes hold and 40 times the limit launchd gives. No wait in the daemon is
# bound by `FD_SETSIZE` (1024): the waits use `selectors.DefaultSelector`.
OPEN_FILE_LIMIT_CAP = 10240


def _kern_maxfilesperproc() -> int | None:
    """macOS's per-process ceiling on a soft open-file limit (`sysctl kern.maxfilesperproc`), or
    None where the system has no such name. `setrlimit(2)` on macOS fails with EINVAL above it."""
    if sys.platform != "darwin":
        return None
    import ctypes

    value = ctypes.c_int(0)
    size = ctypes.c_size_t(ctypes.sizeof(value))
    found = ctypes.CDLL(None).sysctlbyname(
        b"kern.maxfilesperproc", ctypes.byref(value), ctypes.byref(size), None, ctypes.c_size_t(0)
    )
    return value.value if found == 0 else None


def _raise_open_file_limit() -> str:
    """Raise the soft `RLIMIT_NOFILE` toward `OPEN_FILE_LIMIT_CAP`, never above the hard limit or
    `kern.maxfilesperproc` and never lowering it. Returns the line main logs: both limits, before
    and after. `setrlimit` raises `ValueError` for a soft limit above the hard limit; a hard limit
    of `RLIM_INFINITY` adds no ceiling."""

    def show(limit: int) -> str:
        return "unlimited" if limit == resource.RLIM_INFINITY else str(limit)

    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    per_proc = _kern_maxfilesperproc()
    ceilings = [OPEN_FILE_LIMIT_CAP]
    if hard != resource.RLIM_INFINITY:
        ceilings.append(hard)
    if per_proc is not None:
        ceilings.append(per_proc)
    target = min(ceilings)
    seen = (
        f"hard {show(hard)}, kern.maxfilesperproc "
        f"{show(per_proc) if per_proc is not None else 'n/a'}, cap {OPEN_FILE_LIMIT_CAP}"
    )
    if soft == resource.RLIM_INFINITY or soft >= target:
        return f"open-file limit: soft {show(soft)}, unchanged ({seen})"
    try:
        resource.setrlimit(resource.RLIMIT_NOFILE, (target, hard))
    except (ValueError, OSError) as exc:
        return f"open-file limit: soft {soft}, raise to {target} failed: {exc} ({seen})"
    after, _ = resource.getrlimit(resource.RLIMIT_NOFILE)
    return f"open-file limit: soft {soft} -> {after} ({seen})"
