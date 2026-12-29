# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Names vulture reports as unused that the code reaches in ways vulture cannot see.

`scripts/checks/check_dead_code.py` gives vulture this file beside the modules, so each line below
counts as a use of its name. It is never imported or run. `_` stands for any object, because vulture
knows an attribute by its name only.

A name stands here when a library, a string or a test reaches it; the check does not scan the tests.
A name that nothing reaches stands in `scripts/checks/dead_code_baseline.json`.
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

_.request_queue_size

_.protocol_version

_.respond

_.FLAT
_.context_windows
