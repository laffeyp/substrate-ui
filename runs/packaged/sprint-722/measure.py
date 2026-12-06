# ruff: noqa: S101,S310,S311 — a measurement driver for sprint 722: it opens only http://127.0.0.1 URLs of a daemon it started, draws test data (not secrets) at random, and asserts its own preconditions.
"""Sprint 722 measurement: the language view's cost to other requests, in the child and in process.

Run from substrate-ui/:  uv run --project ../substrate python runs/packaged/sprint-722/measure.py <out dir>

It starts the daemon it measures itself (server.py --port 0, a scratch SUBSTRATE_HOME and HOME), writes one
large session through the daemon's own routes (deterministic driver, 1,000,000-character messages, as card
663 does), then, on a fresh daemon each time (so the language cache is empty and the view is computed):
  - latency: a cheap request (GET /api/session/<id>, one every 10 ms) idle, and while GET .../language runs,
    with the computation in the child (the code under test) and in the daemon's own interpreter (a wrapper that
    replaces LanguageChildren.compute with a direct call of language_view: the planted fault);
  - the two answers' bytes, compared;
  - quit: SIGTERM to the daemon two seconds into a computation, the time to exit, the child left;
  - SIGKILL of the daemon in the same position, the time until its child is gone.
It stops only the daemon pids it started.
"""

from __future__ import annotations

import hashlib
import json
import os
import signal
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
OUT = Path(sys.argv[1]).resolve()
HOME = OUT / "home"
TURNS = 4
CHARS = 1_000_000
STARTED: list[subprocess.Popen[str]] = []

WRAPPER = f"""
import sys
sys.path.insert(0, {str(REPO)!r})
import language_child
from substrate_boundary import language_view
language_child.LanguageChildren.compute = lambda self, root, abandoned: language_view(root)
import server
sys.argv = ["server.py", "--port", "0"]
server.main()
"""


def start(in_process: bool) -> tuple[subprocess.Popen[str], int, Path]:
    env = {**os.environ, "SUBSTRATE_HOME": str(HOME), "HOME": str(HOME)}
    log = OUT / f"daemon-{len(STARTED)}.log"
    cmd = (
        [sys.executable, "-c", WRAPPER]
        if in_process
        else [sys.executable, str(REPO / "server.py"), "--port", "0"]
    )
    proc = subprocess.Popen(
        cmd, cwd=REPO, env=env, stdout=log.open("w"), stderr=subprocess.STDOUT, text=True
    )
    STARTED.append(proc)
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        for line in log.read_text().splitlines():
            if line.startswith("substrate-ui port="):
                return proc, int(line.split("=")[1]), log
        time.sleep(0.1)
    raise RuntimeError("the daemon did not report its port")


