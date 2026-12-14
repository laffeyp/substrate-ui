# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `builder` verb."""

from __future__ import annotations

import click

from command_line import daemon_client
from command_line.console import console


@click.command(
    "builder",
    help="Open the substrate studio in the default browser.\n\n"
    "Looks for `~/.substrate/studio.html` first; if absent, prints the URL "
    "the running daemon serves at `/studio.html` (piece G ships the file).",
)
def builder() -> None:
    import subprocess
    import sys as _sys

    from substrate.installation.home import substrate_home

    studio = substrate_home() / "studio.html"
    if studio.exists():
        opener = "open" if _sys.platform == "darwin" else "xdg-open"
        subprocess.run([opener, str(studio)], check=False)
        console.print(f"[builder] opened {studio}")
        return

    try:
        _host, _port = daemon_client.tcp_host_port()
        console.print(
            f"[builder] no {studio} on disk; if the daemon is running, "
            f"open http://{_host}:{_port}/studio.html in your browser"
        )
    except Exception:  # noqa: BLE001 — env-var read for daemon TCP tuple; any failure means no daemon config.
        console.print(f"[builder] no {studio} on disk; start the daemon and open /studio.html")
