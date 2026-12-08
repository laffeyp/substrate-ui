# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 674: the daemon accepts every connection a host opens at once.

`socketserver` gives a listening socket a backlog of `request_queue_size`, 5 by default. A client with
no per-origin cap (a Node `http.Agent`, `maxSockets` Infinity) that opens more connections than the
backlog holds before the accept loop drains it has the surplus refused. The prototype of card 661
saw about 30 of 50 simultaneous connects to `daemon.sock` refused with ECONNREFUSED.

Each test builds one of the two listeners the way `main()` builds it (`_UnixHTTPServer(path, app)`,
`AppHTTPServer((host, 0), app)`), with its serve loop not yet running. One asyncio loop starts 100
connects with no await between the starts, so all 100 are in flight before the first is accepted.
The loop then waits until each has connected, been refused, or run out its deadline. The serve loop
starts only after that, and every connection that got through sends `GET /` and reads its answer.

With the accept loop held back, the outcome depends on the listen backlog alone. A connection that
races a running accept loop adds the interpreter lock to the result, and 200 simultaneous connects
to the real handler refused up to 10 of 200 at 128 in 13 of 30 runs on this machine; 100 fits in the
backlog whatever the accept loop's speed. The same burst against the same classes with
`request_queue_size` set back to 5 must show connections that did not get through, so the test can
fail; against the classes as they are, none.

On a Unix socket a full backlog turns a connect away at once, in a form that depends on the kernel:
macOS refuses it (ECONNREFUSED); Linux returns EAGAIN for a nonblocking Unix socket (connect(2)), and
the connection then fails at its first read (CI run 47966728146: 94 `read failed: OSError`, 6
answered, none refused). On TCP the kernel drops the SYN and the connect hangs until it retransmits,
a second or more later, so a TCP connection "not through" is one still unconnected at the deadline.
"""

from __future__ import annotations

import asyncio
import socket
import threading
import uuid
from collections import Counter
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path


import server  # noqa: E402

CONNECTS = 100
# Above one SYN retransmit (about 1 s), so a dropped SYN is still dropped when the wait ends; the
# held-back accept loop means a retransmit cannot succeed in the meantime either.
CONNECT_DEADLINE_S = 3.0
ANSWER_DEADLINE_S = 20.0
THROUGH = "answered 200"


async def _open(kind: str, target: str) -> tuple[asyncio.StreamReader, asyncio.StreamWriter]:
    if kind == "unix":
        return await asyncio.open_unix_connection(target)
    return await asyncio.open_connection("127.0.0.1", int(target))


async def _answer(reader: asyncio.StreamReader, writer: asyncio.StreamWriter, host: str) -> str:
    try:
        writer.write(f"GET / HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n".encode())
        raw = await asyncio.wait_for(reader.read(), ANSWER_DEADLINE_S)
    except (TimeoutError, OSError) as exc:
        return f"read failed: {type(exc).__name__}"
    finally:
        writer.close()
    status_line = raw.split(b"\r\n", 1)[0]
    return THROUGH if status_line.endswith(b" 200 OK") else f"answered {status_line!r}"


async def _burst(
    kind: str, target: str, host: str, start_serving: threading.Thread
) -> Counter[str]:
    """Open CONNECTS connections at once, wait for the connects to settle, start the accept loop,
    then collect every answer."""
    tasks = [asyncio.ensure_future(_open(kind, target)) for _ in range(CONNECTS)]
    done, pending = await asyncio.wait(tasks, timeout=CONNECT_DEADLINE_S)
    outcomes: Counter[str] = Counter()
    for task in pending:
        task.cancel()
        outcomes["not connected within the deadline"] += 1
    connected = []
    for task in done:
        try:
            connected.append(task.result())
        except ConnectionRefusedError:
            outcomes["refused"] += 1
        except OSError as exc:
            outcomes[f"connect failed: {type(exc).__name__}"] += 1
    start_serving.start()
    for outcome in await asyncio.gather(*(_answer(r, w, host) for r, w in connected)):
        outcomes[outcome] += 1
    return outcomes


@contextmanager
def _listening_unix(
    app: server.App, cls: type[server._UnixHTTPServer]
) -> Iterator[tuple[str, threading.Thread]]:
    # A short /tmp path: macOS caps an AF_UNIX path near 104 bytes and `tmp_path` is longer.
    path = Path(f"/tmp/substrate-test-{uuid.uuid4().hex[:8]}.sock")
    srv = cls(str(path), app)
    serve = threading.Thread(target=srv.serve_forever, daemon=True)
    try:
        yield str(path), serve
    finally:
        if serve.is_alive():
            srv.shutdown()
        srv.server_close()
        path.unlink(missing_ok=True)


@contextmanager
def _listening_tcp(
    app: server.App, cls: type[server.AppHTTPServer]
) -> Iterator[tuple[int, threading.Thread]]:
    srv = cls(("127.0.0.1", 0), app)
    serve = threading.Thread(target=srv.serve_forever, daemon=True)
    try:
        yield srv.server_address[1], serve
    finally:
        if serve.is_alive():
            srv.shutdown()
        srv.server_close()


def _unix_burst(app: server.App, cls: type[server._UnixHTTPServer]) -> Counter[str]:
    with _listening_unix(app, cls) as (path, serve):
        outcomes = asyncio.run(_burst("unix", path, "localhost", serve))
    print(f"unix, queue {cls.request_queue_size}: {dict(outcomes)}")
    return outcomes


def _tcp_burst(app: server.App, cls: type[server.AppHTTPServer]) -> Counter[str]:
    with _listening_tcp(app, cls) as (port, serve):
        outcomes = asyncio.run(_burst("tcp", str(port), f"127.0.0.1:{port}", serve))
    print(f"tcp, queue {cls.request_queue_size}: {dict(outcomes)}")
    return outcomes


class _UnixQueueOf5(server._UnixHTTPServer):
    request_queue_size = 5  # socketserver's default, which the class had before sprint 674


class _TcpQueueOf5(server.AppHTTPServer):
    request_queue_size = 5


def test_listeners_ask_for_the_system_maximum_queue() -> None:
    assert server._UnixHTTPServer.request_queue_size == socket.SOMAXCONN
    assert server.AppHTTPServer.request_queue_size == socket.SOMAXCONN
    assert CONNECTS < socket.SOMAXCONN


def test_unix_listener_queue_of_5_refuses_a_burst(app: server.App) -> None:
    outcomes = _unix_burst(app, _UnixQueueOf5)
    assert outcomes[THROUGH] < CONNECTS, outcomes


def test_tcp_listener_queue_of_5_drops_a_burst(app: server.App) -> None:
    outcomes = _tcp_burst(app, _TcpQueueOf5)
    assert outcomes["not connected within the deadline"] > 0, outcomes
    assert outcomes[THROUGH] < CONNECTS, outcomes


def test_unix_listener_answers_every_simultaneous_connect(app: server.App) -> None:
    outcomes = _unix_burst(app, server._UnixHTTPServer)
    assert outcomes == Counter({THROUGH: CONNECTS})


def test_tcp_listener_answers_every_simultaneous_connect(app: server.App) -> None:
    outcomes = _tcp_burst(app, server.AppHTTPServer)
    assert outcomes == Counter({THROUGH: CONNECTS})