def call(
    base: str, method: str, path: str, body: object = None, timeout: float = 600
) -> tuple[int, bytes]:
    data = json.dumps(body).encode() if body is not None else (b"" if method == "POST" else None)
    req = urllib.request.Request(
        base + path, data=data, method=method, headers={"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def prose(chars: int, seed: int) -> str:
    import random

    rng = random.Random(seed)
    words = (
        "the of and to in is that it was for on are as with his they at be this from or one had by word but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first water been call who oil its now find long down day did get come made may part"
    ).split()
    terms = [
        "".join(rng.choice("abcdefghilmnoprstuv") for _ in range(rng.randint(4, 9)))
        for _ in range(500)
    ]
    pool = words + terms
    out: list[str] = []
    total = 0
    while total < chars:
        sentence = " ".join(rng.choice(pool) for _ in range(rng.randint(6, 18))).capitalize() + ". "
        out.append(sentence)
        total += len(sentence)
    return "".join(out)[:chars]


def children_of(pid: int) -> list[int]:
    listing = subprocess.run(
        ["ps", "-ax", "-o", "pid=,ppid="], capture_output=True, text=True, check=True
    ).stdout
    return [int(a) for a, b in (line.split() for line in listing.splitlines()) if int(b) == pid]


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    return True


def pct(values: list[float], q: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, int(q * len(ordered)))]


def latency(base: str, sid: str) -> dict[str, object]:
    def one() -> float:
        time.sleep(0.01)
        t = time.monotonic()
        assert call(base, "GET", f"/api/session/{sid}")[0] == 200
        return (time.monotonic() - t) * 1000

    idle = [one() for _ in range(80)]
    result: dict[str, object] = {}
    answer: dict[str, object] = {}

    def language() -> None:
        t = time.monotonic()
        status, body = call(base, "GET", f"/api/session/{sid}/language")
        answer.update(
            status=status,
            seconds=time.monotonic() - t,
            bytes=len(body),
            sha=hashlib.sha256(body).hexdigest(),
        )

    thread = threading.Thread(target=language)
    thread.start()
    during = []
    while thread.is_alive():
        during.append(one())
    thread.join()
    result.update(
        idle_max_ms=round(max(idle), 1),
        idle_p99_ms=round(pct(idle, 0.99), 1),
        during_n=len(during),
        during_max_ms=round(max(during), 1),
        during_p99_ms=round(pct(during, 0.99), 1),
        language=answer,
        allowed_ms=round(max(idle) + 50, 1),
        within=max(during) <= max(idle) + 50,
    )
    return result


def quit_during(sid: str, how: int) -> dict[str, object]:
    proc, port, _log = start(False)
    base = f"http://127.0.0.1:{port}"
    thread = threading.Thread(target=lambda: call(base, "GET", f"/api/session/{sid}/language"))
    thread.start()
    time.sleep(2.0)
    kids = children_of(proc.pid)
    t = time.monotonic()
    proc.send_signal(how)
    proc.wait(timeout=60)
    exited = time.monotonic() - t
    while any(alive(k) for k in kids) and time.monotonic() - t < 30:
        time.sleep(0.05)
    gone = time.monotonic() - t
    left = [k for k in kids if alive(k)]
    thread.join(10)
    return {
        "signal": signal.Signals(how).name,
        "children_at_signal": kids,
        "daemon_exit_s": round(exited, 2),
        "child_gone_s": round(gone, 2),
        "children_left": left,
    }


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    report: dict[str, object] = {}
    try:
        proc, port, _log = start(False)
        base = f"http://127.0.0.1:{port}"
        _s, body = call(base, "POST", "/api/session", {"driver": "deterministic"})
        sid = json.loads(body)["session_id"]
        t = time.monotonic()
        for i in range(TURNS):
            assert (
                call(
                    base,
                    "POST",
                    f"/api/session/{sid}/turn",
                    {"text": f"turn {i}: {prose(CHARS, 50_000 + i)}"},
                )[0]
                == 200
            )
        report["session"] = {
            "id": sid,
            "turns": TURNS,
            "chars": TURNS * CHARS,
            "written_s": round(time.monotonic() - t, 1),
        }
        proc.send_signal(signal.SIGTERM)
        proc.wait(timeout=120)
        for mode in ("child", "in_process"):
            proc, port, _log = start(mode == "in_process")
            report[f"latency_{mode}"] = latency(f"http://127.0.0.1:{port}", sid)
            print(mode, json.dumps(report[f"latency_{mode}"]), flush=True)
            proc.send_signal(signal.SIGTERM)
            proc.wait(timeout=120)
        report["bytes_equal"] = (
            report["latency_child"]["language"]["sha"]
            == report["latency_in_process"]["language"]["sha"]
        )  # type: ignore[index]
        report["quit_sigterm"] = quit_during(sid, signal.SIGTERM)
        print("quit", json.dumps(report["quit_sigterm"]), flush=True)
        report["quit_sigkill"] = quit_during(sid, signal.SIGKILL)
        print("kill", json.dumps(report["quit_sigkill"]), flush=True)
    finally:
        for p in STARTED:
            if p.poll() is None:
                p.terminate()
                p.wait(timeout=60)
        report["daemons_left"] = [p.pid for p in STARTED if p.poll() is None]
        (OUT / "report.json").write_text(json.dumps(report, indent=2))
        print(json.dumps(report, indent=2))


main()
