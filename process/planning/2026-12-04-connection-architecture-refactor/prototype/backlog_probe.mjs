// Throwaway prototype (card 661). Is ECONNREFUSED under a burst the listen queue? Two stand-alone Python servers of the
// daemon's own class shape (`socketserver.ThreadingUnixStreamServer` with `BaseHTTPRequestHandler`), one at Python's
// default `request_queue_size` (5, the value the daemon's `_UnixHTTPServer` inherits), one at 128. Node opens N
// connections at once to each and counts the outcomes.
//   node backlog_probe.mjs <work-dir>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import http from "node:http";
import { join, resolve } from "node:path";

const WORK = resolve(process.argv[2]);
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
const PY = `
import socketserver, sys
from http.server import BaseHTTPRequestHandler
class H(BaseHTTPRequestHandler):
    def do_GET(self):
        body = b"{}"
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
class S(socketserver.ThreadingUnixStreamServer):
    daemon_threads = True
    request_queue_size = int(sys.argv[2])
    def __init__(self, p):
        super().__init__(p, H); self.server_name = "localhost"; self.server_port = 0
S(sys.argv[1]).serve_forever()
`;
writeFileSync(join(WORK, "s.py"), PY);

const scan = (sock, n) => new Promise((resolve) => {
  const outcome = {};
  let pending = n;
  const agent = new http.Agent({ keepAlive: false });
  const done = (k) => { outcome[k] = (outcome[k] || 0) + 1; if (--pending === 0) resolve(outcome); };
  for (let i = 0; i < n; i++) {
    const req = http.request({ socketPath: sock, path: "/", agent }, (res) => { res.resume(); res.on("end", () => done(res.statusCode)); });
    req.on("error", (err) => done(err.code || err.name));
    req.end();
  }
});

for (const queue of [5, 128]) {
  const sock = join(WORK, `q${queue}.sock`);
  const child = spawn("python3", [join(WORK, "s.py"), sock, String(queue)], { stdio: "ignore", detached: true });
  for (let i = 0; i < 100; i++) { try { await scan(sock, 1).then((o) => { if (!o[200]) throw new Error(); }); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const row = {};
  for (const n of [10, 20, 50, 100, 200]) row[n] = await scan(sock, n);
  console.log(`request_queue_size=${queue}: ${JSON.stringify(row)}`);
  try { process.kill(-child.pid, "SIGTERM"); } catch { /* gone */ }
}
