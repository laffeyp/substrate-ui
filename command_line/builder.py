# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `builder` verb."""

from __future__ import annotations

import subprocess
import sys

import click

from command_line import daemon_client
from command_line.console import console
from substrate import substrate_home


@click.command(
    "builder",
    help="Open the substrate studio in the default browser.\n\n"
    "Looks for `~/.substrate/studio.html` first; if absent, prints the URL "
    "the running daemon serves at `/studio.html` (piece G ships the file).",
)
def builder() -> None:
    studio = substrate_home() / "studio.html"
    if studio.exists():
        opener = "open" if sys.platform == "darwin" else "xdg-open"
        subprocess.run([opener, str(studio)], check=False)
        console.print(f"[builder] opened {studio}")
        return
    try:
        host, port = daemon_client.tcp_host_port()
    except ValueError:
        console.print(f"[builder] no {studio} on disk; start the daemon and open /studio.html")
        return
    console.print(
        f"[builder] no {studio} on disk; if the daemon is running, "
        f"open http://{host}:{port}/studio.html in your browser"
    )
