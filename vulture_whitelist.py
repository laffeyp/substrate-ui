# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Names vulture reports as unused that the code reaches in ways it cannot see (sprint 624).

Passed to vulture as a path beside the modules, so each line below counts as a use of its name
(https://github.com/jendrikseipp/vulture#whitelists). Never imported or run. `_` stands for any object;
vulture matches an attribute by its name only.

Part 1: names reached by name or by string. Each line says by what.
Part 2: findings of the first run on 2026-12-03 that nothing reaches; a baseline, to be deleted from
the code and from this file, not added to.
"""

_ = None  # stands for any object; vulture matches an attribute by its name only

# Part 1: reached by name or by string.

# http.server.BaseHTTPRequestHandler.handle_one_request builds the method name from the request line
# (`mname = 'do_' + self.command`, http/server.py) and calls it; Handler in server.py defines these five.
_.do_GET  # GET requests
_.do_POST  # POST requests
_.do_PUT  # PUT requests
_.do_PATCH  # PATCH requests
_.do_DELETE  # DELETE requests

# BaseHTTPRequestHandler.log_request and log_error call self.log_message(...) (http/server.py); Handler
# overrides it to be quiet.
_.log_message  # called by http.server

# BaseHTTPRequestHandler.handle() loops while `self.close_connection` is false; Handler sets it after an
# oversized request body so the connection closes (server.py, Handler._refuse_foreign_host).
_.close_connection  # read by http.server

# socketserver.ThreadingMixIn.process_request reads `self.daemon_threads` (socketserver.py) when it starts
# a request thread; _UnixHTTPServer sets it True so a graceful shutdown does not wait on them.
_.daemon_threads  # read by socketserver

# BaseHTTPRequestHandler reads `self.server.server_name` and `server_port`; ThreadingUnixStreamServer has
# neither (no host or port on a Unix socket), so _UnixHTTPServer sets them (its docstring, server.py).
_.server_name  # read through self.server by http.server
_.server_port  # read through self.server by http.server

# server.line_index_scans is the counter that tests/test_file_lines_469.py reads to prove a second read of
# the same file version makes no scan. Only the tests read it.
_.line_index_scans  # read by tests/test_file_lines_469.py

# resumable_topology (demo_topologies.py) is called by gen_demo_records.py, which this hook does not scan:
# vulture reports an intentional unreachable `yield` there (a 100% finding that a whitelist cannot hold).
_.resumable_topology  # called by gen_demo_records.py

# Part 2: baseline 2026-12-03.

_.approval_event  # baseline 2026-12-03: demo_topologies.py:84, no reference anywhere in the repository
_._is_test_fixture_workspace  # baseline 2026-12-03: server.py:3556, no reference anywhere in the repository
