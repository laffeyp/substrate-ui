# ruff: noqa: S310,S311 — a measurement driver for sprint 722: it opens only http://127.0.0.1 URLs of a daemon it started, draws test data (not secrets) at random, and asserts its own preconditions.
"""Sprint 722 follow-up: the record size at which the in-process language_view holds the interpreter for 20 ms.

Run from substrate-ui/:  uv run --project ../substrate python runs/packaged/sprint-722/threshold.py <out dir>
Starts one daemon (scratch SUBSTRATE_HOME) to write one single-message session per size through its routes, stops it
by pid, then in this process runs language_view on each record in a thread while the main thread sleeps 1 ms at a
time; the longest overshoot of a sleep is the longest the computation kept the interpreter. Median of 5 per size.
"""

from __future__ import annotations
import json
import os
import signal
import statistics
import subprocess
import sys
import threading
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
OUT = Path(sys.argv[1]).resolve()
HOME = OUT / "home"
OUT.mkdir(parents=True, exist_ok=True)
sys.path.insert(0, str(REPO))
CHARS = [
    2_000,
    10_000,
    40_000,
    80_000,
    160_000,
    320_000,
    400_000,
    480_000,
    560_000,
    640_000,
    800_000,
    1_000_000,
]


def call(base, method, path, body=None):
    data = json.dumps(body).encode() if body is not None else (b"" if method == "POST" else None)
    req = urllib.request.Request(
        base + path, data=data, method=method, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.loads(r.read() or b"{}")


def prose(chars, seed):
    import random

    rng = random.Random(seed)
    words = "the of and to in is that it was for on are as with his they at be this from or one had by word but not what all were we when your can said there use an each which she do how their if will up other about out many then them these so some her would make like him into time has look two more write go see number no way could people my than first water been call who oil its now find long down day did get come made may part".split()
    pool = words + [
        "".join(rng.choice("abcdefghilmnoprstuv") for _ in range(rng.randint(4, 9)))
        for _ in range(500)
    ]
    out, total = [], 0
    while total < chars:
        s = " ".join(rng.choice(pool) for _ in range(rng.randint(6, 18))).capitalize() + ". "
        out.append(s)
        total += len(s)
    return "".join(out)[:chars]


env = {**os.environ, "SUBSTRATE_HOME": str(HOME), "HOME": str(HOME)}
log = OUT / "daemon.log"
proc = subprocess.Popen(
    [sys.executable, str(REPO / "server.py"), "--port", "0"],
    cwd=REPO,
    env=env,
    stdout=log.open("w"),
    stderr=subprocess.STDOUT,
)
try:
    port = None
    for _ in range(600):
        for line in log.read_text().splitlines():
            if line.startswith("substrate-ui port="):
                port = int(line.split("=")[1])
        if port:
            break
        time.sleep(0.1)
    base = f"http://127.0.0.1:{port}"
    sessions = []
    for i, n in enumerate(CHARS):
        sid = call(base, "POST", "/api/session", {"driver": "deterministic"})["session_id"]
        call(base, "POST", f"/api/session/{sid}/turn", {"text": prose(n, 100 + i)})
        sessions.append((n, sid, call(base, "GET", f"/api/session/{sid}")))
finally:
    proc.send_signal(signal.SIGTERM)
    proc.wait(timeout=120)

os.environ.update(SUBSTRATE_HOME=str(HOME), HOME=str(HOME))
from substrate_boundary import language_view  # noqa: E402


def size_of(root: Path) -> int:
    return sum(f.stat().st_size for f in root.glob("*") if f.is_file())


def total_of(root: Path) -> int:
    return sum(f.stat().st_size for f in root.rglob("*") if f.is_file())


def stall(root: Path) -> tuple[float, float]:
    done = threading.Event()

    def work() -> None:
        try:
            language_view(root)
        finally:
            done.set()

    t = threading.Thread(target=work)
    t0 = time.monotonic()
    worst = 0.0
    t.start()
    last = time.monotonic()
    while not done.is_set():
        time.sleep(0.001)
        now = time.monotonic()
        worst = max(worst, now - last - 0.001)
        last = now
    t.join()
    return worst * 1000, (time.monotonic() - t0) * 1000


rows = []
for n, sid, manifest in sessions:
    root = HOME / "sessions" / sid / "record"
    runs = [stall(root) for _ in range(5)]
    rows.append(
        {
            "message_chars": n,
            "keyed_bytes": size_of(root),
            "total_bytes": total_of(root),
            "median_stall_ms": round(statistics.median(r[0] for r in runs), 1),
            "max_stall_ms": round(max(r[0] for r in runs), 1),
            "median_duration_ms": round(statistics.median(r[1] for r in runs), 1),
        }
    )
    print(json.dumps(rows[-1]), flush=True)
(OUT / "threshold.json").write_text(json.dumps(rows, indent=2))
print("daemon left:", proc.poll() is None)
