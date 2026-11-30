import json
import http.server
import os
import socketserver
import time

PV = os.environ.get("PV", "HTTP/1.0")

PAGE = b"<!doctype html><html><body>repro</body></html>"


class H(http.server.BaseHTTPRequestHandler):
    if PV == "HTTP/1.1":
        protocol_version = "HTTP/1.1"

    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/sse":
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            try:
                while True:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    time.sleep(0.2)
            except OSError:
                return
        if p == "/api":
            time.sleep(0.03)
            body = json.dumps({"ok": 1}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html")
        self.send_header("Content-Length", str(len(PAGE)))
        self.end_headers()
        self.wfile.write(PAGE)

    def log_message(self, *a):
        pass


class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    # request_queue_size left at the stdlib default (5), same as AppHTTPServer.


srv = S(("127.0.0.1", 0), H)
print(srv.server_address[1], flush=True)
srv.serve_forever()
