# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Names vulture reports as unused that the code reaches in ways it cannot see (sprint 624).

Passed to vulture as a path beside the modules, so each line below counts as a use of its name
(https://github.com/jendrikseipp/vulture#whitelists). Never imported or run. `_` stands for any
object; vulture matches an attribute by its name only.

Each line names a name reached by name or by string, and says by what. Findings that nothing reaches
are not here: scripts/dead_code_baseline.json holds them, one by one, and scripts/check_dead_code.py
compares vulture's output with it (sprint 626).
"""

_ = None  # stands for any object; vulture matches an attribute by its name only

# http.server.BaseHTTPRequestHandler.handle_one_request builds the method name from the request line
# (`mname = 'do_' + self.command`, http/server.py) and calls it; Handler in server.py defines these
# five.
_.do_GET  # GET requests
_.do_POST  # POST requests
_.do_PUT  # PUT requests
_.do_PATCH  # PATCH requests
_.do_DELETE  # DELETE requests

# BaseHTTPRequestHandler.log_request and log_error call self.log_message(...) (http/server.py);
# Handler overrides it to be quiet.
_.log_message  # called by http.server

# BaseHTTPRequestHandler.handle() loops while `self.close_connection` is false; Handler sets it
# after an oversized request body so the connection closes (daemon/exchange.py,
# Exchange._refuse_foreign_host).
_.close_connection  # read by http.server

# socketserver.ThreadingMixIn.process_request reads `self.daemon_threads` (socketserver.py) when it
# starts a request thread; UnixHTTPServer sets it True so a graceful shutdown does not wait on them.
_.daemon_threads  # read by socketserver

# BaseHTTPRequestHandler reads `self.server.server_name` and `server_port`;
# ThreadingUnixStreamServer has neither (no host or port on a Unix socket), so UnixHTTPServer sets
# them (its docstring, daemon/listeners.py).
_.server_name  # read through self.server by http.server
_.server_port  # read through self.server by http.server

# daemon.workspace.read.line_index_scans is the counter that tests/test_file_lines_469.py reads to
# prove a second read of the same file version makes no scan. Only the tests read it.
_.line_index_scans  # read by tests/test_file_lines_469.py

# `deterministic` is a required member of the kernel's View protocol
# (substrate/src/substrate/protocols.py, `class View(Protocol)`: `subscription: Subscription` and
# `deterministic: bool`); BoomView in gen_demo_records.py sets it as a class attribute and nothing
# in this repository reads it by name.
_.deterministic  # View protocol member, set by BoomView in gen_demo_records.py

# `request_queue_size` is the listen() backlog socketserver.BaseServer reads in server_activate
# (Python `socketserver` documentation, `BaseServer.request_queue_size`); `UnixHTTPServer` and
# `AppHTTPServer` set it to socket.SOMAXCONN (sprint 674) and nothing in this repository reads it by
# name.
_.request_queue_size  # read by socketserver.BaseServer.server_activate

# `protocol_version` is the HTTP version BaseHTTPRequestHandler answers with and the rule it keeps
# connections open by (Python `http.server` documentation); `Handler` sets it to "HTTP/1.1"
# (sprint 684) and nothing in this repository reads it by name.
_.protocol_version  # read by http.server.BaseHTTPRequestHandler

# The tool loop's model step calls `responder.respond(ModelRequest(...))` on the Responder it was
# given (substrate/agents/tool_loop/model_step.py); ScriptedCalls in demo_topologies.py is one.
_.respond  # Responder.respond
