# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Names vulture reports as unused that the code reaches in ways it cannot see (sprint 624).

Passed to vulture as a path beside the modules, so each line below counts as a use of its name
(https://github.com/jendrikseipp/vulture#whitelists). Never imported or run. `_` stands for any
object; vulture matches an attribute by its name only.

Each line names a name reached by name or by string, and says by what. Findings that nothing reaches
are not here: scripts/checks/dead_code_baseline.json holds them, one by one, and
scripts/checks/check_dead_code.py compares vulture's output with it (sprint 626).
"""

_ = None

_.do_GET
_.do_POST
_.do_PUT
_.do_PATCH
_.do_DELETE

_.log_message

_.close_connection

_.daemon_threads

_.server_name
_.server_port

_.scans

_.background_stopped

_.deterministic

_.request_queue_size

_.protocol_version

_.respond

_.FLAT
