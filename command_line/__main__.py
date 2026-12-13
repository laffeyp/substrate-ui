# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program's command line: `python -m command_line <verb>`, and which verbs it has."""

from __future__ import annotations

import click

from command_line import builder, bundle, chat, daemon, handoff, language, session

main = click.Group(
    "command_line",
    help="The substrate program's command line: the verbs that drive the daemon and read "
    "its sessions.",
    commands=[
        builder.builder,
        bundle.bundle_group,
        chat.chat,
        daemon.daemon,
        handoff.handoff,
        language.language,
        session.session_group,
    ],
)

if __name__ == "__main__":
    main()
